// The backdrops: original art, drawn from code. Each theme has a scene of its own, in the layers .l1 (far) to .l4 (near) that follow the mouse.
function rng(seed) { let s = seed; return () => ((s = (s * 16807) % 2147483647) / 2147483647); }
function palm(x, y, h, lean, size, seed) {
  const r = rng(seed), tx = x + lean, ty = y - h, w = size * 0.075;
  const cx = x + lean * 0.15, cy = y - h * 0.55;
  let d = `M${x - w} ${y}Q${cx - w * .6} ${cy} ${tx - w * .35} ${ty}L${tx + w * .35} ${ty}Q${cx + w * .8} ${cy} ${x + w} ${y}Z`;
  const n = 11;
  for (let i = 0; i < n; i++) {
    const a = Math.PI * (1.12 - (i / (n - 1)) * 1.24) + (r() - .5) * .12;     // fan from the left round to the right
    const len = size * (.82 + r() * .3), droop = size * (.42 + r() * .28) * (0.55 + Math.abs(Math.cos(a)) * .75);
    const ex = tx + Math.cos(a) * len, ey = ty - Math.sin(a) * len * .62 + droop;
    const mx = tx + Math.cos(a) * len * .55, my = ty - Math.sin(a) * len * .85 - size * .1;
    const at = (t) => [(1 - t) ** 2 * tx + 2 * (1 - t) * t * mx + t * t * ex, (1 - t) ** 2 * ty + 2 * (1 - t) * t * my + t * t * ey];
    const steps = 22;
    for (let k = 1; k <= steps; k++) {
      const t = k / steps, [px, py] = at(t), [qx, qy] = at(Math.max(0, t - .045));
      const leaf = size * .3 * Math.sin(Math.PI * Math.min(1, t * .86 + .12)) + 2, dir = Math.sign(Math.cos(a)) || 1;
      const lx = px + dir * leaf * (.35 + t * .3), ly = py + leaf * (.75 + r() * .3);
      d += `M${qx.toFixed(1)} ${qy.toFixed(1)}L${px.toFixed(1)} ${py.toFixed(1)}L${lx.toFixed(1)} ${ly.toFixed(1)}Z`;
      const ux = px + dir * leaf * .75, uy = py - leaf * .18 + t * leaf * .5;
      d += `M${qx.toFixed(1)} ${qy.toFixed(1)}L${px.toFixed(1)} ${py.toFixed(1)}L${ux.toFixed(1)} ${uy.toFixed(1)}Z`;
    }
  }
  return d;
}
function skyline(seed, y, min, max, wmin, wmax, lit) {
  const r = rng(seed); let x = -20, d = '', win = '';
  while (x < 1130) {
    const w = wmin + r() * (wmax - wmin), mid = 1 - Math.abs(x - 720) / 900, h = min + r() * (max - min) * (.45 + mid * .75), top = y - h, k = r();
    d += `M${x} ${y}V${top}H${x + w}V${y}Z`;
    if (k > .72) d += `M${x + w * .2} ${top}V${top - 9}H${x + w * .8}V${top}ZM${x + w * .36} ${top - 9}V${top - 17}H${x + w * .64}V${top - 9}ZM${x + w * .49} ${top - 17}V${top - 40}H${x + w * .52}V${top - 17}Z`;
    else if (k > .5) d += `M${x} ${top}Q${x + w / 2} ${top - w * .45} ${x + w} ${top}Z`;
    else if (k > .35) d += `M${x} ${top}L${x + w} ${top - w * .4}V${top}Z`;
    if (lit) for (let wy = top + 8; wy < y - 6; wy += 8) for (let wx = x + 5; wx < x + w - 5; wx += 7) if (r() > .72) win += `M${wx.toFixed(1)} ${wy.toFixed(1)}h3v3h-3z`;
    x += w + (r() > .7 ? 5 + r() * 12 : 0);
  }
  return [d, win];
}
// Sunset Strip: the sun going down behind the city, across the bay.
function sunsetBay() {
  const hz = 452, r = rng(77);
  const [far] = skyline(11, hz, 30, 150, 26, 60, false), [near, win] = skyline(29, hz, 18, 104, 30, 66, true);
  let slits = ''; for (let i = 0; i < 8; i++) slits += `<rect x="500" y="${300 + i * 21}" width="560" height="${2 + i * 1.7}" fill="#000"/>`;
  let glint = ''; for (let i = 0; i < 46; i++) { const y = hz + 5 + (i / 46) ** 1.35 * 160, w = 30 + r() * 110 + i * 2, x = 770 + (r() - .5) * (130 + i * 5) - w / 2; glint += `<rect x="${x.toFixed(0)}" y="${y.toFixed(1)}" width="${w.toFixed(0)}" height="${(1 + i * .05).toFixed(1)}" rx="1" opacity="${(.85 - i * .014).toFixed(2)}"/>`; }
  return `<defs>
    <linearGradient id="g-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1a0b3d"/><stop offset=".45" stop-color="#6a1b9a"/><stop offset=".78" stop-color="#ff3d8b"/><stop offset="1" stop-color="#ffa25e"/></linearGradient>
    <linearGradient id="g-sun" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffe07a"/><stop offset="1" stop-color="#ff3d8b"/></linearGradient>
    <linearGradient id="g-sea" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8a2288"/><stop offset="1" stop-color="#160828"/></linearGradient>
    <radialGradient id="g-glow"><stop offset="0" stop-color="#ff6aa8" stop-opacity=".75"/><stop offset="1" stop-color="#ff6aa8" stop-opacity="0"/></radialGradient>
    <mask id="m-sun"><rect width="1096" height="620" fill="#fff"/>${slits}</mask></defs>
    <rect width="1096" height="${hz + 1}" fill="url(#g-sky)"/>
    <g class="l1"><ellipse cx="770" cy="330" rx="430" ry="330" fill="url(#g-glow)"/><circle cx="770" cy="312" r="158" fill="url(#g-sun)" mask="url(#m-sun)"/></g>
    <g class="l2"><path d="${far}" fill="#7a2596"/></g><g class="l3"><path d="${near}" fill="#2d0f52"/><path d="${win}" fill="#ffc27a"/></g>
    <rect y="${hz}" width="1096" height="170" fill="url(#g-sea)"/><g fill="#ffb27a">${glint}</g>
    <g class="l4" fill="#0d0518"><path class="sway" d="${palm(1010, 660, 430, -46, 150, 5)}"/><path class="sway s2" d="${palm(1080, 660, 300, 20, 128, 9)}"/></g>`;
}

// Midnight Neon: a street of small hotels after the rain, their neon in the wet road.
function neonStreet() {
  const r = rng(41), road = 498, CY = '#35e4ff', PK = '#ff3fae', VI = '#9a6bff', AM = '#ffc35c';
  const tube = (d, c, w = 2) => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w * 5}" opacity=".13"/><path d="${d}" fill="none" stroke="${c}" stroke-width="${w * 2.4}" opacity=".3"/><path d="${d}" fill="none" stroke="${c}" stroke-width="${w}"/><path d="${d}" fill="none" stroke="#fff" stroke-width="${w * .35}" opacity=".75"/>`;
  let stars = ''; for (let i = 0; i < 110; i++) stars += `<circle cx="${(r() * 1096).toFixed(0)}" cy="${(r() * 260).toFixed(0)}" r="${(.4 + r() * .9).toFixed(1)}" opacity="${(.2 + r() * .7).toFixed(2)}"/>`;
  const [far, farWin] = skyline(23, road, 60, 215, 34, 70, true);
  let houses = '', wet = '';
  const glowOnRoad = (x, w, c, o) => { for (let i = 0; i < 9; i++) { const y = road + 9 + i * 12 + r() * 4, s = w * (.35 + r() * .75); wet += `<rect x="${(x - s / 2 + (r() - .5) * 14).toFixed(1)}" y="${y.toFixed(1)}" width="${s.toFixed(1)}" height="${(2 + r() * 4).toFixed(1)}" rx="1.5" fill="${c}" opacity="${(o * (1 - i / 10)).toFixed(2)}"/>`; } };
  // x, width, height, main tube, second tube, kind
  for (const [x, w, h, a, b, kind] of [[-30, 150, 150, VI, CY, 0], [128, 132, 190, PK, VI, 1], [268, 160, 140, CY, PK, 2], [436, 124, 205, VI, PK, 1], [568, 138, 164, PK, CY, 0], [714, 150, 246, CY, PK, 1], [872, 118, 172, AM, PK, 2], [998, 150, 214, PK, CY, 1]]) {
    const t = road - h, m = x + w / 2;
    houses += `<path d="M${x} ${road}V${t + 16}Q${x} ${t} ${x + 16} ${t}H${x + w - 16}Q${x + w} ${t} ${x + w} ${t + 16}V${road}Z" fill="#0a1630"/>`;
    for (let y = t + 30; y < road - 46; y += 27) for (let wx = x + 13; wx < x + w - 20; wx += 24) if (kind !== 1 || Math.abs(wx + 7 - m) > 19) houses += `<rect x="${wx}" y="${y}" width="15" height="14" rx="1.5" fill="${r() > .55 ? (r() > .4 ? '#ffd59a' : '#8fdcff') : '#15294d'}" opacity="${(.55 + r() * .4).toFixed(2)}"/>`;
    for (let y = t + 24; y < road - 46; y += 27) houses += `<rect x="${x - 3}" y="${y}" width="${w + 6}" height="2.5" fill="#1a3260"/>`;
    houses += `<rect x="${x}" y="${road - 36}" width="${w}" height="36" fill="#0d1f42"/><rect x="${x + 10}" y="${road - 29}" width="${w - 20}" height="29" fill="${a}" opacity=".2"/>`;
    houses += tube(`M${x + 2} ${road - 38}H${x + w - 2}`, b);
    if (kind === 1) {
      houses += `<path d="M${m - 14} ${road - 38}V${t - 34}Q${m} ${t - 52} ${m + 14} ${t - 34}V${road - 38}Z" fill="#102650"/>`;
      houses += tube(`M${m - 14} ${road - 44}V${t - 34}Q${m} ${t - 52} ${m + 14} ${t - 34}V${road - 44}`, a, 2.2) + tube(`M${x + 6} ${t + 8}H${m - 22}M${m + 22} ${t + 8}H${x + w - 6}`, b, 1.6);
      [...'HOTEL'].forEach((c, i) => { houses += `<text x="${m}" y="${t - 8 + i * 23}" text-anchor="middle" font-family="Bahnschrift, sans-serif" font-weight="700" font-size="20" fill="#fff" stroke="${b}" stroke-width=".8">${c}</text>`; });
    } else if (kind === 2) houses += tube(`M${x + 8} ${t + 6}H${x + w - 8}M${x + 20} ${t - 4}H${x + w - 20}M${x + 34} ${t - 14}H${x + w - 34}`, a, 2);
    else houses += tube(`M${x + 6} ${road - 44}V${t + 18}Q${x + 6} ${t + 6} ${x + 18} ${t + 6}H${x + w - 18}Q${x + w - 6} ${t + 6} ${x + w - 6} ${t + 18}V${road - 44}`, a, 2.1);
    glowOnRoad(m, w * .8, a, .5); glowOnRoad(m, w * .45, b, .42);
  }
  const palms = [[676, 238, 12, 72, 5], [934, 262, -8, 74, 9], [1046, 330, 10, 104, 13]].map(([x, h, lean, size, seed], i) => `<path class="sway${i % 2 ? ' s2' : ''}" d="${palm(x, road + 16, h, lean, size, seed)}" fill="#020812" stroke="${i % 2 ? PK : CY}" stroke-opacity=".5" stroke-width=".7"/>`).join('');
  // a low coupe at the kerb, its tail lights on
  const car = `<g transform="translate(742 ${road + 4})"><ellipse cx="98" cy="45" rx="112" ry="7" fill="#000" opacity=".6"/><path d="M4 38Q0 24 12 20L52 16Q74 0 100 -1H122Q142 1 156 15L188 20Q197 23 196 38Z" fill="#081022"/><path d="M62 15Q79 4 99 4H104V15ZM109 4H121Q136 5 147 15H109Z" fill="#2a78a8" opacity=".75"/><circle cx="44" cy="38" r="12.5" fill="#01040a"/><circle cx="44" cy="38" r="6" fill="#5b7ba3"/><circle cx="156" cy="38" r="12.5" fill="#01040a"/><circle cx="156" cy="38" r="6" fill="#5b7ba3"/>${tube('M14 29H186', PK, 1.3)}<rect x="3" y="24" width="9" height="5" rx="2" fill="#ff3b52"/><ellipse cx="0" cy="27" rx="26" ry="12" fill="#ff3b52" opacity=".22"/></g>`;
  return `<defs><linearGradient id="g-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#020714"/><stop offset=".6" stop-color="#071a3d"/><stop offset="1" stop-color="#0d4a7c"/></linearGradient>
    <linearGradient id="g-road" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0a1a33"/><stop offset="1" stop-color="#02070f"/></linearGradient>
    <radialGradient id="g-glow"><stop offset="0" stop-color="#bfefff" stop-opacity=".4"/><stop offset="1" stop-color="#bfefff" stop-opacity="0"/></radialGradient></defs>
    <rect width="1096" height="${road + 1}" fill="url(#g-sky)"/><g fill="#fff">${stars}</g>
    <g class="l1"><circle cx="628" cy="138" r="104" fill="url(#g-glow)"/><path d="M644 98A42 42 0 1 0 668 160A36 36 0 1 1 644 98Z" fill="#e8fbff"/></g>
    <g class="l2"><path d="${far}" fill="#0a2448"/><path d="${farWin}" fill="#4fb7e6" opacity=".45"/></g>
    <g class="l3">${houses}</g>
    <rect y="${road}" width="1096" height="124" fill="url(#g-road)"/><rect y="${road}" width="1096" height="5" fill="#1d3c68"/>${wet}
    <g class="l4">${car}${palms}</g>`;
}
// Poster: a day at the beach, printed in a few flat colours.
function beachPoster() {
  const sx = 800, hz = 398, r = rng(19);
  let rays = ''; for (let i = 0; i < 18; i++) { const a = Math.PI + (i * Math.PI) / 18, b = a + Math.PI / 36; rays += `M${sx} ${hz}L${(sx + Math.cos(a) * 1400).toFixed(0)} ${(hz + Math.sin(a) * 1400).toFixed(0)}L${(sx + Math.cos(b) * 1400).toFixed(0)} ${(hz + Math.sin(b) * 1400).toFixed(0)}Z`; }
  const wave = (y, step, tall, off) => { let d = `M${-step + off} ${y}`; for (let x = -step + off; x < 1160; x += step) d += `q${step / 2} ${-tall} ${step} 0`; return d + 'V640H-60Z'; };
  const cloud = (x, y, k) => `<path transform="translate(${x} ${y}) scale(${k})" d="M0 0H150Q164 0 164 -12T146 -25Q142 -46 118 -46Q104 -64 80 -56Q62 -62 50 -42Q24 -46 20 -24Q0 -24 0 0Z"/>`;
  const gull = (x, y, k) => `M${x} ${y}q${7 * k} ${-8 * k} ${13 * k} 0q${6 * k} ${-8 * k} ${13 * k} 0`;
  // the lifeguard's tower
  const tower = `<g transform="translate(884 330)"><path d="M14 210L28 96M126 210L112 96M46 210L52 96M94 210L88 96M22 150L118 182M118 150L22 182" stroke="#06363f" stroke-width="6" fill="none"/><path d="M-62 214L10 104" stroke="#06363f" stroke-width="8"/><path d="M-50 196L-40 204M-38 178L-28 186M-26 160L-16 168M-14 142L-4 150" stroke="#06363f" stroke-width="4"/><rect x="-4" y="92" width="148" height="9" fill="#06363f"/>
    <rect x="16" y="30" width="108" height="62" fill="#ffe3b8"/><path d="M34 30h18v62h-18zM70 30h18v62h-18zM106 30h18v62h-18z" fill="#ff6f52"/><rect x="42" y="44" width="56" height="28" fill="#06363f"/><rect x="42" y="44" width="56" height="8" fill="#2bbdb5"/><path d="M2 32L24 2H116L138 32Z" fill="#e2492f"/><path d="M2 32H138V38H2Z" fill="#ffe3b8"/>
    <path d="M0 92V68H16M124 68H140V92" stroke="#06363f" stroke-width="4" fill="none"/><path d="M118 2V-44" stroke="#06363f" stroke-width="4"/><path d="M118 -44L160 -34L118 -22Z" fill="#ffc46b"/></g>`;
  const boat = `<g transform="translate(676 ${hz})"><path d="M-30 -4H34L24 9H-20Z" fill="#06363f"/><path d="M2 -8V-78L36 -8Z" fill="#fff4de"/><path d="M-3 -8V-62L-28 -8Z" fill="#ff6f52"/></g>`;
  const flamingo = (x, y, k) => `<g transform="translate(${x} ${y}) scale(${k})"><path d="M-3 0V-46M9 0L7 -26L12 -46" stroke="#b9362a" stroke-width="3" fill="none"/><path d="M-34 -52Q-22 -78 8 -74Q30 -70 28 -54Q22 -40 0 -40Q-16 -40 -34 -52Z" fill="#ff6f52"/><path d="M22 -58Q46 -74 32 -94Q20 -112 34 -122" stroke="#ff6f52" stroke-width="8" fill="none" stroke-linecap="round"/><circle cx="37" cy="-122" r="8" fill="#ff6f52"/><path d="M42 -127Q56 -122 52 -108Q46 -112 41 -116Z" fill="#06363f"/><path d="M-26 -54Q-8 -68 12 -60Q0 -48 -26 -54Z" fill="#ff9277"/></g>`;
  let dots = ''; for (let i = 0; i < 70; i++) dots += `<circle cx="${(r() * 1096).toFixed(0)}" cy="${(556 + r() * 62).toFixed(0)}" r="${(.8 + r() * 1.3).toFixed(1)}"/>`;
  return `<rect width="1096" height="620" fill="#2bbdb5"/>
    <path d="${rays}" fill="#45cbc0"/>
    <g class="l1"><circle cx="${sx}" cy="${hz}" r="196" fill="#ffc46b"/><circle cx="${sx}" cy="${hz}" r="158" fill="#ffe3b8"/></g>
    <g class="l2" fill="#fff4de">${cloud(610, 176, .95)}${cloud(930, 128, 1.05)}${cloud(300, 120, .8)}</g><path d="${gull(716, 238, 1)}${gull(756, 216, .8)}${gull(690, 210, .65)}" fill="none" stroke="#06363f" stroke-width="3"/>
    <rect y="${hz}" width="1096" height="230" fill="#0a7f92"/><path d="M${sx - 150} ${hz + 10}h300v5h-300zM${sx - 112} ${hz + 24}h224v5h-224zM${sx - 78} ${hz + 38}h156v5h-156z" fill="#ffe3b8"/>
    <g class="l3">${boat}<path d="${wave(hz + 62, 54, 15, 0)}" fill="#0b93a0"/><path d="${wave(hz + 92, 70, 17, -20)}" fill="#22b3b0"/><path d="${wave(hz + 124, 88, 18, 10)}" fill="#fff4de"/></g>
    <path d="${wave(hz + 136, 128, 15, -30)}" fill="#ffb48a"/><g fill="#ec8f68">${dots}</g>
    <g class="l4">${tower}${flamingo(726, 582, .92)}${flamingo(790, 596, .74)}<path class="sway" d="${palm(1064, 650, 470, -40, 142, 5)}" fill="#06363f"/></g>`;
}
const SCENES = { sunset: sunsetBay, midnight: neonStreet, poster: beachPoster };
function drawScene(svg, look) {
  svg.setAttribute('viewBox', '0 0 1096 620'); svg.setAttribute('preserveAspectRatio', 'xMidYMax slice');
  svg.innerHTML = (SCENES[look] || sunsetBay)();
}
