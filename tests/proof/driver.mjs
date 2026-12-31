// Starts a launcher and drives its page through WebView2's debugging port. Needs Node 22 or newer, and nothing else.
import { spawn, execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export async function until(what, ms, every = 250) {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(every)) if (await what()) return true;
  return false;
}
export const powershell = (line) => execFileSync('powershell', ['-NoProfile', '-Command', line], { encoding: 'utf8' }).trim();

let count = 0, failed = 0;
export function ok(label, good, extra = '') {
  count++;
  if (!good) failed++;
  console.log(good ? '  ok  ' : ' FAIL ', label, good ? '' : JSON.stringify(extra)?.slice(0, 600));
  return !!good;
}
export function finish() {
  console.log(`\n${count} checks, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}

export async function launcher(kit, port, extra = '') {
  // GitHub's machines run everything as administrator, where WebView2 takes its options from the machine's policy and not from the environment.
  if (process.env.GITHUB_ACTIONS === 'true') execFileSync('reg', ['add', 'HKLM\\SOFTWARE\\Policies\\Microsoft\\Edge\\WebView2\\AdditionalBrowserArguments', '/v', 'darner-launcher.exe', '/d', `--remote-debugging-port=${port}`, '/f']);
  const child = spawn(`${kit}\\darner-launcher.exe`, [], {
    cwd: kit, stdio: 'ignore', env: { ...process.env, WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${port} ${extra}`.trim() },
  });
  const p = await attach(port);
  if (p) p.child = child;
  else {
    console.log(`no page after a minute; the launcher ${child.exitCode === null ? 'still runs' : `ended with ${child.exitCode}`}`);
    for (const line of [
      `Get-CimInstance Win32_Process | Where-Object { $_.Name -match 'darner|msedgewebview2|WerFault' } | ForEach-Object { "$($_.ProcessId) $($_.ParentProcessId) $($_.Name) $($_.CommandLine)" }`,
      `Get-ItemProperty 'HKLM:\\SOFTWARE\\WOW6432Node\\Microsoft\\EdgeUpdate\\Clients\\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}' -ErrorAction SilentlyContinue | ForEach-Object { "WebView2 $($_.pv) $($_.location)" }`,
      `Get-WinEvent -FilterHashtable @{ LogName = 'Application'; Level = 1, 2; StartTime = (Get-Date).AddMinutes(-3) } -ErrorAction SilentlyContinue | Select-Object -First 5 | ForEach-Object { $_.Message }`,
      `(Get-NetTCPConnection -State Listen -LocalPort ${port} -ErrorAction SilentlyContinue | Out-String)`,
    ]) try { console.log(powershell(line).slice(0, 3000)); } catch (e) { console.log(String(e).slice(0, 200)); }
    child.kill();
  }
  return p;
}

// The page, once it has read the kit's state. Null if it never does.
export async function attach(port, ms = 60000) {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(200)) {
    try {
      const t = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((x) => x.type === 'page' && x.url.includes('tauri'));
      if (!t) continue;
      const p = await page(t.webSocketDebuggerUrl);
      if (await p.ev('!!S')) return p;
      p.close();
    } catch { /* not up yet */ }
  }
  return null;
}

async function page(url) {
  const ws = new WebSocket(url);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  const waiting = new Map(), errors = [];
  let id = 0;
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id) { waiting.get(m.id)?.(m); waiting.delete(m.id); }
    else if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
  };
  const send = (method, params = {}) => new Promise((r) => { waiting.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
  await send('Runtime.enable');
  const ev = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.error || r.result.exceptionDetails) throw Error(r.error?.message ?? r.result.exceptionDetails.exception?.description ?? 'eval');
    return r.result.result.value;
  };
  return {
    ev, errors,
    // a command of the backend: { v } or { e }
    call: (cmd, args = {}) => ev(`invoke(${JSON.stringify(cmd)}, ${JSON.stringify(args)}).then((v) => ({ v }), (e) => ({ e: String(e) }))`),
    // presses the last visible button with this text, as a person would find it
    press: (text) => ev(`(() => { const b = [...document.querySelectorAll('button')].filter((b) => b.offsetParent && !b.disabled && b.textContent.trim().startsWith(${JSON.stringify(text)})).at(-1); if (b) b.click(); return !!b; })()`),
    shot: async (file) => writeFileSync(file, Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).result.data, 'base64')),
    close: () => ws.close(),
  };
}
