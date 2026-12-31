// The launcher updating itself: from a stand-in for GitHub, first with a file that is not the one named, then with the right one.
//
//   node update.mjs <empty folder for the kit> <launcher built with test-updates> <release ZIP> <folder for pictures>
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { attach, finish, launcher, ok, sleep, until } from './driver.mjs';

const [kit, old, zip, pictures] = process.argv.slice(2);
const sha = (b) => createHash('sha256').update(b).digest('hex');
const PORT = 9410, file = readFileSync(zip), name = 'darner-launcher-9.8.7.zip';
let digest = '0'.repeat(64), tag = 'v9.8.7', asked = 0;
const named = () => `darner-launcher-${tag.slice(1)}.zip`;
const server = createServer((q, r) => {
  if (q.url === '/latest') { asked++; return r.end(JSON.stringify({ tag_name: tag, body: '## New\n- **Something** new', assets: [{ name: named(), digest: `sha256:${digest}`, browser_download_url: `${at}/files/${tag}/${named()}` }] })); }
  if (q.url === `/files/v9.8.7/${name}`) return r.end(file);
  r.statusCode = 404; r.end();
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const at = `http://127.0.0.1:${server.address().port}`;
process.env.DARNER_LAUNCHER_TEST_SERVER = at;

mkdirSync(join(kit, 'bin'), { recursive: true });
mkdirSync(pictures, { recursive: true });
const exe = join(kit, 'darner-launcher.exe');
copyFileSync(old, exe);
writeFileSync(join(kit, 'bin', 'launch.cmd'), 'rem changed by hand');
const before = sha(readFileSync(exe));
let p = await launcher(kit, PORT);
if (!ok('the launcher opens', p)) finish();
ok('a newer launcher shows in the top bar', await until(() => p.ev(`!$('launcher-update').classList.contains('hidden')`), 15000));
ok('with its version', (await p.ev(`$('launcher-update').textContent`)) === 'Launcher Update v9.8.7');
await p.shot(join(pictures, 'launcher-update.png'));
const update = async () => { await p.ev(`$('launcher-update').click()`); await sleep(400); };
await update();
ok('its notes are shown first', /Something new/.test(await p.ev(`$('modal-text').innerText`)));
ok('it says that only the launcher is updated', /launcher only/.test(await p.ev(`$('modal-text').innerText`)));
await p.shot(join(pictures, 'launcher-update-notes.png'));
await p.press('Later');
await sleep(300);
ok('Later changes nothing', sha(readFileSync(exe)) === before && !existsSync(`${exe}.old`));
await update(); await p.press('Update Launcher and Restart');
ok('a file with another SHA-256 is refused', await until(() => p.ev(`/SHA-256 differs/.test($('toast').innerText)`), 30000), await p.ev(`$('toast').innerText`));
ok('and the launcher is as it was', sha(readFileSync(exe)) === before && !existsSync(`${exe}.old`) && !existsSync(join(kit, 'temp', 'launcher-update')));

digest = sha(file);
await p.ev(`keep('theme', 'poster')`);
await update(); await p.press('Update Launcher and Restart');
ok('the old launcher ends', await until(() => p.child.exitCode !== null, 40000));
p.close();
p = await attach(PORT, 40000);
ok('the new one opens by itself', p);
ok('it is the one from the ZIP', sha(readFileSync(exe)) !== before && sha(readFileSync(`${exe}.old`)) === before);
ok('launch.cmd is the new one, and the changed one is kept', /DARNER_HOME/.test(readFileSync(join(kit, 'bin', 'launch.cmd'), 'utf8')) && readFileSync(join(kit, 'bin', 'launch.cmd.old'), 'utf8') === 'rem changed by hand');
if (p) {
  ok('settings are kept', (await p.ev(`document.body.dataset.look`)) === 'poster');
  const n = asked;
  await p.call('check_launcher');
  ok('the released launcher takes no other server', asked === n);
  ok('no script errors', !p.errors.length, p.errors);
  // (Closing takes the page away, so there is no answer to wait for.)
  p.ev(`win.close()`).catch(() => {});
  await sleep(500);
  p.close();
}

// Switched off, it does not ask. (With the test launcher again, which is the one that can be watched.)
await sleep(2500);
copyFileSync(old, exe);
const c = JSON.parse(readFileSync(join(kit, 'launcher-config.json'), 'utf8'));
writeFileSync(join(kit, 'launcher-config.json'), JSON.stringify({ ...c, launcher_updates: false }));
let n = asked;
p = await launcher(kit, PORT);
await sleep(2500);
ok('switched off, it does not ask at the start', p && asked === n && await p.ev(`$('launcher-update').classList.contains('hidden')`));
if (p) {
  await p.ev(`checkLauncher(true)`);
  ok('Check Now still does', asked === n + 1 && !(await p.ev(`$('launcher-update').classList.contains('hidden')`)));
  tag = 'v0.9.0';
  await p.ev(`checkLauncher(true)`);
  ok('an older release is never offered', !(await p.call('check_launcher')).v?.newer && await p.ev(`$('launcher-update').classList.contains('hidden')`));
  p.child.kill();
}
server.close();
finish();
