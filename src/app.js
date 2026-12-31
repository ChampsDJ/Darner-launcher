// The Darner launcher's page. Every setting comes from catalog.json, which is generated from Darner's own source (launcher/catalog-gen),
// and is written to the same file and line the in-game F1 menu writes (see src-tauri/src/files.rs).
'use strict';

const T = window.__TAURI__;
const invoke = (cmd, args) => T.core.invoke(cmd, args);
const win = T.window.getCurrentWindow();

let CAT = null;          // catalog.json
let S = null;            // state() from the launcher
let IDX = null;          // look-ups into CAT
let nav = 'home';
let sub = 'graphics';
let query = '';
let showMore = {};       // sub-tab -> show the fine rows too

// ---- small helpers --------------------------------------------------------------------------------------------------------------------------

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
function el(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k === 'html') e.innerHTML = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) if (kid != null && kid !== false) e.append(kid instanceof Node ? kid : document.createTextNode(kid));
  return e;
}
let toastTimer = 0;
function toast(text, bad = false, action = null) {
  const t = $('toast');
  t.replaceChildren(el('span', {}, text), action ? el('button', { onclick: () => { t.classList.add('hidden'); action[1](); } }, action[0]) : '');
  t.className = 'toast' + (bad ? ' bad' : '');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.add('hidden'), bad || action ? 7000 : 3500);
}
let modalDone = null;
// While a dialog is open, nothing behind it can be reached with Tab.
function showModal(yes) {
  $('modal').classList.toggle('hidden', !yes);
  for (const n of document.querySelectorAll('header, main, footer')) n.inert = yes;
}
function closeModal(value = false) {
  showModal(false);
  const done = modalDone;
  modalDone = null;
  if (done) done(value);
}
function modal(title, text, buttons) {
  closeModal();
  return new Promise((done) => {
    modalDone = done;
    $('modal-title').textContent = title;
    const rich = text instanceof Node;
    $('modal-box').classList.toggle('wide', rich);
    $('modal-text').replaceChildren(text);
    $('modal-text').scrollTop = 0;
    $('modal-buttons').replaceChildren(...buttons.map(([label, value, acc]) => el('button', { class: 'btn' + (acc ? ' acc' : ''), onclick: () => closeModal(value) }, label)));
    showModal(true);
    if (rich) { $('modal-text').tabIndex = 0; $('modal-text').focus(); } else { $('modal-text').removeAttribute('tabindex'); $('modal-buttons').firstChild.focus(); }
  });
}
// Release notes as they are meant to look: headings, lists, bold and code. Only text is made of it, never HTML from the notes.
function markdown(src) {
  const inline = (t) => t.split(/(\*\*.+?\*\*|`[^`]+`|!?\[[^\]]*\]\([^)\s]+\)|~~.+?~~|\*(?![\s*])[^*]+\*|(?<!\w)_(?![\s_])[^_]+_(?!\w))/).filter(Boolean).map((p) => {
    if (/^\*\*.+\*\*$/.test(p)) return el('b', {}, inline(p.slice(2, -2)));
    if (/^`.+`$/.test(p)) return el('code', {}, p.slice(1, -1));
    if (/^~~.+~~$/.test(p)) return el('s', {}, inline(p.slice(2, -2)));
    if (/^(\*[^*]+\*|_[^_]+_)$/.test(p)) return el('i', {}, inline(p.slice(1, -1)));
    const link = p.match(/^!?\[([^\]]*)\]\((.+)\)$/);
    return link ? el('span', { title: link[2] }, inline(link[1])) : p;
  });
  const box = el('div', { class: 'md' });
  let para = [], lists = [];
  const flush = () => { if (para.length) box.append(el('p', {}, inline(para.join(' ')))); para = []; };
  for (const raw of String(src).replace(/\r/g, '').split('\n')) {
    const line = raw.replace(/^>\s?/, ''), li = line.match(/^(\s*)(?:[-*+]|\d+\.)\s+(.*)/), h = line.match(/^#{1,6}\s+(.*)/);
    if (li) {
      flush();
      const deep = li[1].length;
      while (lists.length && lists[lists.length - 1].deep > deep) lists.pop();
      let at = lists[lists.length - 1];
      if (!at || at.deep < deep) {
        const ul = el('ul', {});
        (at && at.ul.lastChild ? at.ul.lastChild : box).append(ul);
        lists.push((at = { deep, ul }));
      }
      at.ul.append(el('li', {}, inline(li[2])));
    } else if (!line.trim()) { flush(); lists = []; }
    else if (h || /^\*\*[^*]+\*\*:?$/.test(line.trim())) {
      flush(); lists = [];
      const t = h ? h[1] : line.trim().replace(/\*\*/g, '');
      // (A whole sentence written as a heading is a paragraph with bold words.)
      box.append(h && t.length > 70 ? el('p', {}, inline(t)) : el('div', { class: 'md-h' }, inline(t)));
    } else if (/^\s*(-{3,}|\*{3,})\s*$/.test(line)) { flush(); lists = []; }
    else if (lists.length && /^\s/.test(line)) lists[lists.length - 1].ul.lastChild.append(' ', ...inline(line.trim()));
    else { lists = []; para.push(line.trim()); }
  }
  flush();
  return box;
}
const confirmBox = (title, text, yes = 'Yes') => modal(title, text, [['Cancel', false], [yes, true, true]]);
function gb(bytes) { return bytes >= 1e9 ? (bytes / 1e9).toFixed(1) + ' GB' : (bytes / 1e6).toFixed(0) + ' MB'; }
function when(secs) {
  if (!secs) return '';
  const d = new Date(secs * 1000);
  const now = new Date();
  const days = Math.round((new Date(now.getFullYear(), now.getMonth(), now.getDate()) - new Date(d.getFullYear(), d.getMonth(), d.getDate())) / 864e5);
  const time = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  if (days === 0) return 'Today ' + time;
  if (days === 1) return 'Yesterday ' + time;
  return d.toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' });
}

// Names and choices in title case: small words stay small unless they stand first or last; what has its own spelling (play.log, ReBAR, 2x) keeps it.
const SMALL = new Set(['a', 'an', 'and', 'as', 'at', 'but', 'by', 'for', 'from', 'in', 'into', 'nor', 'of', 'on', 'or', 'per', 'the', 'to', 'via', 'vs', 'with', 'is']);
const UNITS = new Set(['ms', 's', 'min', 'nits']);
function titleCase(t) {
  const words = String(t).split(' ');
  return words.map((w, i) => {
    const m = w.match(/^([("“]*)(\p{L}.*)$/u);
    if (!m) return w;
    const [, open, x] = m, bare = x.replace(/[^\p{L}]+$/u, ''), before = words[i - 1] || '';
    if (bare.split('-').some((p) => /.\p{Lu}|^\p{Lu}+$/u.test(p) && p.length > 1) || (UNITS.has(bare) && /^[\d.]+$/.test(before)) || /\.\w/.test(x)) return w;
    const edge = !i || i === words.length - 1 || open || /[:/)]$/.test(before) || /\)$/.test(x);
    if (SMALL.has(bare) && !edge) return w;
    return open + x.split('-').map((p, k) => (k && SMALL.has(p) ? p : p.charAt(0).toUpperCase() + p.slice(1))).join('-');
  }).join(' ');
}
const named = (key, own) => LABELS[key] || titleCase(nice(own).replace(/\s*\((experimental|mod)\)/i, ''));
// Darner calls the game "the title"; here it is the game.
const plain = (t) => t && sentence(t).replace(/\b([Tt])he title(?! bar)/g, '$1he game').replace(/\bdarner\b(?!\.exe)/g, 'Darner');
const isTrial = (r) => /experiment|\ba trial\b|for testing/i.test(`${r.label} ${r.about}`);

// Darner's ALL-CAPS row names in sentence case, its acronyms kept.
const KEEP = new Set(['FPS', 'HDR', 'DLSS', 'FSR', 'XESS', 'RTX', 'GPU', 'CPU', 'RAM', 'VRAM', 'MFG', 'INT8', 'VSYNC', 'PC', 'DLC', 'USB', 'HUD', 'UI', 'RT', 'RR',
  'TAA', 'LOD', 'SSS', 'NVIDIA', 'AMD', 'F1', 'F4', 'F7', 'F10', 'REBAR', 'DS', 'L2', 'R2', 'LT', 'RT', 'MB', 'GB', 'MIB', 'GIB', 'HZ', 'MS', 'SDR', 'EV', 'HLE', 'D3D12', 'DRED', 'API']);
const FIX = { REBAR: 'ReBAR', XESS: 'XeSS', MIB: 'MiB', GIB: 'GiB', HZ: 'Hz', MS: 'ms' };
function nice(label) {
  if (!label) return '';
  if (label !== label.toUpperCase() || !/[A-Z]{2}/.test(label)) return label;
  let first = true;
  return label.replace(/[A-Za-z0-9-]+/g, (w) => {
    const bare = w.replace(/-/g, '');
    let out;
    if (KEEP.has(bare) || /\d/.test(w) || (bare.length === 1 && !first && bare !== 'A')) out = FIX[bare] || w;
    else out = first ? w[0] + w.slice(1).toLowerCase() : w.toLowerCase();
    first = false;
    return out;
  });
}
const NAMES = { dlss: 'DLSS', fsr: 'FSR', xess: 'XeSS', taa: 'TAA', taau: 'TAAU', hdr: 'HDR', sdr: 'SDR', rcas: 'RCAS', cas: 'CAS', nis: 'NIS' };
function niceValue(t) {
  const s = String(t);
  return NAMES[s.toLowerCase()] || titleCase(nice(s));
}
// Some of F1's descriptions are all capitals too: they are read as sentences here.
const PROPER = { darner: 'Darner', windows: 'Windows', truekeys: 'TrueKeys', dualsense: 'DualSense', xbox: 'Xbox', playstation: 'PlayStation', steam: 'Steam', streamline: 'Streamline', reflex: 'Reflex', i: 'I' };
function sentence(t) {
  if (!t || /[a-z]{3}/.test(t.replace(/\([^)]*\)/g, '')) || !/[A-Z]{3}/.test(t)) return t;
  let first = true;
  return t.replace(/[A-Za-z0-9_'’-]+|[.!?:](?=\s)/g, (w) => {
    if (/^[.!?]$/.test(w)) { first = true; return w; }
    if (w === ':') return w;
    const low = w.toLowerCase();
    let out = w.includes('_') || /\d/.test(w) || KEEP.has(w) ? FIX[w] || w : KEEP.has(w.replace(/['’]S$/, '')) ? w.slice(0, -1) + 's' : PROPER[low] || low;
    if (first) out = out[0].toUpperCase() + out.slice(1);
    first = false;
    return out;
  });
}

// ---- the settings model ---------------------------------------------------------------------------------------------------------------------

// Rows the launcher can't set (only F1 can, or they need a live game): shown as a note on their tab.
const F1_ONLY = { mnk: 'Darner-Layout Key Bindings', keyboard_driving: 'Keyboard Driving Keys', pad_map: 'Controller Button Map', benchmark: 'Benchmark',
  see: 'See-Through View', text: 'Text Size', shot_name: 'Screenshot Names', bug_bundle: 'Bug Report Bundle', phone_photos: 'Phone Photos' };
// The four mouse rows F1 keeps in truekeys.ini while TrueKeys plays, by their names there and in the words F1 writes
// (panels/f1/base/mouse.rs); with Darner's own controls they are in its bindings.ini, which only F1 writes.
const TRUEKEYS = {
  sensitivity: { name: 'sensitivity', out: (v) => Number(v).toFixed(2), back: (t) => t },
  invert_y: { name: 'invert_y', out: (v) => (v === '1' ? 'true' : 'false'), back: (t) => (/^(1|true|on|yes)$/i.test(t) ? '1' : '0') },
  vehicle_auto_center: { name: 'vehicle_auto_center', out: (v) => ({ 1: 'on', 0: 'off', auto: 'auto' })[v], back: (t) => ({ on: '1', off: '0', auto: 'auto' })[t.toLowerCase()] ?? t },
  gas_rise: { name: 'gas_rise_ms', out: (v) => v, back: (t) => t },
};
// truekeys.ini's [mouse] defaults (native/truekeys/config/truekeys.ini), for a file the game has not written yet.
const TRUEKEYS_USUAL = { sensitivity: '1.0', invert_y: 'false', vehicle_auto_center: 'off', gas_rise_ms: '0' };

// Switches Darner reads only from its environment. They are written as `DARNER_X = v` lines of menu_style.ini, which darner.exe sets as variables at
// its start (apps/darner/src/native.rs `written`), and the launcher's PLAY passes them as well. Values and texts: docs/environment-variables.md.
const ENV = [
  { key: 'DARNER_ADS_SENS', about: 'Look sensitivity while aiming a weapon on foot, stick and direct camera.', values: [['', 'Default (1.0)'], ['0.25', '0.25'], ['0.5', '0.5'], ['0.75', '0.75'], ['1.25', '1.25'], ['1.5', '1.5'], ['2.0', '2.0']] },
  { key: 'DARNER_FLIGHT_MOUSE', about: 'In an aircraft\'s pilot seat, with flight keys bound, the mouse flies pitch and roll instead of turning the camera.', toggle: ['', '1'] },
  { key: 'DARNER_MOUSE_CAMERA_SMOOTH_MS', about: 'Direct mouse aim: spreads each camera\'s mouse motion over about this many milliseconds, for mice that report less often than the frame rate. Nothing is lost, only delayed.', values: [['', 'Off'], ['4', '4 ms'], ['8', '8 ms'], ['16', '16 ms'], ['25', '25 ms'], ['50', '50 ms']] },
  { key: 'DARNER_IMPULSE_GAIN', about: 'Strength of the vehicle trigger feedback. Off leaves the game\'s own trigger rumble.', values: [['', 'Default (1)'], ['0', 'Off'], ['0.5', '0.5'], ['1.5', '1.5'], ['2', '2']] },
  { key: 'DARNER_IMPULSE_WHEELS', about: 'At the wheel, wheelspin, slip under the brakes and slides are felt by the wheels\' own slip. Off: guessed from the vehicle\'s speed, as before.', toggle: ['0', ''], defaultOn: true },
  { key: 'DARNER_PS_CREATE_SELECT', about: 'The PlayStation pad\'s Create (Share) button also acts as Select (View), as before. Off: only the touchpad click is Select.', toggle: ['', '1'] },
  { key: 'DARNER_GRIPS_LOWPASS_HZ', about: 'What is above so many Hz is not played by the grips. Lower (120 to 200) for less of it to be heard; the finer effects go with it.', values: [['', 'Default (1300 Hz)'], ['120', '120 Hz'], ['200', '200 Hz'], ['400', '400 Hz'], ['800', '800 Hz']] },
  { key: 'DARNER_UPDATE_CHECK', about: 'At the start, one request asks for the newest Darner release\'s name; a newer one is said in the console and at the top of the picture. Nothing is downloaded. (This launcher\'s System tab can build the update.)', toggle: ['0', ''], defaultOn: true },
  { key: 'DARNER_NV_HEAP_OFFER', about: 'On NVIDIA with the driver\'s shader heap below 1024 MiB, the start asks Windows for an administrator\'s yes to set it to 2048 MiB (1024 MiB on an 8 GB card), then starts again. Off: it never asks. The System tab sets it too.', toggle: ['0', ''], defaultOn: true },
  { key: 'DARNER_NO_MODS', about: 'Skips the .dll and .asi files in the mods folders. (winmm.dll and xinput1_4.dll beside darner.exe are still loaded.)', toggle: ['', '1'] },
  { key: 'DARNER_PROFILE_AUDIO', about: 'The startup player picker\'s sounds. Off keeps it silent.', toggle: ['0', ''], defaultOn: true },
  { key: 'DARNER_PLAY_LOG', about: 'Off writes no play.log.', toggle: ['0', ''], defaultOn: true },
  { key: 'DARNER_ACH_TROPHY', about: 'The pause menu\'s Achievements entry shows a trophy. Off: it keeps the copied Settings icon.', toggle: ['0', ''], defaultOn: true },
  { key: 'DARNER_SOUND_BACKS', about: 'On a 5.1 output whose rear pair is at the back, the title\'s side channels are handed to Windows as back channels. Off: Windows spreads them over the front and back, and sounds from behind play in front too.', toggle: ['0', ''], defaultOn: true },
  { key: 'DARNER_UI_PCT', about: 'The size of Darner\'s own boxes on the picture (F1, notices), in percent. By default it goes by the picture\'s height.', values: [['', 'By the picture'], ['75', '75%'], ['100', '100%'], ['125', '125%'], ['150', '150%'], ['200', '200%']] },
  { key: 'DARNER_DSTORAGE_CACHE_GB', about: 'Textures are kept unpacked in the cache folder from one run to the next, up to this size. Off: none are kept, and none kept before are used.', values: [['', 'Default (20 GiB)'], ['0', 'Off'], ['10', '10 GiB'], ['40', '40 GiB'], ['60', '60 GiB']] },
  { key: 'DARNER_REFLEX_LEAD', about: 'A trial. With Reflex on (not boost) and no generated frames, how long a tick waits is Darner\'s own reckoning, not the driver\'s. On one PC 7 to 13% more frames a second. No effect where Streamline sees to Reflex.', toggle: ['', '1'], exp: true },
  { key: 'DARNER_PARALLEL_COMPUTE', about: 'To be tried out: the title\'s own asynchronous compute runs beside more recording threads than its five. While Reflex is on, the tick\'s wait is Darner\'s own reckoning and boost rests.', toggle: ['', '1'], exp: true },
  { key: 'DARNER_KEEP_ON_CARD', about: 'On trial, what counts most when Windows has to move something out of the card\'s memory: 1 pictures of up to 16 MiB the card writes (sky, clouds), 2 those of up to 64 MiB and the game\'s buffers.', values: [['', 'Default (0)'], ['1', '1'], ['2', '2']], exp: true },
  { key: 'DARNER_MAKE_ROOM', about: 'Off: textures nobody shows no longer leave more of the card\'s memory free while Windows has moved some of it out.', toggle: ['0', ''], defaultOn: true, exp: true },
  { key: 'DARNER_PC_RENDER_OFFLOAD', about: 'Native: the calls into the card\'s command lists are made by threads of their own, beside the ones that record. For tests; costs processor threads.', values: [['', 'Off'], ['1', '3 threads'], ['2', '2'], ['4', '4'], ['6', '6']], exp: true },
  { key: 'DARNER_PACKED_GRASS', about: 'Uses packed grass mesh and pixel shaders made on this PC (fewer rows per vertex). On by default for NVIDIA cards with SV_Barycentrics.', values: [['', 'Default'], ['0', 'Off'], ['1', 'On']], exp: true },
  { key: 'DARNER_EFFICIENCY_MODE', about: 'By default Darner opts out of Windows\' execution-speed throttling (EcoQoS). On leaves execution speed to Windows.', toggle: ['', '1'], exp: true },
  { key: 'DARNER_TITLE_PRIORITIES', about: 'By default the title\'s "idle" and "lowest" thread priorities are given as "below normal", so its streaming threads aren\'t starved. As asked: the title\'s own; Normal is a test.', values: [['', 'Default'], ['0', 'As asked'], ['normal', 'Normal (test)']], exp: true },
  { key: 'DARNER_LIGHT_EARLY', about: 'A test, native renderer only. Off: indirect light that is new to a place is evened out with its neighbours in its first frame alone, as in v2026.12.27.01. No effect while "Steady indirect light" is on.', toggle: ['0', ''], defaultOn: true, exp: true },
  { key: 'DARNER_HAIR_SHADOW', about: 'Native only: hair stands in the sun\'s shadow (without it, hair with the sun behind it glows). Off: as the engine has it.', toggle: ['0', ''], defaultOn: true, exp: true },
  { key: 'DARNER_WATER_ORDER', about: 'Native only: what bodies do to the water goes on the list of its own frame. Off leaves the engine\'s own way.', toggle: ['0', ''], defaultOn: true, exp: true },
  { key: 'DARNER_SCRIPT_NULL', about: 'A script that calls a method of an object that is gone gets 0 and goes on instead of ending the game. Off leaves the crash.', toggle: ['0', ''], defaultOn: true, exp: true },
  { key: 'DARNER_RR_GLASS_GUIDES', about: 'Glass tells Ray Reconstruction its own direction, roughness and reflection distance. Off: to see whether a flicker in a pane comes from them.', toggle: ['0', ''], defaultOn: true, exp: true },
  { key: 'DARNER_RR_SSS_GUIDE', about: 'Gives Ray Reconstruction the subsurface scattering guide for sharper skin detail.', toggle: ['0', ''], defaultOn: true, exp: true },
  { key: 'DARNER_POSTFX_GRID', about: 'The local-exposure grid leaves out the dark edges and overlay F1 leaves out of the picture, so no square blocks show in the sky. Off: the old grid, to compare.', toggle: ['0', ''], defaultOn: true, exp: true },
  { key: 'DARNER_POSTFX_GUIDE', about: 'No square blocks beside bright lights, wires or windows. Off: v2026.12.16.02\'s handling.', toggle: ['0', ''], defaultOn: true, exp: true },
  { key: 'DARNER_D3D12_DRED', about: 'On a lost card (0x887A0005 / 0x887A0006) the log names the command each list stopped at. Costs about a fifth more time per frame: for finding a crash, not for playing.', toggle: ['', '1'], exp: true },
  { key: 'DARNER_D3D12_DEBUG', about: 'Windows\' D3D12 debug layer (needs the Graphics Tools optional feature). Very slow.', toggle: ['', '1'], exp: true },
  { key: 'DARNER_STACKS_AT_KILL', about: 'Prints every thread\'s stack when the title\'s 30 s watchdog ends the run, to name what the frame loop was stuck in.', toggle: ['', '1'], exp: true },
  { key: 'DARNER_AGILITY', about: 'Runs on Windows\' own D3D12 runtime instead of the bundled Agility SDK 1.620. For tracking down 0x887A0005.', toggle: ['', '0'], exp: true },
];

// Graphics presets as Darner's (panels/f1/picture.rs PRESETS): console, resolution, upscaler mode, texture detail and four start rows.
const PRESETS = {
  ultra: { s: true, res: '1920x1080', mode: 'performance', tex: '2 levels down', rt: 'off', amb: '', spec: '', air: '' },
  low: { s: true, res: '1920x1080', mode: 'performance', tex: '1 level down', rt: 'off', amb: '0.8', spec: '1', air: '1' },
  medium: { s: true, res: '1920x1080', mode: 'quality', tex: '1 level down', rt: 'off', amb: '0.8', spec: '1', air: '1' },
  high: { s: false, res: '2560x1440', mode: 'quality', tex: '1 level down', rt: 'off', amb: '0.8', spec: '1', air: '1' },
  veryhigh: { s: false, res: '2560x1440', mode: 'native', tex: 'default', rt: 'software', amb: '0.8', spec: '1', air: '1' },
  max: { s: false, res: '3840x2160', mode: 'native', tex: 'default', rt: 'hardware', amb: '0.8', spec: '1', air: '1' },
};
const PRESET_LABEL = { ultra: 'Ultra Perf.', low: 'Low', medium: 'Medium', high: 'High', veryhigh: 'Very High', max: 'Max' };

const SUBS = PAGES.map(([id, label]) => [id, label]);
// Where a setting that pages.js does not know goes, by its tab in F1.
const F1_TAB = {
  'look.tab.picture': 'graphics', 'look.tab.shadows': 'graphics', 'look.tab.effects': 'effects', 'look.tab.lighting': 'effects',
  'look.tab.memory': 'memory', 'look.tab.frames': 'framegen', 'look.tab.display': 'display', 'look.tab.stats': 'overlay',
  'look.tab.controls': 'controls', 'look.tab.tools': 'game', 'look.tab.advanced': 'advanced',
};

function buildIndex() {
  IDX = { opt: {}, nat: {}, row: {}, byEnv: {}, envTaken: new Set() };
  for (const o of CAT.options) IDX.opt[o.key] = o;
  for (const n of CAT.native) IDX.nat[n.key] = n;
  for (const r of CAT.rows) {
    IDX.row[r.key] = r;
    if (r.first) { IDX.byEnv[r.first] = r; IDX.envTaken.add(r.first); }
  }
  for (const o of CAT.options) if (o.env) IDX.envTaken.add(o.env);
  // The pages of pages.js, then what they do not name.
  IDX.sections = {};
  const known = new Set();
  for (const [id, , groups] of PAGES) IDX.sections[id] = groups.map(([label, keys]) => ({ label, keys: keys.split(' ').map((k) => (known.add(k), k)) }));
  const add = (tab, label, key, note) => {
    if (known.has(key)) return;
    known.add(key);
    let s = IDX.sections[tab].find((x) => x.label === label);
    if (!s) IDX.sections[tab].push((s = { label, keys: [], note }));
    s.keys.push(key);
  };
  known.add('+picture_preset');
  const untested = CAT.options.filter((o) => o.page === 'untested' && !known.has(o.key)).map((o) => o.key);
  for (const [label, fits] of UNTESTED) {
    for (const k of untested) if (fits.test(k)) add('experimental', label, k, label === UNTESTED[0][0] ? 'The game has the options below, but nobody has found out what they do here. Changing them is a test.' : null);
  }
  for (const t of CAT.layout) {
    if (/quick/.test(t.tab)) continue;
    const tab = F1_TAB[t.tab] || (/frame/i.test(t.label) ? 'framegen' : /display/i.test(t.label) ? 'display' : /stat/i.test(t.label) ? 'overlay' : /tool/i.test(t.label) ? 'game' : 'advanced');
    for (const k of t.sections.flatMap((s) => s.keys)) {
      const r = k[0] === '+' ? IDX.row[k.slice(1)] : IDX.opt[k];
      if (r && r.ready !== false) add(isTrial(r) ? 'experimental' : tab, 'New Settings', k);
    }
  }
}

// One setting the page shows, whatever file holds it.
function item(k) {
  if (k.startsWith('DARNER_')) { const e = ENV.find((x) => x.key === k); return e && !IDX.envTaken.has(k) ? envItem(e) : null; }
  if (k[0] === '*') return special(k.slice(1));
  if (k[0] === '+') {
    const r = IDX.row[k.slice(1)];
    if (!r || !r.ready) return null;
    return rowItem(r);
  }
  const o = IDX.opt[k];
  if (!o) return null;
  return optItem(o);
}

function optItem(o) {
  const nat = IDX.nat[o.key];
  const texts = nat ? nat.choices : o.choices.map((c) => c.text);
  const cur = S.settings[o.key];
  const isDefault = cur == null || cur.toLowerCase() === 'default';
  const say = (t) => (CHOICES[o.key] || {})[t] || niceValue(t);
  const def = o.layerDefault ? `Default (${say(o.layerDefault)})` : 'Default';
  let choices = [{ v: null, name: def }].concat(texts.map((t) => ({ v: t, name: say(t) })));
  // An on/off option whose default is known is a plain switch; its default place writes `default`.
  const usual = String(o.layerDefault).toLowerCase(), plainSwitch = texts.length === 2 && /^(off|on)$/.test(usual) && texts.every((t) => /^(off|on)$/i.test(t));
  if (plainSwitch) choices = [{ v: null, name: say(usual) }, ...choices.filter((c) => c.v && c.v.toLowerCase() !== usual)];
  let at = isDefault || (plainSwitch && cur.toLowerCase() === usual) ? 0 : choices.findIndex((c) => c.v != null && c.v.toLowerCase() === cur.toLowerCase());
  if (at < 0) choices.push({ v: cur, name: cur + ' (kept)' }), (at = choices.length - 1);
  return {
    id: 'o:' + o.key, key: o.key, label: named(o.key, o.label), own: o.label, about: ABOUTS[o.key] || plain(o.about), choices, at, changed: at !== 0,
    tag: o.when && o.when.at === 'start' ? 'next start' : o.when && o.when.at === 'reset' ? 'new picture' : null,
    exp: o.page === 'untested' || isTrial(o),
    write: (c) => [{ store: 'settings', key: o.key, value: c.v, section: o.page === 'untested' ? 'untested' : 'picture' }],
  };
}

function rowItem(r) {
  let store = r.store, key = r.nativeKey || r.key, cur;
  const tkRow = TRUEKEYS[r.key];
  if (tkRow && !truekeysOn()) return { id: 'r:' + r.key, key: r.key, f1only: named(r.key, r.label) + ' (With Darner\'s Own Controls)' };
  const tk = !!tkRow;
  if (store === 'settings') cur = S.settings[key];
  else if (store === 'menu') cur = S.menu[key];
  else if (tk) { store = 'truekeys'; key = tkRow.name; const t = S.truekeys[key] ?? TRUEKEYS_USUAL[key]; cur = t == null ? null : tkRow.back(t); }
  else cur = S.controls[key];
  const choices = r.values.map((v) => ({ v: v.v, ini: v.ini, name: (CHOICES[r.key] || {})[v.v] || niceValue(v.name) }));
  let at;
  if (cur == null || (store === 'settings' && cur.toLowerCase() === 'default')) at = 0;
  else {
    const same = (a, b) => a.toLowerCase() === b.toLowerCase() || (/^-?[\d.]+$/.test(a) && /^-?[\d.]+$/.test(b) && Number(a) === Number(b));
    at = choices.findIndex((c) => same(store === 'settings' ? String(c.ini) : String(c.v), String(cur)));
    if (at < 0) { choices.push({ v: cur, ini: cur, name: cur + ' (kept)' }); at = choices.length - 1; }
  }
  // While TrueKeys plays, the default is TrueKeys' own.
  const def = tk ? Math.max(0, choices.findIndex((c) => { const u = tkRow.back(TRUEKEYS_USUAL[tkRow.name]); return c.v === u || (u !== '' && Number(c.v) === Number(u)); })) : 0;
  const tag = r.atOnce ? null : r.begin ? 'next start' : null;
  const note = tk ? 'Kept in truekeys.ini while TrueKeys plays.' : null;
  return {
    id: 'r:' + r.key, key: r.key, label: named(r.key, r.label), own: r.label, about: ABOUTS[r.key] || plain(r.about), choices, at, def, changed: at !== def, tag, fine: r.fine, note,
    exp: isTrial(r),
    write: (c, i) => {
      if (store === 'settings') return [{ store, key, value: i === 0 ? 'default' : String(c.ini) }];
      if (store === 'menu') return [{ store, key, value: i === 0 ? null : String(c.v) }];
      if (store === 'truekeys') return [{ store, key, value: tkRow.out(String(c.v)) }];
      return [{ store, key, value: String(c.v) }];
    },
  };
}

// As darner-input truekeys::on: TrueKeys plays unless the player picked Darner's own controls (DARNER_PC_CONTROLS=darner, F1's pc_controls row).
function truekeysOn() {
  const v = S.menu.DARNER_PC_CONTROLS ?? S.menu.pc_controls;
  return !(v && v.trim().toLowerCase() === 'darner');
}

function consoleNow() {
  const kept = S.menu.console;
  if (kept === 'series-s' || kept === 'series-x') return kept;
  const vram = Math.max(0, ...S.pc.gpus.map((g) => g.vram_mb));
  return vram && vram <= 8192 ? 'series-s' : 'series-x';
}

function special(k) {
  if (k === 'console') {
    const vram = Math.max(0, ...S.pc.gpus.map((g) => g.vram_mb));
    const auto = vram && vram <= 8192 ? 'Series S' : 'Series X';
    const choices = [{ v: null, name: `Auto (${auto})` }, { v: 'series-x', name: 'Series X' }, { v: 'series-s', name: 'Series S' }];
    const at = Math.max(0, choices.findIndex((c) => c.v === (S.menu.console ?? null)));
    return {
      id: 's:console', key: 'console', label: 'Console', tag: 'next start', choices, at, changed: at !== 0,
      about: 'Which Xbox the game believes it runs on. Series X gives the higher resolutions and detail; Series S is lighter. Auto: Series S on a card with 8 GB or less, else Series X.',
      write: (c) => [{ store: 'menu', key: 'console', value: c.v }],
    };
  }
  if (k === 'heap') return { id: 's:heap', key: 'heap', special: 'heap', label: LABELS.heap };
  if (k === 'fetch') return { id: 's:fetch', key: 'fetch', special: 'fetch', label: LABELS.fetch };
  if (k in F1_ONLY) return { id: 's:' + k, key: k, f1only: F1_ONLY[k] };
  return null; // (folders and logs: on the System tab)
}

function envItem(e) {
  const cur = S.menu[e.key];
  let choices, at;
  if (e.toggle) {
    // toggle: [value when off, value when on] ('' = no line)
    choices = [{ v: e.toggle[0], name: 'Off' }, { v: e.toggle[1], name: 'On' }];
    const now = cur ?? '';
    at = now === e.toggle[1] ? 1 : now === e.toggle[0] ? 0 : (e.defaultOn ? 1 : 0);
  } else {
    choices = e.values.map(([v, name]) => ({ v, name: titleCase(name) }));
    at = choices.findIndex((c) => c.v === (cur ?? ''));
    if (at < 0) { choices.push({ v: cur, name: cur + ' (kept)' }); at = choices.length - 1; }
  }
  return {
    id: 'e:' + e.key, def: Math.max(0, choices.findIndex((c) => c.v === '')), key: e.key, label: LABELS[e.key], about: plain(e.about) + `  (${e.key})`, choices, at, exp: e.exp,
    changed: (cur ?? '') !== '', tag: 'next start', bool: !!e.toggle,
    write: (c) => [{ store: 'menu', key: e.key, value: c.v === '' ? null : c.v }],
  };
}

function dlss5Items() {
  const rows = CAT.dlss5;
  return rows.map((d) => {
    let at;
    if (d.setting) {
      const nat = IDX.nat[d.setting];
      const cur = S.settings[d.setting];
      at = cur == null || cur.toLowerCase() === 'default' ? d.default : Math.max(0, nat.choices.findIndex((t) => t.toLowerCase() === cur.toLowerCase()));
    } else {
      const cur = S.dlss5[d.key];
      at = cur == null ? d.default : d.values.findIndex((t) => t.toLowerCase() === String(cur).toLowerCase());
      if (at < 0) at = d.default;
    }
    return {
      id: 'd:' + d.key, def: d.default, key: d.key, label: named('d:' + d.key, d.label), own: d.label, about: plain(d.about), choices: d.values.map((v) => ({ v, name: niceValue(v) })), at, changed: at !== d.default,
      exp: /experimental/i.test(d.about || ''),
      write: (c, i) => {
        if (d.setting) return [{ store: 'settings', key: d.setting, value: i === d.default ? 'default' : IDX.nat[d.setting].choices[i] }];
        return { dlss5: d.key, index: i };
      },
    };
  });
}

// ---- writing -------------------------------------------------------------------------------------------------------------------------------

function blockedReason() {
  if (S.running) return 'Darner is running. Change settings in F1 while it runs, or here after it has closed (F1 writes its own copy when you leave it).';
  return null;
}

// Writes go out one after another in the order of the clicks. The state is read again once the last one is through, so a click made meanwhile is
// never drawn over with what the files held before it.
let chain = Promise.resolve();
let writes = 0;
function enqueue(job) {
  const mine = ++writes;
  chain = chain.then(job).catch((e) => toast(String(e), true)).then(() => (mine === writes ? refresh() : null));
  return chain;
}

// Puts each [item, choice] in its file, and `extra` lines of menu_style.ini. With a label, the toast says it and offers to take it back.
const commit = (picks, options) => enqueue(() => put(picks, options));
async function put(picks, { label, undo = true, extra = [] } = {}) {
  const before = picks.map(([it, , was]) => [it, was ?? it.at]);
  const extraBefore = extra.map((c) => ({ ...c, value: S.menu[c.key] ?? null }));
  const changes = [];
  const nr = {};
  for (const [it, i] of picks) {
    const w = it.write(it.choices[i], i);
    if (w.dlss5) nr[w.dlss5] = w.index;
    else changes.push(...w);
  }
  changes.push(...extra);
  if (Object.keys(nr).length) {
    const rows = CAT.dlss5.filter((d) => !d.setting).map((d) => {
      const cur = S.dlss5[d.key];
      let idx = d.key in nr ? nr[d.key] : (cur == null ? d.default : d.values.findIndex((t) => t.toLowerCase() === String(cur).toLowerCase()));
      if (idx < 0) idx = d.default;
      return [d.key, d.values[idx]];
    });
    await invoke('set_dlss5', { rows });
    for (const [k, v] of rows) S.dlss5[k] = v; // the next write is made from these
  }
  if (changes.length) await invoke('set_values', { changes });
  if (label) toast(label, false, undo ? ['Undo', () => takeBack(before, extraBefore)] : null);
  else saved();
}
// For a change of many rows: what to change is worked out from the files as the writes before it left them.
const commitFrom = (work) => enqueue(async () => { S = await invoke('state'); await work(); });
function takeBack(before, extra) {
  const why = blockedReason();
  if (why) return toast(why, true);
  commit(before, { label: 'Back as it was.', undo: false, extra });
}
function apply(it, i) {
  const was = it.at;
  it.at = i;
  it.changed = i !== defOf(it);
  commit([[it, i, was]]);
}
const defOf = (it) => it.def ?? 0;

let savedTimer = 0;
function saved() {
  const n = $('status-line').parentElement;
  n.classList.add('saved');
  clearTimeout(savedTimer);
  savedTimer = setTimeout(() => n.classList.remove('saved'), 1400);
}

function resetPage() {
  const why = blockedReason();
  if (why) return toast(why, true);
  const tab = sub;
  const label = SUBS.find((x) => x[0] === tab)[1];
  return commitFrom(async () => {
    const items = itemsOf(tab).filter((it) => it.choices && it.changed);
    if (!items.length) return toast(`Everything on ${label} is at its default.`);
    await put(items.map((it) => [it, defOf(it)]), { label: `${label}: ${items.length} setting${items.length === 1 ? '' : 's'} back at the default.` });
  });
}

function presetHolds(p) {
  const opt = (key, text) => {
    const cur = S.settings[key];
    if (text === 'default') return cur == null || cur.toLowerCase() === 'default';
    return cur != null && cur.toLowerCase() === text.toLowerCase();
  };
  const start = (envVar, v) => {
    const r = IDX.byEnv[envVar];
    if (!r || !v) return true;
    const c = r.values.find((x) => x.v === v);
    if (!c) return true;
    const it = rowItem(r);
    return it.choices[it.at] && it.choices[it.at].v === v;
  };
  return (consoleNow() === 'series-s') === p.s && opt('resolution', p.res) && opt('upscaler_mode', p.mode) && opt('texture_detail', p.tex) &&
    start('DARNER_MENU_RT', p.rt) && start('DARNER_AMBIENT', p.amb) && start('DARNER_AMBIENT_SPECULAR', p.spec) && start('DARNER_AMBIENT_AIR', p.air);
}

function currentPreset() {
  const kept = S.menu.picture_preset;
  return kept && PRESETS[kept] && presetHolds(PRESETS[kept]) ? kept : 'custom';
}

function applyPreset(name) {
  const why = blockedReason();
  if (why) return toast(why, true);
  return commitFrom(async () => {
    const p = PRESETS[name];
    // As F1: only what does not hold already is written (an Auto console that is the right one stays Auto).
    const picks = [];
    const pick = (it, v) => {
      if (!it) return;
      const i = it.choices.findIndex((c) => String(c.v ?? 'default').toLowerCase() === v.toLowerCase());
      if (i >= 0 && i !== it.at) picks.push([it, i]);
    };
    if ((consoleNow() === 'series-s') !== p.s) pick(special('console'), p.s ? 'series-s' : 'series-x');
    pick(item('resolution'), p.res);
    pick(item('upscaler_mode'), p.mode);
    pick(item('texture_detail'), p.tex);
    for (const [envVar, v] of [['DARNER_MENU_RT', p.rt], ['DARNER_AMBIENT', p.amb], ['DARNER_AMBIENT_SPECULAR', p.spec], ['DARNER_AMBIENT_AIR', p.air]]) {
      const r = IDX.byEnv[envVar];
      if (r && v) pick(rowItem(r), v);
    }
    await put(picks, { label: `${PRESET_LABEL[name]} is on.`, extra: [{ store: 'menu', key: 'picture_preset', value: name }] });
  });
}

// ---- drawing a row ---------------------------------------------------------------------------------------------------------------------------

function isToggle(it) {
  if (it.bool) return true;
  if (it.choices.length !== 2) return false;
  const n = it.choices.map((c) => String(c.name).toLowerCase());
  return (n[0] === 'off' && n[1] === 'on') || (n[0] === 'on' && n[1] === 'off');
}

// Choices that are all numbers (100%, 0.5, 2x, 250 ms) are shown smallest first; F1 cycles them from its default. Default and "off"-like texts keep
// their place at the start.
function order(it) {
  const num = (c) => { const m = String(c.name).trim().match(/^[-+]?\d+(\.\d+)?/); return m ? parseFloat(m[0]) : null; };
  const idx = it.choices.map((_, i) => i);
  const nums = idx.filter((i) => num(it.choices[i]) != null);
  if (nums.length < 3) return idx;
  const rest = idx.filter((i) => num(it.choices[i]) == null);
  if (rest.length > 2) return idx;
  return rest.concat(nums.sort((a, b) => num(it.choices[a]) - num(it.choices[b])));
}

// The slab: one lit piece that slides to the chosen button instead of each button lighting up by itself.
function slide(box, on) {
  const s = box.querySelector(':scope > .slab');
  if (!s) return;
  s.style.opacity = on ? 1 : 0;
  if (!on || !on.offsetWidth) return;
  const first = !s.dataset.placed;
  if (first) s.style.transition = 'none';
  s.style.left = on.offsetLeft + 'px';
  s.style.width = on.offsetWidth + 'px';
  if (first) { s.dataset.placed = '1'; void s.offsetWidth; s.style.transition = ''; }
}

// A control draws itself from its item and can be told a new one (`sync`), so it moves to its new place instead of being made again.
function control(view) {
  const it = view.it;
  const pick = (i) => {
    const why = blockedReason();
    if (why) return toast(why, true);
    if (i === view.it.at || i == null) return;
    apply(view.it, i);
    view.sync(view.it);
    showHelp(view.it);
  };
  const ord = order(it);
  const step = (d) => pick(ord[ord.indexOf(view.it.at) + d]);
  if (isToggle(it)) {
    const onIdx = it.choices.findIndex((c) => String(c.name).toLowerCase() === 'on');
    const flip = () => pick(view.it.at === onIdx ? 1 - onIdx : onIdx);
    const b = el('button', { class: 'toggle', role: 'switch', tabindex: -1, 'aria-label': it.label, onclick: flip });
    return { node: b, step: (d) => pick(d > 0 ? onIdx : 1 - onIdx), enter: flip, draw: () => { const on = view.it.at === onIdx; b.classList.toggle('on', on); b.setAttribute('aria-checked', on); } };
  }
  const total = it.choices.reduce((n, c) => n + String(c.name).length, 0);
  if (it.choices.length <= 4 && total <= 30) {
    const btns = {};
    const box = el('div', { class: 'seg', role: 'radiogroup', 'aria-label': it.label }, el('span', { class: 'slab' }),
      ord.map((i) => (btns[i] = el('button', { role: 'radio', tabindex: -1, onclick: () => pick(i) }, it.choices[i].name))));
    return { node: box, step, enter: () => pick(ord[(ord.indexOf(view.it.at) + 1) % ord.length]), draw: () => {
      for (const i of ord) { btns[i].classList.toggle('on', i === view.it.at); btns[i].setAttribute('aria-checked', i === view.it.at); }
      slide(box, btns[view.it.at]);
    } };
  }
  const list = () => popup(mid, ord.map((i) => ({ label: view.it.choices[i].name, on: i === view.it.at, go: () => pick(i) })));
  const prev = el('button', { tabindex: -1, 'aria-label': 'Previous', onclick: () => step(-1) }, '❮');
  const next = el('button', { tabindex: -1, 'aria-label': 'Next', onclick: () => step(1) }, '❯');
  const name = el('em', {});
  const dots = it.choices.length <= 8 ? ord.map(() => el('i', {})) : [];
  const mid = el('button', { class: 'val', tabindex: -1, 'aria-haspopup': 'listbox', onclick: list }, name, dots.length ? el('span', {}, dots) : null);
  return { node: el('div', { class: 'stepper' }, prev, mid, next), step, enter: list, draw: () => {
    const pos = ord.indexOf(view.it.at);
    name.textContent = name.title = view.it.choices[view.it.at].name;
    dots.forEach((d, k) => d.classList.toggle('on', k === pos));
    prev.disabled = pos === 0;
    next.disabled = pos === ord.length - 1;
  } };
}

// A list that opens at a button: values, players, and PLAY's menu.
let pop = null;
function closePop(focus) {
  if (!pop) return;
  const p = pop;
  pop = null;
  p.box.remove();
  p.anchor.classList.remove('open');
  if (focus) (p.anchor.closest('.row') || p.anchor).focus();
}
function popup(anchor, entries, wide = 0) {
  if (pop && pop.anchor === anchor) return closePop(true);
  closePop();
  const box = el('div', { class: 'pop', role: 'listbox' }, entries.map((e) => el('button', { class: e.on ? 'on' : null, role: 'option', 'aria-selected': !!e.on + '', onclick: () => { closePop(true); e.go(); } },
    el('span', {}, e.label), e.on ? el('i', {}, '✓') : null)));
  const frame = $('window');
  frame.append(box);
  const f = frame.getBoundingClientRect(), a = (anchor.closest('.stepper') || anchor).getBoundingClientRect();
  const w = Math.max(wide, a.width / zoom), below = (f.bottom - a.bottom) / zoom - 14, above = (a.top - f.top) / zoom - 14;
  const up = box.offsetHeight > below && above > below;
  box.style.minWidth = w + 'px';
  box.style.maxHeight = Math.min(360, up ? above : below) + 'px';
  box.style.left = Math.max(8, Math.min((a.right - f.left) / zoom - box.offsetWidth, f.width / zoom - box.offsetWidth - 8)) + 'px';
  if (up) box.style.bottom = (f.bottom - a.top) / zoom + 6 + 'px'; else box.style.top = (a.bottom - f.top) / zoom + 6 + 'px';
  box.classList.toggle('up', up);
  anchor.classList.add('open');
  pop = { box, anchor };
  const on = box.querySelector('.on') || box.firstChild;
  if (on) { on.focus({ preventScroll: true }); box.scrollTop = on.offsetTop - box.clientHeight / 2; }
}

function marked(label) {
  const at = query ? label.toLowerCase().indexOf(query.toLowerCase()) : -1;
  return at < 0 ? [label] : [label.slice(0, at), el('mark', {}, label.slice(at, at + query.length)), label.slice(at + query.length)];
}

// One row: { it, node, sync, step, enter }.
let views = [];
function rowView(it) {
  if (it.special === 'heap') return { it, node: heapRow() };
  if (it.special === 'fetch') return { it, node: fetchRow() };
  const view = { it };
  const c = control(view);
  const dot = el('i', { class: 'chg', title: 'Changed from the default' });
  view.node = el('div', { class: 'row', tabindex: 0, 'data-id': it.id }, el('div', { class: 'name' }, el('span', {}, marked(it.label)),
    it.exp ? el('span', { class: 'tag exp' }, 'Experimental') : null, dot), c.node);
  view.step = c.step;
  view.enter = c.enter;
  view.sync = (next) => { view.it = next; dot.classList.toggle('there', !!next.changed); c.draw(); };
  view.node.addEventListener('mouseenter', () => showHelp(view.it));
  view.node.addEventListener('focus', () => showHelp(view.it));
  return view;
}

let helpPanel = null;
let helpFor = null;
function showHelp(it) {
  if (!helpPanel) return;
  helpFor = it.id;
  helpPanel.innerHTML = '';
  helpPanel.append(el('h3', {}, it.label), el('p', {}, it.about || 'No description.'));
  if (it.note) helpPanel.append(el('p', { class: 'dim' }, it.note));
  if (!it.choices) return;
  const def = it.choices[defOf(it)];
  helpPanel.append(el('dl', {}, el('dt', {}, 'Now'), el('dd', {}, it.choices[it.at].name),
    it.changed && def ? [el('dt', {}, 'Default'), el('dd', {}, def.name)] : null,
    it.tag === 'next start' ? [el('dt', {}, 'Applies'), el('dd', {}, 'Next start')] : null));
  if (it.changed) helpPanel.append(el('button', { class: 'btn', onclick: () => resetOne(it.id) }, 'Reset to Default'));
}
function resetOne(id) {
  const v = views.find((x) => x.it.id === id);
  if (!v || !v.sync || !v.it.changed) return;
  const why = blockedReason();
  if (why) return toast(why, true);
  apply(v.it, defOf(v.it));
  v.sync(v.it);
  showHelp(v.it);
}

function heapRow() {
  const r = el('div', { class: 'row', tabindex: 0 }, el('div', { class: 'name' }, 'NVIDIA Shader Heap', el('small', { id: 'heap-now' }, 'Reading the driver profile…')),
    el('button', { class: 'btn', onclick: () => setHeap(2048) }, 'Set 2048 MiB'),
    el('button', { class: 'btn', onclick: () => setHeap(1024) }, '1024 MiB'));
  const help = () => showHelp({ id: 's:heap', label: 'NVIDIA Shader Heap', about: 'How much memory NVIDIA\'s driver gives shaders. Darner needs more than the driver\'s 512 MiB. Setting it writes Darner\'s entry in the driver\'s profiles: Windows asks for an administrator\'s yes. Darner offers the same at its start.' });
  r.addEventListener('mouseenter', help);
  r.addEventListener('focus', help);
  readHeap();
  return r;
}
function readHeap() {
  const show = (t) => { const n = $('heap-now'); if (n) n.textContent = t.trim().split('\n').pop() || 'The driver gave no answer.'; };
  invoke('nv_profile').then(show, (e) => show(String(e)));
}
async function setHeap(mb) {
  toast('Windows asks for the administrator\'s yes in its own window. Come back here afterwards.');
  try { await invoke('set_heap', { mb }); } catch (e) { toast(String(e), true); }
}
function fetchRow() {
  return el('div', { class: 'row' }, el('div', { class: 'name' }, 'Frame Generation Files', el('small', {},
    `DLSS: ${S.runtimes.dlss ? 'there' : 'missing'} · FSR: ${S.runtimes.fsr ? 'there' : 'missing'}`)),
    el('button', { class: 'btn', onclick: () => tool(['get-dlss']) }, 'Get DLSS'),
    el('button', { class: 'btn', onclick: () => tool(['get-fsr']) }, 'Get FSR'));
}
async function tool(args) {
  try { await invoke('darner_tool', { args }); toast(args[0] === 'zip-logs' ? 'Zipping in a console window, which names the ZIP. It goes beside the Darner-play folder.' : 'Started in a console window.'); } catch (e) { toast(String(e), true); }
}
// DLSS 5's file: from a VODKA folder on this PC, else downloaded. While it is on its way the button says how far it is, and stops it.
let dl5 = null;
const dl5Text = () => (dl5 == null ? 'Get DLSS 5' : dl5 >= 100 ? 'Checking…' : S.runtimes.dlss5From ? 'Copying…' : `Stop (${dl5}%)`);
const dl5Button = (cls) => el('button', { class: 'btn dl5 ' + cls, onclick: getDlss5 }, dl5Text());
function dl5Shows(at) {
  dl5 = at;
  for (const b of document.querySelectorAll('.dl5')) b.textContent = dl5Text();
}
const dlss5Project = () => invoke('open_dlss5_project').catch((e) => toast(String(e), true));
async function getDlss5() {
  if (dl5 != null) return invoke('stop_dlss5');
  const from = S.runtimes.dlss5From;
  const ask = () => modal('Get the DLSS 5 File?', (from ? `It is copied from your VODKA folder (276 MB):\n${from}` :
    'It is downloaded from the DLSS Unlocked project on GitHub (192 MB). This is NVIDIA\'s library changed by the openNR project to run on every RTX card, so NVIDIA\'s signature is not on it. Have a look at the project first if you like.') +
    '\n\nIt is only kept if its SHA-256 is the one Darner itself checks for.', [['Cancel', false], ...(from ? [] : [['DLSS Unlocked on GitHub', 'project']]), [from ? 'Copy It' : 'Download It', true, true]]);
  let answer;
  while ((answer = await ask()) === 'project') dlss5Project(); // the question stays while the project is looked at
  if (!answer) return;
  if (dl5 != null) return;
  dl5Shows(0);
  const timer = setInterval(async () => { const at = await invoke('dlss5_progress').catch(() => null); if (at != null && dl5 != null) dl5Shows(at); }, 400);
  let failed = null;
  try { toast(await invoke('get_dlss5')); } catch (e) { failed = String(e); }
  clearInterval(timer);
  dl5Shows(null);
  if (failed) toast(failed, true, /stopped/.test(failed) ? null : ['Release Notes', () => invoke('open_release_page').catch((e) => toast(String(e), true))]);
  await refresh();
}
const openPath = (path) => invoke('open', { path }).catch((e) => toast(String(e), true));

// ---- the look --------------------------------------------------------------------------------------------------------------------------------

const LOOKS = [['sunset', 'Sunset Strip'], ['midnight', 'Midnight Neon'], ['poster', 'Poster']];
let drawn = null; // whose scene is up
function setLook(id) {
  const look = LOOKS.some((l) => l[0] === id) ? id : 'sunset';
  if (drawn !== look) { drawScene($('scene'), look); drawn = look; }
  document.body.dataset.look = look;
  try { localStorage.setItem('look', look); } catch { /* only spares a flash of the usual look at the start */ }
  document.querySelectorAll('.look').forEach((b) => { b.classList.toggle('on', b.dataset.look === look); b.setAttribute('aria-checked', b.dataset.look === look); });
}
let kept = Promise.resolve(); // one after another, so the last click is the one that stays
function keep(key, value) {
  S.config = { ...(S.config || {}), [key]: value };
  kept = kept.then(() => invoke('set_config', { key, value })).catch((e) => toast(String(e), true));
  return kept;
}
// The backdrop moves only where it is seen: on HOME, with the window in view and no game running.
function motion() {
  const on = nav === 'home' && !document.hidden && !(S && S.running) && !(S && S.config && S.config.motion === false);
  document.body.classList.toggle('still', !on);
}
// A version of the launcher as it is written: 1.0, and 1.0.1 only for a fix.
const short = (version) => version.replace(/^(\d+\.\d+)\.0$/, '$1');
// The launcher's own version.
let ownVersion = '';
async function showVersion() {
  ownVersion = 'v' + short(await window.__TAURI__.app.getVersion());
  $('own-version').textContent = ownVersion;
}
// A newer launcher than this one: looked for at the start (unless that is switched off) and when it is asked for. It shows in the top bar.
let newer = null;      // { version, notes }
let renewing = false;
async function checkLauncher(asked) {
  if (renewing) return;
  try {
    const r = await invoke('check_launcher');
    newer = r.newer ? r : null;
    if (asked) toast(newer ? `Launcher v${short(newer.version)} is out.` : `This is the newest launcher, ${ownVersion}.`);
  } catch (e) { if (asked) toast(String(e), true); }
  showNewer();
}
function showNewer() {
  const b = $('launcher-update');
  b.classList.toggle('hidden', !newer);
  b.disabled = renewing;
  b.textContent = renewing ? 'Updating Launcher…' : newer ? `Launcher Update v${short(newer.version)}` : '';
  b.title = newer ? `Darner Launcher ${short(newer.version)} is out. This updates the launcher only, not Darner or the game.` : '';
}
async function renew() {
  if (!newer || renewing) return;
  const pick = await modal(`Launcher Update: v${short(newer.version)}`, el('div', {}, el('p', { id: 'only-launcher' }, 'This updates the launcher only. Darner and the game stay as they are.'), newer.notes ? markdown(newer.notes) : ''), [['Later', false], ['Open in Browser', 'web'], ['Update Launcher and Restart', true, true]]);
  if (pick === 'web') return void invoke('open_launcher_page').catch((e) => toast(String(e), true));
  if (!pick) return;
  await chain; await kept; // the last changes are in their files first
  renewing = true; showNewer();
  toast('Getting the new launcher. It restarts by itself. Darner and the game are not changed.');
  try { await invoke('update_launcher'); } catch (e) { renewing = false; showNewer(); toast(String(e), true); }
}
function appearance() {
  const now = document.body.dataset.look;
  const onOff = (key, label) => {
    const show = () => { const on = S.config[key] !== false; b.classList.toggle('on', on); b.setAttribute('aria-checked', on); };
    const b = el('button', { class: 'toggle', role: 'switch', 'aria-label': label, onclick: async () => { const done = keep(key, S.config[key] === false); show(); motion(); await done; } });
    show();
    return b;
  };
  const help = (label, about) => ({ onmouseenter: () => showHelp({ id: 'l:' + label, label, about }) });
  return [el('div', { class: 'group' }, 'Appearance'),
    el('div', { class: 'row tall', ...help('Theme', 'How this launcher looks. It changes nothing in the game.') }, el('div', { class: 'name' }, 'Theme'),
      el('div', { class: 'looks', role: 'radiogroup', 'aria-label': 'Theme' }, LOOKS.map(([id, label]) => el('button', { class: 'look' + (id === now ? ' on' : ''), 'data-look': id, role: 'radio', 'aria-checked': id === now ? 'true' : 'false', onclick: () => { setLook(id); keep('theme', id); } }, el('i', {}), el('span', {}, label))))),
    el('div', { class: 'row', ...help('Moving Background', 'The palms sway and the city shifts with the mouse on Home. It always rests while the game runs.') }, el('div', { class: 'name' }, 'Moving Background'), onOff('motion', 'Moving Background')),
    el('div', { class: 'row', ...help('Minimize While Playing', 'The launcher minimizes when the game starts and comes back when you quit, or when the game stops by itself.') }, el('div', { class: 'name' }, 'Minimize While Playing'), onOff('minimize', 'Minimize While Playing')),
    el('div', { class: 'group' }, 'About'),
    el('div', { class: 'row', ...help('Made by ChampsDJ', `Darner Launcher ${ownVersion}. Its source code, new versions and what changed are on GitHub.`) }, el('div', { class: 'name' }, 'Made by ChampsDJ'),
      el('button', { class: 'btn', id: 'launcher-page', onclick: () => invoke('open_launcher_page').catch((e) => toast(String(e), true)) }, 'Darner Launcher on GitHub')),
    el('div', { class: 'row', ...help('Look for Launcher Updates', 'At the start, the launcher asks GitHub for its own newest version and shows a button at the top if there is one. Nothing is downloaded until you say so.') }, el('div', { class: 'name' }, 'Look for Launcher Updates'),
      el('button', { class: 'btn', id: 'launcher-check', style: 'margin-right:12px', onclick: () => checkLauncher(true) }, 'Check Now'), onOff('launcher_updates', 'Look for Launcher Updates'))];
}

// ---- pages -------------------------------------------------------------------------------------------------------------------------------------

// A tab's rows in their groups, as F1 has them: [{ label, note, items }].
function groupsOf(tab) {
  if (tab === 'dlss5') {
    const all = dlss5Items(), known = DLSS5_GROUPS.flatMap(([, keys]) => keys.split(' '));
    return [...DLSS5_GROUPS.map(([label, keys]) => ({ label, items: keys.split(' ').map((k) => all.find((it) => it.key === k)).filter(Boolean) })),
      { label: 'New Settings', items: all.filter((it) => !known.includes(it.key)) }].filter((g) => g.items.length);
  }
  return (IDX.sections[tab] || []).map((s) => ({ label: s.label, note: s.note, items: s.keys.map(item).filter(Boolean) }));
}
const itemsOf = (tab) => groupsOf(tab).flatMap((g) => g.items);
const changedOn = (tab) => itemsOf(tab).filter((it) => it.choices && it.changed).length;

function goSub(id) { sub = id; query = ''; onlyChanged = false; const s = $('search'); if (s) s.value = ''; render(); }

let onlyChanged = false;
let settingsKey = '';
function settingsPage(main) {
  // The frame of the page stays while the tabs change, so the bar slides and the search box keeps its text.
  if (!main.querySelector('.settings')) {
    settingsKey = '';
    const rail = el('div', { class: 'rail' },
      el('label', { class: 'search' }, el('input', { id: 'search', type: 'search', placeholder: 'Find a Setting', spellcheck: 'false', 'aria-label': 'Find a Setting', value: query,
        oninput: (e) => { query = e.target.value.trim(); render(); } })),
      el('div', { class: 'tabs' }, el('div', { class: 'bar' }), SUBS.map(([id, label]) => el('button', { 'data-sub': id, onclick: () => goSub(id) }, label, el('small', {})))));
    helpPanel = el('div', { class: 'panel info' });
    main.append(el('div', { class: 'settings' }, rail, el('div', { class: 'col' }), el('div', { class: 'side' }, helpPanel,
      el('div', { class: 'links' }, el('button', { class: 'btn', id: 'only', onclick: () => { onlyChanged = !onlyChanged; query = ''; $('search').value = ''; render(); } }),
        el('button', { class: 'btn quiet', id: 'reset', onclick: resetPage }, 'Reset Page')))));
  }
  const listing = !!query || onlyChanged;
  let all = 0;
  for (const b of main.querySelectorAll('.tabs button')) {
    const n = changedOn(b.dataset.sub), on = !listing && b.dataset.sub === sub;
    all += n;
    b.classList.toggle('on', on);
    b.querySelector('small').textContent = n || '';
    if (on) main.querySelector('.bar').style.top = b.offsetTop + 'px';
  }
  main.querySelector('.bar').style.opacity = listing ? 0 : 1;
  const only = $('only');
  only.replaceChildren(onlyChanged ? 'Show All' : 'Show Changed', el('em', {}, String(all)));
  only.classList.toggle('on', onlyChanged);
  $('reset').style.display = listing ? 'none' : '';

  const plan = listing ? listed() : page();
  const items = plan.groups.flatMap((g) => g.items);
  const key = JSON.stringify([nav, sub, query, onlyChanged, S.running, S.runtimes, plan.title, plan.warn, plan.foot, !!showMore[sub], items.map((it) => it.id + (it.choices ? it.choices.length : ''))]);
  const col = main.querySelector('.col');
  if (key !== settingsKey) {
    const same = settingsKey && JSON.parse(settingsKey).slice(0, 4).join() === [nav, sub, query, onlyChanged].join();
    const top = col.scrollTop;
    settingsKey = key;
    col.replaceChildren();
    views = [];
    col.append(el('h1', {}, plan.title));
    for (const t of plan.warn) col.append(el('div', { class: 'note warn' }, t));
    if (plan.need) col.append(dl5Button('acc need'));
    if (sub === 'dlss5') col.append(el('button', { class: 'btn need', id: 'dlss5-project', title: 'The project the DLSS 5 file is downloaded from', onclick: dlss5Project }, 'DLSS Unlocked on GitHub'));
    if (plan.presets) col.append(presetBar());
    if (plan.look) col.append(...appearance());
    for (const g of plan.groups) {
      if (g.label) col.append(el('div', { class: 'group' }, g.tab ? el('button', { onclick: () => goSub(g.tab) }, g.label) : g.label));
      if (g.note) col.append(el('div', { class: 'note' }, g.note));
      for (const it of g.items) { const v = rowView(it); views.push(v); col.append(v.node); }
    }
    if (plan.fine) col.append(el('button', { class: 'btn', onclick: () => { showMore[sub] = !showMore[sub]; render(); } }, showMore[sub] ? 'Hide Expert Settings' : `Show ${plan.fine} Expert Settings`));
    for (const t of plan.foot) col.append(el('div', { class: 'note' }, t));
    if (!items.length && !plan.look) col.append(el('div', { class: 'empty' }, onlyChanged ? 'Nothing is changed. Every setting is at its default.' : `No settings match “${query}”.`));
    enter(col, !same);
    col.scrollTop = same ? top : 0;
    if (!same || !views.some((v) => v.it.id === helpFor)) helpFor = null;
  }
  views.forEach((v, i) => { if (v.sync) v.sync(items[i]); });
  drawPresets();
  const first = views.find((v) => v.it.id === helpFor) || views.find((v) => v.sync);
  if (first) showHelp(first.it);
  else if (!items.length) helpPanel.replaceChildren(el('h3', {}, 'Nothing Here'), el('p', {}, 'Pick a page on the left, or search for something else.'));
}

function page() {
  const warn = [], foot = [];
  if (S.running) warn.push(blockedReason());
  const need = sub === 'dlss5' && !S.runtimes.dlss5;
  if (need) warn.push('DLSS 5 needs a file that is not here yet. Without it the picture stays as it is.');
  const f1only = [];
  let fine = 0;
  const groups = groupsOf(sub).map((g) => {
    f1only.push(...g.items.filter((it) => it.f1only).map((it) => it.f1only));
    fine += g.items.filter((it) => it.fine).length;
    return { ...g, items: g.items.filter((it) => !it.f1only && (!it.fine || showMore[sub])) };
  }).filter((g) => g.items.length);
  if (f1only.length) foot.push('Set in F1 in the game: ' + [...new Set(f1only)].join(', ') + '.');
  if (sub === 'controls') foot.push(truekeysOn()
    ? 'TrueKeys is on: key bindings are in truekeys.ini (Darner-play folder) and in F1 > Controls.'
    : 'Darner\'s own key layout is on: key bindings are set in F1 > Controls.');
  return { title: SUBS.find((x) => x[0] === sub)[1], warn, foot, fine, groups, presets: sub === 'graphics', look: sub === 'launcher', need };
}

// Search and "Show changed": rows of every tab under the tab's name.
function listed() {
  const q = query.toLowerCase();
  const groups = SUBS.map(([tab, label]) => ({ tab, label, items: itemsOf(tab).filter((it) => it.choices && (!onlyChanged || it.changed) &&
    (!q || (it.label + ' ' + (it.own || '') + ' ' + (it.about || '') + ' ' + it.key).toLowerCase().includes(q))) })).filter((g) => g.items.length);
  // A setting whose name has the word comes before one that only speaks of it.
  if (q) for (const g of groups) g.items.sort((a, b) => b.label.toLowerCase().includes(q) - a.label.toLowerCase().includes(q));
  const n = groups.reduce((t, g) => t + g.items.length, 0);
  return { title: onlyChanged ? 'Changed' : `${n} match${n === 1 ? '' : 'es'}`, warn: S.running ? [blockedReason()] : [], foot: [], groups,
    look: !!q && q.length > 2 && 'theme appearance moving background launcher look minimize while playing look for launcher updates'.includes(q) };
}

function presetHint(p) {
  const x = PRESETS[p];
  return `${x.s ? 'Series S' : 'Series X'}, ${x.res}, upscaler ${x.mode}, textures ${x.tex === 'default' ? 'full' : x.tex}, ray tracing ${x.rt}.`;
}
function presetBar() {
  const help = (label, about) => () => showHelp({ id: 'p:' + label, label, about });
  return el('div', { class: 'presets', id: 'presets' }, el('span', { class: 'slab' }),
    Object.keys(PRESETS).map((p) => el('button', { 'data-p': p, onmouseenter: help(PRESET_LABEL[p], presetHint(p) + ' The same as F1\'s preset.'), onclick: () => { lightPreset(p); applyPreset(p); } }, el('span', {}, PRESET_LABEL[p]))),
    el('div', { class: 'custom', 'data-p': 'custom', onmouseenter: help('Custom', 'Your own mix of the settings below.') }, el('span', {}, 'Custom')));
}
function lightPreset(p) {
  const box = $('presets');
  if (!box || (blockedReason() && p !== currentPreset())) return;
  for (const b of box.querySelectorAll('[data-p]')) b.classList.toggle('on', b.dataset.p === p);
  slide(box, box.querySelector('.on'));
}
const drawPresets = () => lightPreset(currentPreset());

// The page comes in with a short rise, only when it is another page.
function enter(node, yes = true) {
  node.classList.remove('enter');
  if (yes) { void node.offsetWidth; node.classList.add('enter'); }
}

// ---- HOME ------------------------------------------------------------------------------------------------------------------------------------

function homePage(main) {
  const p = S.profiles.find((x) => x.id === chosenPlayer()) || (S.profiles.length === 1 ? S.profiles[0] : null);
  const h = new Date().getHours();
  const hello = (h < 5 ? 'Late night' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening') + (p ? ', ' + p.name : '');
  const gpu = S.pc.gpus[0];
  const slots = p ? p.slots : S.profiles.flatMap((x) => x.slots);
  const last = Math.max(0, ...slots.map((s) => s.changed || 0));
  const pr = currentPreset();
  let title = ['Ready', 'to roll'];
  let text = (last ? `Last save: ${when(last).replace(/^(To|Yester)day (.*)/, (_, d, t) => d.toLowerCase() + 'day at ' + t)}. ` : 'No saves yet, so this is a fresh start. ') + (gpu ? `${pr === 'custom' ? 'Your own picture mix' : 'The ' + PRESET_LABEL[pr] + ' preset'} on the ${gpu.name.replace(/^NVIDIA (GeForce )?/, '').replace(/ /g, '\u00a0')}.` : '');
  if (!S.gameFound) { title = ['Where\'s', 'the game?']; text = S.gameFile ? (S.gameDir ? `The game is not in ${S.gameDir}.` : 'game-dir.txt names no folder.') + ' Correct it in game-dir.txt, or delete that file and choose the folder here.' : 'Choose the folder the game is in, and you can play. You only do this once.'; }
  else if (!S.darnerExe) { title = ['One file', 'to go']; text = 'darner.exe is not here yet. Download it from Darner\'s newest release and put it beside the launcher.'; }
  else if (S.running) { title = ['Game', 'on']; text = 'Darner is running. Settings open again here when it has closed; F1 has them in the game.'; }
  else if (S.updateRunning) { title = ['Tuning', 'up']; text = 'An update is being built. PLAY comes back when it is done.'; }
  const tile = (small, big, sub2, fn) => el('button', { class: 'tile', onclick: fn }, el('small', {}, small), el('b', {}, big), el('em', {}, sub2));
  const v = S.version || {};
  const newer = isNewer();
  main.append(el('div', { class: 'hero' }, el('div', { class: 'kicker' }, hello), el('h1', {}, title[0], el('br'), title[1]), el('p', {}, text),
    S.gameFound ? null : el('button', { class: 'btn acc', id: 'choose-game', onclick: chooseGame }, S.gameFile ? 'Show game-dir.txt' : 'Choose Game Folder'),
    S.gameFound && !S.darnerExe ? el('button', { class: 'btn acc', id: 'get-darner', onclick: getDarner }, 'Get darner.exe') : null,
    el('div', { class: 'tiles' },
      tile('Player', p ? p.name : 'Ask at the Start', p ? `${p.slots.length} save${p.slots.length === 1 ? '' : 's'}` : `${S.profiles.length} players`, () => { if (p) savesPlayer = p.id; go('saves'); }),
      tile('Picture', pr === 'custom' ? 'Custom' : PRESET_LABEL[pr], 'Change It', () => { sub = 'graphics'; query = ''; onlyChanged = false; go('settings'); }),
      tile('Darner', S.updateRunning ? 'Updating' : newer ? 'Update Ready' : update ? 'Up to Date' : v.tag || 'Unknown', S.updateRunning || newer ? 'Open' : 'Check for Updates', () => (S.updateRunning || newer ? go('system') : checkUpdate())),
      tile('Backups', S.backups.length ? String(S.backups.length) : 'None Yet', 'Back Up Now', backupNow))));
}

// ---- SAVES -----------------------------------------------------------------------------------------------------------------------------------

// The players' colours as Darner's player picker draws them (apps/darner/src/profile_pick.rs COLOURS).
const COLOURS = ['rgb(0,112,209)', 'rgb(214,62,96)', 'rgb(24,160,120)', 'rgb(226,142,36)', 'rgb(132,84,214)', 'rgb(0,164,196)', 'rgb(196,72,176)', 'rgb(110,122,140)'];
let savesPlayer = 'main';
let allBackups = false;

function savesPage(main) {
  const col = el('div', { class: 'col' });
  const side = el('div', { class: 'side' });
  main.append(col, side);
  col.append(el('h1', {}, 'Saves'));
  col.append(el('div', { class: 'label' }, 'Players: each has their own saves. The game settings are shared by all.'));
  if (!S.profiles.some((p) => p.id === savesPlayer)) savesPlayer = 'main';
  const players = el('div', { class: 'players' });
  for (const p of S.profiles) {
    const b = el('button', { class: 'card player' + (p.id === savesPlayer ? ' on' : ''), onclick: () => { savesPlayer = p.id; render(); }, ondblclick: () => renamePlayer(p) },
      el('div', { class: 'av', style: `background:${COLOURS[p.colour % 8]}` }, (p.name[0] || '?').toUpperCase()),
      el('div', { class: 'who' }, el('b', {}, p.name), el('span', {}, `${p.slots.length} save${p.slots.length === 1 ? '' : 's'}${p.id === 'main' ? ' · first player' : ''}`)));
    players.append(b);
  }
  if (S.profiles.length < 8) players.append(el('button', { class: 'card player add', onclick: addPlayer }, '+ Add a Player'));
  col.append(players);
  const p = S.profiles.find((x) => x.id === savesPlayer) || S.profiles[0];
  if (p) {
    col.append(el('div', { class: 'group' }, `${p.name}'s Saves`, el('small', {}, 'Double-click a player to rename')));
    const card = el('div', { class: 'card' });
    if (!p.slots.length) card.append(el('div', { class: 'empty' }, 'No saves yet.'));
    for (const s of p.slots) {
      card.append(el('div', { class: 'slot' }, el('div', { class: 'ico' }, s.name.replace(/\D/g, '').slice(-2) || 'S'),
        el('div', { class: 'txt' }, el('b', {}, s.name), el('span', {}, `version ${s.version}`)), el('div', { class: 'when' }, when(s.changed))));
    }
    col.append(card);
    col.append(el('button', { class: 'btn', onclick: () => openPath(p.folder) }, 'Open This Player\'s Folder'));
  }

  const bk = el('div', { class: 'card panel' });
  bk.append(el('h3', {}, 'Backups'), el('p', {}, 'A copy of every player\'s saves in Darner-play\\saves-backups. Restoring or importing makes a backup first.'));
  bk.append(el('button', { class: 'btn acc', onclick: backupNow }, 'Back Up Now'));
  bk.append(el('button', { class: 'btn', onclick: () => openPath(S.files.backups) }, 'Open Folder'));
  const list = el('div', {});
  for (const b of allBackups ? S.backups : S.backups.slice(0, 6)) {
    list.append(el('div', { class: 'kv' }, el('span', { class: 'bk-name', title: b.name + ' · ' + b.files + ' files' }, backupLabel(b.name)), el('button', { class: 'btn', onclick: () => restore(b.name) }, 'Restore')));
  }
  if (S.backups.length > 6) list.append(el('button', { class: 'btn', onclick: () => { allBackups = !allBackups; render(); } }, allBackups ? 'Show Fewer' : `Show ${S.backups.length - 6} Older`));
  if (!S.backups.length) list.append(el('p', { style: 'margin-top:8px' }, 'No backups yet.'));
  bk.append(list);

  const im = el('div', { class: 'card panel' });
  im.append(el('h3', {}, 'Import from VODKA'), el('p', {}, `Replaces ${p ? p.name + '\'s' : 'the chosen player\'s'} saves with those of a VODKA folder. Every player's saves are backed up first.`));
  for (const [id, label] of [['vodka-play', 'vodka-play'], ['vodka-continued-play', 'vodka-continued-play']]) {
    im.append(el('button', { class: 'btn', disabled: !S.vodka[id], title: S.vodka[id] ? '' : 'No saves there', onclick: () => importFrom(id, p) }, label));
  }
  side.append(bk, im);
}

// "2026-12-30_182009_before-import-from-vodka-play" as "Dec 30, 6:20 PM · before import from vodka-play".
function backupLabel(name) {
  const m = name.match(/^(\d{4})-(\d{2})-(\d{2})_(\d{2})(\d{2})(\d{2})(?:_(.*))?$/);
  if (!m) return name;
  const d = new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]);
  const at = d.toLocaleDateString([], { month: 'short', day: 'numeric' }) + ', ' + d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  return m[7] ? at + ' · ' + m[7].replace(/-/g, ' ') : at;
}

async function addPlayer() {
  try { await invoke('add_player'); toast('Player added. Double-click it to rename.'); } catch (e) { toast(String(e), true); }
  await refresh();
}
async function renamePlayer(p) {
  closeModal();
  $('modal-box').classList.remove('wide');
  $('modal-text').removeAttribute('tabindex');
  const box = el('input', { class: 'text-in', value: p.name, maxlength: 16 });
  $('modal-title').textContent = 'Rename ' + p.name;
  $('modal-text').innerHTML = '';
  $('modal-text').append(box);
  const btns = $('modal-buttons');
  btns.innerHTML = '';
  const close = () => closeModal();
  const ok = async () => {
    close();
    try { await invoke('rename_player', { id: p.id, name: box.value }); } catch (e) { toast(String(e), true); }
    await refresh();
  };
  box.addEventListener('keydown', (e) => { if (e.key === 'Enter') ok(); });
  btns.append(el('button', { class: 'btn', onclick: close }, 'Cancel'), el('button', { class: 'btn acc', onclick: ok }, 'Rename'));
  showModal(true);
  box.focus();
  box.select();
}
async function backupNow() {
  try { toast(await invoke('backup_saves')); } catch (e) { toast(String(e), true); }
  await refresh();
}
async function restore(name) {
  if (!(await confirmBox('Restore This Backup?', backupLabel(name) + '\n\nEvery player\'s saves are put back as they were in this backup. What is there now is backed up first.', 'Restore'))) return;
  try { toast(await invoke('restore_backup', { name })); } catch (e) { toast(String(e), true); }
  await refresh();
}
async function importFrom(from, p) {
  if (!p) return;
  if (!(await confirmBox('Import from ' + from + '?', `The saves of ${from} are copied into ${p.name}. What ${p.name} has now is backed up first.`, 'Import'))) return;
  try { toast(await invoke('import_saves', { from, into: p.id })); } catch (e) { toast(String(e), true); }
  await refresh();
}

// ---- MODS ------------------------------------------------------------------------------------------------------------------------------------

function modsPage(main) {
  const col = el('div', { class: 'col' });
  const side = el('div', { class: 'side' });
  main.append(col, side);
  col.append(el('h1', {}, 'Mods'));
  const noMods = S.menu.DARNER_NO_MODS === '1';
  if (noMods) col.append(el('div', { class: 'note warn' }, 'Mods are off for the next start (Settings > Game > Start Without Mods).'));
  const card = el('div', { class: 'card' });
  if (!S.mods.length) card.append(el('div', { class: 'empty' }, 'No mods. Put .asi or .dll mods in the Darner-play\\mods folder; Darner loads them at its start.'));
  for (const m of S.mods.sort((a, b) => a.name.localeCompare(b.name))) {
    card.append(el('div', { class: 'row' }, el('div', { class: 'name' }, m.name, el('small', {}, `${(m.bytes / 1024).toFixed(0)} KB · ${m.on ? 'loaded at the start' : 'off (in mods-disabled)'}`)),
      el('button', { class: 'toggle' + (m.on ? ' on' : ''), role: 'switch', 'aria-checked': m.on ? 'true' : 'false', 'aria-label': m.name, onclick: () => toggleMod(m) })));
  }
  col.append(card);
  const info = el('div', { class: 'card panel' });
  info.append(el('h3', {}, 'Where Mods Go'),
    el('p', {}, 'Darner loads .asi and .dll files from Darner-play\\mods at the start. Switching one off moves it to Darner-play\\mods-disabled.'),
    el('button', { class: 'btn acc', onclick: () => openPath(S.files.mods) }, 'Open the Mods Folder'));
  side.append(info);
}
async function toggleMod(m) {
  try { await invoke('toggle_mod', { name: m.name, on: !m.on }); } catch (e) { toast(String(e), true); }
  await refresh();
}

// ---- SYSTEM ------------------------------------------------------------------------------------------------------------------------------------

let update = null;   // check_update's answer
let build = null;    // build_tools' answer: what building from source needs, asked together with it
let fetching = false; // the source is on its way
const canBuild = () => !!build && !!build.git && !!build.rust && build.vc && build.sdk && build.roomOk && !!build.source;
// (Against what is installed now: an update may have been put in place since the question was asked. Release names sort by their date.)
const isNewer = () => !!update && (!(S.version && S.version.tag) || S.version.tag < update.latest);
// The newest release's notes over the page.
async function showNotes() {
  if (!update) await checkUpdate();
  if (!update) return;
  if (await modal(`Darner ${update.latest}`, update.notes ? markdown(update.notes) : 'This release has no notes.', [['Open in Browser', 'web'], ['Close', false, true]]) === 'web') invoke('open_release_page').catch((e) => toast(String(e), true));
}
let allVersions = false;
let updateErr = null;
let versionsList = [];

function checks() {
  const gpu = S.pc.gpus[0];
  const out = [];
  out.push([S.gameFound ? 'ok' : 'bad', 'Game Folder', S.gameFound ? S.gameDir : S.gameFile ? `game_scarlett_master.exe is not in the folder game-dir.txt names${S.gameDir ? ': ' + S.gameDir : ''}.` : 'Not chosen yet.', S.gameFound ? null : [S.gameFile ? 'Show File' : 'Choose', chooseGame]]);
  if (!S.darnerExe) out.push(['bad', 'darner.exe', 'Not here yet. It comes from Darner\'s newest release.', ['Get It', getDarner]]);
  if (gpu) {
    const drv = parseFloat(gpu.driver || '0');
    out.push([gpu.nvidia ? (drv >= 580 ? 'ok' : 'warn') : 'warn', 'Graphics Card', `${gpu.name}, ${(gpu.vram_mb / 1024).toFixed(0)} GB${gpu.driver ? ', driver ' + gpu.driver : ''}`]);
  }
  out.push([S.pc.ram_mb >= 16000 ? 'ok' : 'warn', 'Memory', `${(S.pc.ram_mb / 1024).toFixed(0)} GB RAM · ${S.pc.cpu}`]);
  out.push([/system managed/i.test(S.pc.pagefile) || /\d{5,}/.test(S.pc.pagefile) ? 'ok' : 'warn', 'Page File', S.pc.pagefile || 'unknown']);
  out.push([S.runtimes.dlss ? 'ok' : 'warn', 'DLSS Files', S.runtimes.dlss ? 'Streamline and DLSS are there.' : 'Missing: Darner fetches them with get-dlss.', S.runtimes.dlss ? null : ['Get DLSS', () => tool(['get-dlss'])]]);
  out.push([S.runtimes.xess ? 'ok' : 'opt', 'XeSS Files', S.runtimes.xess ? 'Intel XeSS is there.' : 'Not fetched (only needed for the XeSS upscaler).', S.runtimes.xess ? null : ['Get XeSS', () => tool(['get-xess'])]]);
  out.push([S.runtimes.dlss5 ? 'ok' : 'opt', 'DLSS 5 File', S.runtimes.dlss5 ? 'nvngx_dlssnr.dll is there.' : 'Not here yet (only needed for DLSS 5).', S.runtimes.dlss5 ? null : ['Get DLSS 5', getDlss5, 'dl5']]);
  return out;
}

// What building from source needs, each with a button to get it.
function buildNeeds() {
  const b = build, cpp = b.vc && b.sdk;
  const get = (what, label) => el('button', { class: 'btn', 'data-get': what, onclick: () => getTool(what) }, label);
  const room = b.roomMb == null ? 'The free space could not be read.' : `${gb(b.roomMb * 1048576)} free. A build needs about ${Math.round(b.needMb / 1000)} GB.`;
  return [
    [b.git, 'Git', b.git || 'Gets the source code of each release.', get('git', 'Get Git')],
    [b.rust, 'Rust', b.rust || 'Builds Darner and this launcher.', get('rust', 'Get Rust')],
    [cpp, 'C++ Build Tools', cpp ? 'Visual Studio\'s C++ tools and the Windows SDK are there.' : b.vc ? 'The Windows SDK is missing.' : b.sdk ? 'Visual Studio\'s C++ tools are missing.' : 'Visual Studio\'s C++ tools and the Windows SDK are missing.', get('cpp', 'Get Build Tools')],
    [b.roomOk, 'Free Space', room, null],
    [b.source, 'Darner\'s Source', b.source || (!b.sourceTo ? 'There is no free place for it beside this folder.' : !b.git ? 'Not here yet. Get Git first.' : 'Not here yet.'),
      el('button', { class: 'btn', id: 'get-source', disabled: fetching || !b.git || !b.sourceTo, onclick: getSource }, fetching ? 'Getting It…' : 'Get Source')],
  ];
}
const TOOLS = {
  git: ['Get Git?', 'Git for Windows is installed from its makers', 'about 70 MB'],
  rust: ['Get Rust?', 'Rust is installed with rustup, from the Rust project', 'about 1 GB'],
  cpp: ['Get the C++ Build Tools?', 'Microsoft\'s Visual Studio Build Tools are installed with the C++ tools and the Windows SDK', 'several GB'],
};
async function getTool(what) {
  const [title, about, size] = TOOLS[what];
  const how = build.winget ? 'Windows\' package manager (winget) does it in a console window. It may ask you to accept its terms, and Windows may ask for permission.' : 'Its download page opens in your browser.';
  if (!(await confirmBox(title, `${about} (${size}).\n\n${how}\n\nCome back here when it has finished.`, 'Get It'))) return;
  try {
    const by = await invoke('get_tool', { what });
    toast(by === 'page' ? 'Its page is opening in your browser.' : by === 'installer' ? 'Visual Studio\'s installer is opening. Press Modify there.' : 'Installing in a console window. Come back here when it has finished.');
  } catch (e) { toast(String(e), true); }
}
async function getSource() {
  if (fetching) return;
  if (!(await confirmBox('Get Darner\'s Source?', `${build.sourceThere ? 'This launcher\'s source is fetched from GitHub and put into the Darner source you have' : 'Darner\'s source is fetched from git.gtahub.st, and this launcher\'s from GitHub into it'} (about 100 MB):\n\n${build.sourceTo}`, 'Get It'))) return;
  fetching = true; render();
  try { toast(await invoke('get_source')); } catch (e) { toast(String(e), true); }
  fetching = false;
  await readTools();
  await refresh();
}
// (Asked again when the window is come back to: a tool may have been installed meanwhile.)
async function readTools() {
  const b = await invoke('build_tools').catch(() => null);
  if (!b || JSON.stringify(b) === JSON.stringify(build)) return false;
  build = b;
  return true;
}

function toolsList(col) {
  col.append(el('div', { class: 'group' }, 'Build Tools', el('small', {}, 'Only needed to build Darner from source')));
  const need = el('div', { class: 'card', id: 'build-tools' });
  for (const [ok, name, text, btn] of buildNeeds()) need.append(el('div', { class: 'check' }, el('div', { class: 'st ' + (ok ? 'ok' : 'warn') }, ok ? '✓' : '!'), el('div', { class: 'txt' }, el('b', {}, name), el('span', {}, text)), ok ? null : btn));
  col.append(need);
}

function systemPage(main) {
  const col = el('div', { class: 'col' });
  const side = el('div', { class: 'side' });
  main.append(col, side);
  col.append(el('h1', {}, 'System'));
  if (S.updateRunning || showLog) col.append(updatePanel());
  if (build && !canBuild()) toolsList(col); // (what is missing comes first)
  col.append(el('div', { class: 'group' }, 'Health'));
  const card = el('div', { class: 'card' });
  for (const [st, name, text, btn] of checks()) {
    card.append(el('div', { class: 'check' }, el('div', { class: 'st ' + st }, st === 'ok' ? '✓' : st === 'opt' ? '–' : '!'),
      el('div', { class: 'txt' }, el('b', {}, name), el('span', {}, text)), btn ? (btn[2] ? dl5Button('') : el('button', { class: 'btn', onclick: btn[1] }, btn[0])) : null));
  }
  col.append(card);
  if (canBuild()) toolsList(col);
  col.append(el('div', { class: 'group' }, 'Folders'));
  const f = el('div', { class: 'card' });
  const folder = (name, path, extra) => el('div', { class: 'check' }, el('div', { class: 'txt' }, el('b', {}, name), el('span', { class: 'path' }, path)),
    extra || null, el('button', { class: 'btn', onclick: () => invoke('open', { path }).catch((e) => toast(String(e), true)) }, 'Open'));
  f.append(folder('Darner-play', S.kit));
  f.append(folder('Shader Cache', S.files.cache, el('button', { class: 'btn', onclick: clearCache }, `Clear (${gb(S.cacheBytes)})`)));
  f.append(folder('Logs', S.files.logs, el('button', { class: 'btn', onclick: () => tool(['zip-logs']) }, 'Zip Logs for a Report')));
  f.append(folder('Settings and Saves', S.files.data));
  if (S.repo) f.append(folder('Darner Source', S.repo));
  col.append(f);

  // Updates
  const up = el('div', { class: 'card panel' });
  const v = S.version || {};
  up.append(el('h3', {}, 'Darner ' + (v.tag || '(unknown version)')));
  up.append(el('p', {}, v.commit ? `Built on this PC from ${v.commit.slice(0, 8)}, with the official release's prepared shader list.` : 'No version record (darner-version.json).'));
  if (S.updateStatus && !S.updateRunning) up.append(el('div', { class: 'kv' }, el('span', {}, 'Last Update'), el('b', { class: S.updateStatus.state === 'failed' ? 'bad' : 'ok' }, S.updateStatus.message)));
  if (S.updateStatus && S.updateStatus.state === 'done' && !S.updateRunning) up.append(el('p', { style: 'margin-top:6px' }, 'If the launcher was rebuilt too, close and open it to use the new one.'));
  if (updateErr) up.append(el('p', { class: 'bad', style: 'margin-top:8px' }, updateErr));
  if (update) {
    up.append(el('div', { class: 'kv' }, el('span', {}, 'Newest Official'), el('b', { class: isNewer() ? 'warn' : 'ok' }, update.latest + (isNewer() ? ' (newer)' : S.version.tag === update.latest ? ' (installed)' : ' (older than yours)'))));
    if (isNewer() && !canBuild()) up.append(el('p', { style: 'margin-top:8px' }, 'Download darner.exe and put it beside the launcher. Or build it from source: Build Tools on this page shows what that still needs.'), el('button', { class: 'btn acc', id: 'get-darner', onclick: getDarner }, 'Get darner.exe'));
    else if (isNewer()) up.append(el('button', { class: 'btn acc', disabled: S.updateRunning || S.running, onclick: () => startUpdate(false) }, 'Build and Install ' + update.latest));
  }
  up.append(el('button', { class: 'btn', onclick: checkUpdate }, 'Check for Updates'));
  up.append(el('button', { class: 'btn', id: 'notes', onclick: showNotes }, 'Release Notes'));
  if (canBuild() && update && S.version.tag === update.latest) up.append(el('button', { class: 'btn', disabled: S.updateRunning || S.running, title: 'Builds the installed release again from source, the same way an update does', onclick: () => startUpdate(true) }, 'Build This Version Again'));
  if (!S.updateRunning && !showLog) up.append(el('button', { class: 'btn', onclick: async () => { showLog = true; await pollLog(); render(); } }, 'Last Update\'s Log'));
  if (versionsList.length) {
    up.append(el('div', { class: 'label', style: 'margin-top:14px' }, 'Earlier Versions Kept'));
    for (const x of allVersions ? versionsList : versionsList.slice(0, 4)) up.append(el('div', { class: 'kv' }, el('span', {}, x.name), el('button', { class: 'btn', onclick: () => rollback(x.name) }, 'Roll Back')));
    if (versionsList.length > 4) up.append(el('button', { class: 'btn', onclick: () => { allVersions = !allVersions; render(); } }, allVersions ? 'Show Fewer' : `Show ${versionsList.length - 4} Older`));
  }
  const about = el('div', { class: 'card panel' });
  about.append(el('h3', {}, 'How Updates Work'), el('p', {},
    'The launcher asks git.gtahub.st for Darner\'s newest release, then builds that release\'s source on this PC, with the prepared shader list taken from the release\'s official darner.exe (its SHA-256 checked against the release notes). The darner.exe it replaces is kept for Roll back.'));
  side.append(up, about);
}

// The update's build log, live: the script writes every line of git, cargo and its own steps to logs\update-darner.log.
let showLog = false;
let logTimer = 0;
let lastLog = null;
function updatePanel() {
  const box = el('div', { class: 'card panel', id: 'update-panel' });
  fillUpdatePanel(box, lastLog);
  return box;
}
function says(L) {
  const step = L && L.step, st = L && L.status;
  if (L ? L.running : S.updateRunning) return step ? `Step ${step.n} of ${step.of}: ${step.what}` : 'Starting…';
  return st ? st.message : L && L.text ? 'It ended without saying how. The end of the log may tell.' : 'No update has been built from this launcher yet.';
}
function done(L) {
  const step = L && L.step, st = L && L.status, running = L ? L.running : S.updateRunning;
  if (!running && st && (st.state === 'done' || st.state === 'current')) return 100;
  const pct = step ? Math.round(((step.n - (running ? 1 : 0)) / step.of) * 100) : 0;
  return running ? Math.max(pct, 3) : pct;
}
function fillUpdatePanel(box, L) {
  box.innerHTML = '';
  const running = L ? L.running : S.updateRunning;
  const st = L && L.status;
  box.dataset.running = running;
  box.append(el('h3', {}, running ? 'Updating Darner' : st && st.state === 'failed' ? 'The Update Failed' : st && st.state === 'done' ? 'Update finished' : st && st.state === 'current' ? 'Already Up to Date' : 'Last update',
    running ? el('span', { class: 'tag' }, 'running') : null));
  box.append(el('p', {}, says(L)));
  box.append(el('div', { class: 'progress' }, el('i', { style: `width:${done(L)}%` + (st && st.state === 'failed' && !running ? ';background:var(--danger)' : '') })));
  const pre = el('pre', { class: 'build-log' }, L ? L.text : '');
  box.append(pre);
  if (running || (L && L.text)) box.append(el('button', { class: 'btn', onclick: () => openPath(S.files.logs + '\\update-darner.log') }, 'Open the Whole Log'));
  if (!running) box.append(el('button', { class: 'btn', onclick: () => { showLog = false; render(); } }, 'Hide'));
  requestAnimationFrame(() => { if (pre.dataset.stick !== 'no') pre.scrollTop = pre.scrollHeight; });
  pre.addEventListener('scroll', () => { pre.dataset.stick = pre.scrollTop + pre.clientHeight >= pre.scrollHeight - 30 ? '' : 'no'; });
}
async function pollLog() {
  clearTimeout(logTimer);
  try { lastLog = await invoke('update_log', { lines: 300 }); } catch { return; }
  const box = document.getElementById('update-panel');
  if (box) {
    // The panel stays while the build goes on (only its texts change), so its buttons can be pressed and its log read.
    const pre = box.querySelector('pre');
    if (!pre || box.dataset.running !== String(lastLog.running)) fillUpdatePanel(box, lastLog);
    else {
      box.querySelector('p').textContent = says(lastLog);
      box.querySelector('.progress i').style.width = done(lastLog) + '%';
      if (pre.textContent !== lastLog.text) {
        pre.textContent = lastLog.text;
        if (pre.dataset.stick !== 'no') pre.scrollTop = pre.scrollHeight;
      }
    }
  }
  if (S) bottom();
  if (lastLog.running) { logTimer = setTimeout(pollLog, 1000); }
  else if (S.updateRunning) { showLog = true; await refresh(); readVersions(); }
}

const readVersions = () => invoke('versions').then((v) => { versionsList = v; if (nav === 'system') render(); }, () => {});
let checking = false;
async function checkUpdate() {
  if (checking) return;
  checking = true;
  updateErr = null;
  toast('Asking git.gtahub.st…');
  try {
    const tools = readTools();
    try { update = await invoke('check_update'); } finally { await tools; }
    toast(isNewer() ? `${update.latest} is out. System has the button to ${canBuild() ? 'build' : 'get'} it.` : `You have the newest Darner, ${S.version.tag}.`);
  } catch (e) { updateErr = String(e); toast(updateErr, true); }
  checking = false;
  render();
}
async function startUpdate(force = false) {
  if (!(await confirmBox((force ? 'Build Darner ' + update.latest + ' Again?' : 'Build Darner ' + update.latest + '?'), 'The launcher checks out the release\'s source, downloads the official darner.exe for its shader list, builds Darner (about 10 to 20 minutes) and puts the new darner.exe in place. The build log shows here as it goes. The current darner.exe is kept for Roll back. PLAY waits until it is done.', 'Build'))) return;
  try { await invoke('start_update', { tag: update.latest, force }); } catch (e) { return toast(String(e), true); }
  showLog = true; lastLog = null; nav = 'system';
  await refresh();
  pollLog();
}
async function rollback(name) {
  if (!(await confirmBox('Roll Back to ' + name + '?', 'darner.exe is replaced by this kept version. The current one is kept too.', 'Roll Back'))) return;
  try { toast(await invoke('rollback', { name })); } catch (e) { toast(String(e), true); }
  await refresh();
  readVersions();
}
async function clearCache() {
  if (!(await confirmBox('Clear the Shader Cache?', `${gb(S.cacheBytes)} in Darner-play\\cache is deleted. The next start prepares the shaders again, which takes a while.`, 'Clear'))) return;
  try { toast(await invoke('clear_cache')); } catch (e) { toast(String(e), true); }
  await refresh();
}

// ---- frame ---------------------------------------------------------------------------------------------------------------------------------

const NAV = [['home', 'Home'], ['settings', 'Settings'], ['saves', 'Saves'], ['mods', 'Mods'], ['system', 'System']];
function go(id) { nav = id; query = ''; onlyChanged = false; render(); }

let lastView = '';
function render() {
  const n = $('nav');
  if (n.children.length === 1) for (const [id, label] of NAV) n.append(el('button', { 'data-nav': id, onclick: () => go(id) }, label));
  const warnCount = S ? checks().filter((c) => c[0] === 'warn' || c[0] === 'bad').length + (isNewer() ? 1 : 0) : 0;
  for (const b of n.querySelectorAll('button')) {
    b.classList.toggle('on', b.dataset.nav === nav);
    if (b.dataset.nav !== 'system') continue;
    const d = b.querySelector('.dot');
    if (d) d.remove();
    if (warnCount) b.append(el('span', { class: 'dot' }, String(warnCount)));
  }
  slide(n, n.querySelector('.on'));
  $('window').classList.toggle('home', nav === 'home');
  motion();
  if (!S) return;
  closePop();

  const main = $('main');
  const moved = lastView !== nav;
  if (nav === 'settings') {
    if (moved) main.replaceChildren();
    lastView = nav;
    settingsPage(main);
  } else {
    helpPanel = null;
    views = [];
    const old = main.querySelector('.col');
    const top = old && !moved ? old.scrollTop : 0;
    main.replaceChildren();
    if (nav === 'home') homePage(main);
    else {
      const box = el('div', { class: 'page' });
      main.append(box);
      if (nav === 'saves') savesPage(box);
      else if (nav === 'mods') modsPage(box);
      else systemPage(box);
      box.querySelector('.col').scrollTop = top;
    }
    if (moved) enter(main.firstChild);
    lastView = nav;
  }
  bottom();
}

function chosenPlayer() {
  if (S.profiles.length < 2) return S.profiles[0] ? S.profiles[0].id : '';
  const want = (S.config && S.config.player) || '';
  return S.profiles.some((p) => p.id === want) ? want : '';
}

function bottom() {
  const v = S.version || {};
  $('ver').innerHTML = `<b>${esc(v.tag || 'Darner')}</b><small>${v.built === 'local' ? 'built here' : 'version unknown'}</small>`;
  const line = $('status-line');
  const play = $('play');
  let text = 'Ready to Play', cls = '';
  if (!S.gameFound) { text = 'Game Folder Not Found'; cls = 'bad'; }
  else if (!S.darnerExe) { text = 'darner.exe Is Missing'; cls = 'bad'; }
  else if (S.running) { text = 'Darner Is Running'; cls = 'busy'; }
  else if (S.updateRunning) { const st = lastLog && lastLog.step; text = st ? `Updating: step ${st.n} of ${st.of}, ${st.what}` : 'An Update Is Being Built'; cls = 'busy'; }
  line.className = cls;
  line.querySelector('span').textContent = text;
  play.disabled = S.running || S.updateRunning;
  const parts = [];
  const pr = currentPreset();
  parts.push(pr === 'custom' ? 'Custom' : PRESET_LABEL[pr]);
  parts.push(consoleNow() === 'series-s' ? 'Series S' : 'Series X');
  const up = S.settings.upscaler, mode = S.settings.upscaler_mode;
  if (up && up !== 'default') parts.push(niceValue(up) + (mode && mode !== 'default' ? ' ' + niceValue(mode) : ''));
  const fg = S.settings.frame_generation;
  if (fg && fg !== 'default' && fg !== 'off') parts.push('Frame generation ' + fg);
  const res = S.settings.resolution;
  if (res && res !== 'default') parts.push(res.replace('x', '×'));
  $('summary').textContent = parts.join(', ');
  // Who plays
  const who = $('player');
  const p = S.profiles.find((x) => x.id === chosenPlayer());
  who.classList.toggle('hidden', S.profiles.length < 2);
  who.replaceChildren(el('small', {}, 'Player'), el('b', {}, p ? p.name : 'Ask at the Start'));
}

async function refresh() {
  const at = writes;
  let s;
  try { s = await invoke('state'); } catch (e) { toast('The launcher could not read its folder: ' + e, true); return; }
  if (at !== writes) return; // something was changed meanwhile: its own refresh follows
  S = s;
  seen = JSON.stringify(s);
  render();
}
// Back from a console, a folder or an editor: what is different now shows. With nothing different the page is left alone, and it never changes
// under a pressed mouse button, which would lose the click.
let seen = '';
let pressed = false;
async function lookAgain() {
  if (!S || pop || !$('modal').classList.contains('hidden')) return;
  if ($('heap-now')) readHeap();
  const tools = build && nav === 'system' && await readTools();
  const at = writes;
  const s = await invoke('state').catch(() => null);
  if (!s || at !== writes || (!tools && JSON.stringify(s) === seen)) return;
  if (pressed || pop || !$('modal').classList.contains('hidden')) return void setTimeout(lookAgain, 400);
  S = s;
  seen = JSON.stringify(s);
  render();
}

let starting = false;
// Makes game-dir.txt from Windows' folder picker. A file that is there already is the player's: it is only shown, never written.
let choosing = false;
async function chooseGame() {
  if (choosing) return;
  if (S.gameFile) {
    toast('The game is not in the folder game-dir.txt names. Correct it there, or delete the file and choose the folder here.', true);
    return openPath(S.kit + '\\game-dir.txt');
  }
  if (S.running || S.updateRunning) return toast(blockedReason() || 'An update is being built. Try again when it has finished.', true);
  choosing = true;
  let ok = false;
  try {
    const picked = await invoke('pick_game_folder');
    if (picked) { const dir = await invoke('set_game_folder', { path: picked }); ok = true; toast(`Game found in ${dir}. Press PLAY when you are ready.`); }
  } catch (e) { toast(String(e), true, ['Choose Again', chooseGame]); }
  choosing = false;
  if (ok) { await refresh(); render(); }
}

const releasePage = () => invoke('open_release_page').catch((e) => toast(String(e), true));
async function getDarner() {
  if (await modal('Get darner.exe', `Darner's release page opens in your browser. Download darner.exe there and put it in this folder:\n\n${S.kit}`, [['Cancel', false], ['Open Release Page', true, true]])) releasePage();
}

async function play() {
  if (starting) return;
  if (!S.gameFound) return chooseGame();
  if (!S.darnerExe) return getDarner();
  starting = true;
  setTimeout(() => { starting = false; }, 5000);
  await chain; // the last change is in its file before the game reads it
  try {
    await invoke('play', { profile: S.profiles.length > 1 ? chosenPlayer() || null : null });
    toast('Darner is starting in its console window.');
    setTimeout(refresh, 4000);
  } catch (e) { toast(String(e), true); }
}

function playerMenu() {
  const now = chosenPlayer();
  const pick = async (id) => { await keep('player', id); render(); };
  popup($('player'), [{ label: 'Ask at the Start', on: !now, go: () => pick('') }, ...S.profiles.map((p) => ({ label: p.name, on: p.id === now, go: () => pick(p.id) }))], 180);
}
function moreMenu() {
  popup($('more'), [
    { label: 'Back Up Saves Now', go: backupNow },
    { label: 'Check for Updates', go: () => { go('system'); checkUpdate(); } },
    { label: 'Open the Darner-play Folder', go: () => openPath(S.kit) },
    { label: 'Open the Settings Folder', go: () => openPath(S.files.data) },
    { label: 'Open the Logs', go: () => openPath(S.files.logs) },
    { label: 'Zip Logs for a Bug Report', go: () => tool(['zip-logs']) },
  ], 240);
}

// The whole page grows with the window, so a big window is not a small page in a corner.
let zoom = 1;
function fit() {
  zoom = Math.round(Math.max(.86, Math.min(1.5, innerWidth / 1096, innerHeight / 693)) * 100) / 100;
  document.documentElement.style.setProperty('--zoom', zoom);
  closePop();
  requestAnimationFrame(() => { slide($('nav'), $('nav').querySelector('.on')); drawSlabs(); });
}
function drawSlabs() {
  for (const v of views) if (v.sync) v.sync(v.it);
  if (S) drawPresets();
}

function keys(e) {
  if (!$('modal').classList.contains('hidden')) { if (e.key === 'Escape') closeModal(); return; }
  if (pop) {
    const b = [...pop.box.children], at = b.indexOf(document.activeElement);
    const to = { ArrowDown: Math.min(b.length - 1, at + 1), ArrowUp: Math.max(0, at - 1), Home: 0, End: b.length - 1 }[e.key];
    if (to != null) { e.preventDefault(); b[to].focus(); }
    if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); closePop(true); }
    return;
  }
  const box = $('search');
  if ((e.ctrlKey && e.key.toLowerCase() === 'f') || (e.key === '/' && e.target !== box)) {
    e.preventDefault();
    if (nav !== 'settings') go('settings');
    $('search').focus();
    $('search').select();
    return;
  }
  if (nav !== 'settings' || e.ctrlKey || e.altKey || e.metaKey) return;
  if (e.target === box) {
    if (e.key === 'Escape') { box.value = ''; query = ''; box.blur(); render(); }
    if (e.key === 'ArrowDown') { e.preventDefault(); if (views[0]) views[0].node.focus(); }
    return;
  }
  const at = views.findIndex((v) => v.node === document.activeElement || v.node.contains(document.activeElement));
  const v = views[at];
  const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  if (k === 'ArrowDown' || k === 'ArrowUp') {
    const to = views[at < 0 ? 0 : at + (k === 'ArrowDown' ? 1 : -1)];
    if (to) { e.preventDefault(); to.node.focus({ preventScroll: true }); to.node.scrollIntoView({ block: 'nearest' }); }
  } else if (v && v.step && (k === 'ArrowLeft' || k === 'ArrowRight')) { e.preventDefault(); v.step(k === 'ArrowLeft' ? -1 : 1); }
  else if (v && v.enter && document.activeElement === v.node && (k === 'Enter' || k === ' ')) { e.preventDefault(); v.enter(); }
  else if (v && k === 'r') resetOne(v.it.id);
  else if (k === 'q' || k === 'e') { const i = SUBS.findIndex((x) => x[0] === sub) + (k === 'q' ? -1 : 1); if (SUBS[i]) goSub(SUBS[i][0]); }
}

async function start() {
  let before = null;
  try { before = localStorage.getItem('look'); } catch { /* */ }
  setLook(before);
  fit();
  addEventListener('resize', fit);
  $('win-min').onclick = () => win.minimize();
  $('win-max').onclick = () => win.toggleMaximize();
  $('win-close').onclick = () => win.close();
  $('play').onclick = play;
  $('more').onclick = moreMenu;
  $('player').onclick = playerMenu;
  $('launcher-update').onclick = renew;
  document.addEventListener('keydown', (e) => { if (!e.ctrlKey && !e.altKey && e.key !== 'Shift') document.body.classList.add('kb'); keys(e); });
  document.addEventListener('pointerdown', (e) => { document.body.classList.remove('kb'); if (pop && !pop.box.contains(e.target) && !pop.anchor.contains(e.target)) closePop(); });
  document.addEventListener('scroll', (e) => { if (pop && e.target !== pop.box) closePop(); }, true);
  document.addEventListener('visibilitychange', motion);
  addEventListener('focus', lookAgain);
  addEventListener('pointerdown', () => { pressed = true; }, true);
  for (const e of ['pointerup', 'pointercancel', 'blur']) addEventListener(e, () => { pressed = false; }, true);
  // This is a program's window, not a web page: no reload, print, page zoom or page menu.
  addEventListener('contextmenu', (e) => { if (!e.target.closest('input, pre')) e.preventDefault(); });
  addEventListener('keydown', (e) => { if (/^F([357]|1[12])$/.test(e.key) || (e.ctrlKey && /^[-+=0rpsugj]$/i.test(e.key))) e.preventDefault(); }, true);
  addEventListener('wheel', (e) => { if (e.ctrlKey) e.preventDefault(); }, { passive: false });
  const layers = [['.l1', 6], ['.l2', 10], ['.l3', 16], ['.l4', 30]];
  $('window').addEventListener('mousemove', (e) => {
    if (document.body.classList.contains('still')) return;
    const x = e.clientX / innerWidth - .5;
    for (const [l, by] of layers) $('scene').querySelector(l).style.transform = `translateX(${(-x * by).toFixed(1)}px)`;
  });
  CAT = await (await fetch('catalog.json')).json();
  buildIndex();
  await showVersion();
  await refresh();
  if (!S) return;
  setLook(S.config && S.config.theme);
  motion();
  document.fonts.ready.then(() => { slide($('nav'), $('nav').querySelector('.on')); drawSlabs(); });
  readVersions();
  if (!S.config || S.config.launcher_updates !== false) checkLauncher(false);
  if (S.updateRunning) { showLog = true; pollLog(); }
  // The game's state, now and then.
  setInterval(async () => {
    try {
      const r = await invoke('running');
      if (r !== S.running) await refresh();
    } catch { /* */ }
  }, 3000);
}
start();
