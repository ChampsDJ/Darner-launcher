// From an extracted ZIP to a Darner built from source, the way a new player would go.
//
//   node proof.mjs <folder of the extracted ZIP> <stub.exe> <folder for pictures> [use|build]
//
// "use" checks the launcher itself. "build" gets the tools and the source and builds Darner. Without either: both.
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { finish, launcher, ok, powershell, sleep, until } from './driver.mjs';

const [kit, stub, pictures, only = ''] = process.argv.slice(2);
const PORT = 9400;
const read = (f) => (existsSync(join(kit, f)) ? readFileSync(join(kit, f), 'utf8') : '');
const sha = (f) => createHash('sha256').update(readFileSync(f)).digest('hex');
const part = (name) => console.log(`\n== ${name} (${new Date().toISOString().slice(11, 19)})`);
mkdirSync(pictures, { recursive: true });
const screen = (name) => {
  try {
    powershell(`Add-Type -AssemblyName System.Windows.Forms,System.Drawing; $b = [Windows.Forms.Screen]::PrimaryScreen.Bounds; $i = New-Object Drawing.Bitmap $b.Width, $b.Height; [Drawing.Graphics]::FromImage($i).CopyFromScreen($b.Location, [Drawing.Point]::Empty, $b.Size); $i.Save('${join(pictures, name)}.png')`);
  } catch (e) { console.log('no picture of the screen:', String(e).slice(0, 120)); }
};

part('First start');
let p = await launcher(kit, PORT);
if (!ok('the window opens and answers', p)) { screen('no-window'); finish(); }
ok('it shows its name and version', /Darner[\s\S]*Launcher[\s\S]*v\d+\.\d+/i.test(await p.ev(`document.querySelector('.brand').innerText`)));
await p.shot(join(pictures, 'home.png'));

if (only !== 'build') {
  part('Themes');
  const scenes = new Set();
  for (const t of ['midnight', 'poster', 'sunset']) {
    await p.ev(`go('settings'); goSub('launcher'); document.querySelector('.look[data-look=${t}]').click(); kept`);
    scenes.add(await p.ev(`$('scene').innerHTML.length`));
    ok(`${t} is kept`, JSON.parse(read('launcher-config.json')).theme === t);
  }
  ok('each theme has its own scene', scenes.size === 3);
  ok('the launcher links to its project', await p.ev(`!!$('launcher-page')`));

  part('Settings');
  const [n, bad] = JSON.parse(await p.ev(`(async () => {
    const bad = []; let n = 0;
    go('settings');
    for (const [tab] of SUBS) {
      showMore[tab] = true; goSub(tab);
      for (const id of views.filter((v) => v.sync).map((v) => v.it.id)) {
        const v = views.find((x) => x.it.id === id);
        if (!v) continue;
        const was = v.it.at, to = was ? 0 : 1;
        if (!v.it.choices[to]) continue;
        n++;
        apply(v.it, to); await chain;
        if (itemsOf(tab).find((i) => i.id === id)?.at !== to) bad.push([tab, id, 'not kept']);
        apply(itemsOf(tab).find((i) => i.id === id) ?? v.it, was); await chain;
        if (itemsOf(tab).find((i) => i.id === id)?.at !== was) bad.push([tab, id, 'not put back']);
      }
      showMore[tab] = false;
    }
    return JSON.stringify([n, bad]);
  })()`));
  ok(`all ${n} settings are written, read back and put back`, n > 300 && !bad.length, bad);

  part('Names that lead elsewhere');
  for (const name of ['..', '..\\..\\x', 'C:\\Windows', 'a/b', '']) {
    for (const cmd of ['restore_backup', 'rollback']) ok(`${cmd} refuses "${name}"`, (await p.call(cmd, { name })).e);
    ok(`toggle_mod refuses "${name}"`, (await p.call('toggle_mod', { name, on: false })).e);
  }
  ok('open refuses a folder elsewhere', (await p.call('open', { path: 'C:\\Windows\\System32' })).e);
  ok('only known tools are fetched', (await p.call('get_tool', { what: 'git & calc' })).e);
  ok('only known Darner tools are run', (await p.call('darner_tool', { args: ['run & calc'] })).e);
  ok('a release name is checked', (await p.call('start_update', { tag: '-Force' })).e);

  part('Saves and mods');
  const data = JSON.parse(await p.ev(`JSON.stringify(S.files.data)`));
  const saves = join(data, 'saves');
  mkdirSync(saves, { recursive: true });
  writeFileSync(join(saves, 'one.bin'), 'first');
  ok('a backup is made', (await p.call('backup_saves')).v);
  const [backup] = readdirSync(join(kit, 'saves-backups'));
  writeFileSync(join(saves, 'one.bin'), 'second');
  const back = await p.call('restore_backup', { name: backup });
  ok('it is restored', back.v && readFileSync(join(saves, 'one.bin'), 'utf8') === 'first', back);
  ok('what it replaced was backed up first', readdirSync(join(kit, 'saves-backups')).length === 2);
  mkdirSync(join(kit, 'mods'), { recursive: true });
  writeFileSync(join(kit, 'mods', 'a.asi'), 'mod');
  await p.call('toggle_mod', { name: 'a.asi', on: false });
  ok('a mod is switched off', existsSync(join(kit, 'mods-disabled', 'a.asi')) && !existsSync(join(kit, 'mods', 'a.asi')));
  await p.call('toggle_mod', { name: 'a.asi', on: true });
  ok('and on again', existsSync(join(kit, 'mods', 'a.asi')));

  part('Game folder and PLAY');
  const game = join(dirname(kit), 'Game é & co (1)');
  mkdirSync(game, { recursive: true });
  ok('a folder without the game is refused', (await p.call('set_game_folder', { path: game })).e);
  writeFileSync(join(game, 'game_scarlett_master.exe'), '');
  ok('the game is found', (await p.call('set_game_folder', { path: game })).v);
  ok('game-dir.txt is made', read('game-dir.txt').trim() === game, read('game-dir.txt'));
  ok('and never changed after that', (await p.call('set_game_folder', { path: game })).e);
  copyFileSync(stub, join(kit, 'darner.exe'));
  await p.ev(`refresh()`);
  await p.ev(`play(); play()`);
  ok('PLAY starts Darner', await until(() => read('stub.log').includes('RUN []'), 15000), read('stub.log'));
  ok('the launcher minimizes', await until(() => p.ev(`win.isMinimized()`), 5000));
  ok('settings are locked meanwhile', (await p.call('clear_cache')).e);
  ok('it comes back afterwards', await until(async () => !(await p.ev(`win.isMinimized()`)), 20000));
  const runs = read('stub.log').split('\n').filter((l) => l.startsWith('RUN []'));
  ok('two fast clicks start one game', runs.length === 1, runs);
  ok('Darner is given the game folder and the kit\'s own folders', runs[0]?.includes(`game=${game}`) && ['data', 'localappdata', 'temp'].every((d) => runs[0].includes(`=${join(kit, d)}`)), runs[0]);
  rmSync(join(kit, 'darner.exe'));
  ok('no script errors', !p.errors.length, p.errors);

  part('Random clicks');
  // (Not the buttons that open something outside the page: Windows' own questions, the browser, folders and consoles.)
  for (const seed of [7, 138, 5000, 5262, 90000, 90131]) {
    const run = p.ev(`(async () => {
      const no = /^(PLAY|Copy It|Restore|Import|Build|Roll Back|Clear|Set |MiB|Get |Open|Zip|Check|Choose|Show All|Last Update|Back Up|Darner Launcher|DLSS Unlocked|Launcher Update|Update Launcher)/i;
      let r = ${seed}, n = 0;
      const next = () => (r = (r * 16807) % 2147483647) / 2147483647;
      for (let i = 0; i < 500; i++) {
        const all = [...document.querySelectorAll('button')].filter((b) => !b.disabled && b.offsetWidth && !b.closest('.caption') && b.id !== 'play' && !no.test(b.innerText.replace(/^[^A-Za-z]+/, '')));
        const b = all[Math.floor(next() * all.length)];
        if (b) { b.click(); n++; }
        if (i % 25 === 0) await new Promise((r) => setTimeout(r, 30));
      }
      await chain; await kept; await refresh();
      return n;
    })()`).catch((e) => String(e));
    const n = await Promise.race([run, sleep(45000).then(() => 'it stopped answering')]);
    ok(`500 clicks (${seed}): the launcher still answers`, n === 500, n);
    if (n !== 500) break;
    await p.ev(`closeModal(); closePop()`);
  }
  ok('no script errors', !p.errors.length, p.errors);

  part('Closing and starting again');
  let stuck = 0;
  for (let i = 0; i < 15; i++) {
    p.close(); p.child.kill();
    p = await launcher(kit, PORT);
    if (!p) { stuck++; p = await launcher(kit, PORT); }
  }
  ok('15 quick starts, each with a window', !stuck, stuck);
}

if (only !== 'use') {
  part('Check for Updates');
  await p.ev(`go('system'); refresh()`);
  await p.press('Check for Updates');
  ok('the newest release is found', await until(() => p.ev(`!!update`), 40000), await p.ev(`updateErr`));
  await until(() => p.ev(`!!build && !checking`), 20000);
  console.log('needs:', JSON.stringify(await p.ev(`build`)));
  ok('the list of build tools is there', await p.ev(`document.querySelectorAll('#build-tools .check').length === 5`));
  await p.shot(join(pictures, 'tools-before.png'));
  screen('tools-before-screen');

  part('Getting the build tools');
  for (const [what, name, ready, minutes] of [['git', 'Git', '!!build.git', 8], ['rust', 'Rust', '!!build.rust', 12], ['cpp', 'the C++ build tools', 'build.vc && build.sdk', 45]]) {
    if (await p.ev(ready)) { console.log(`${name}: there already`); continue; }
    const from = Date.now();
    await p.ev(`document.querySelector('[data-get=${what}]').click()`);
    await sleep(500);
    await p.press('Get It');
    await sleep(20000);
    screen(`get-${what}`);
    const got = await until(async () => { await p.ev(`readTools()`); return p.ev(ready); }, minutes * 60000, 5000);
    // (It is there before its installer is done.)
    if (got) await until(() => !/winget|setup|vs_BuildTools|rustup-init/i.test(powershell(`(Get-Process | Where-Object { $_.Name -match '^(winget|vs_BuildTools|vs_setup_bootstrapper|setup|rustup-init|Git-)' }).Name -join ' '`)), minutes * 60000, 5000);
    screen(`got-${what}`);
    ok(`the launcher gets ${name} (${Math.round((Date.now() - from) / 1000)} s)`, got, await p.ev(`build`));
  }

  part('Getting the source');
  await p.ev(`render()`);
  if (!(await p.ev(`!!build.source`))) {
    await p.press('Get Source');
    await sleep(500);
    await p.press('Get It');
    await sleep(1000);
    await until(() => p.ev(`!fetching`), 600000, 1000);
  }
  ok('Darner\'s source is there, with the launcher\'s in it', await until(() => p.ev(`!!build.source && !!S.repo`), 10000), await p.ev(`$('toast').innerText`));
  if (!ok('everything a build needs is there', await p.ev(`canBuild()`), await p.ev(`build`))) finish();
  await p.shot(join(pictures, 'tools-after.png'));

  part('Building Darner');
  await p.press('Build and Install');
  await sleep(500);
  await p.press('Build');
  ok('the build starts', await until(() => p.ev(`invoke('update_log', { lines: 5 }).then((l) => l.running)`), 30000));
  let step = '';
  await until(async () => {
    const l = JSON.parse(await p.ev(`invoke('update_log', { lines: 3 }).then((l) => JSON.stringify(l))`));
    const now = l.step ? `step ${l.step.n} of ${l.step.of}: ${l.step.what}` : '';
    if (now !== step) { step = now; console.log(new Date().toISOString().slice(11, 19), step); }
    return !l.running;
  }, 150 * 60000, 5000);
  const status = JSON.parse(read('update-status.json') || '{}');
  if (!ok('it ends well', status.state === 'done', status)) { console.log(read('logs/update-darner.log').split('\n').slice(-60).join('\n')); finish(); }
  const version = JSON.parse(read('darner-version.json'));
  ok('darner.exe is the one that was built', sha(join(kit, 'darner.exe')) === version.sha256, version);
  ok('and it runs', /usage/i.test(execFileSync(join(kit, 'darner.exe'), ['--help'], { encoding: 'utf8' })));
  ok('no warning in the build\'s log', !/WARNING:/.test(read('logs/update-darner.log')), read('logs/update-darner.log').match(/WARNING:.*/)?.[0]);
  await sleep(2500);
  ok('the page says it is finished', /Update finished/i.test(await p.ev(`$('main').innerText`)));
  await p.shot(join(pictures, 'built.png'));

  part('The launcher that was built with it');
  p.close(); p.child.kill();
  p = await launcher(kit, PORT);
  ok('it starts', p);
  if (p) {
    await p.press('System');
    await p.press('Check for Updates');
    ok('and says Darner is up to date', await until(() => p.ev(`!!update && !isNewer()`), 40000));
    await p.shot(join(pictures, 'up-to-date.png'));
  }
}
if (p) { ok('no script errors', !p.errors.length, p.errors); p.child.kill(); }
finish();
