// The backdrop: original art, drawn from code (sun, skyline, water, palms). Colours come from CSS variables, so each mood recolours it.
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
function drawScene(svg) {
  const hz = 452, r = rng(77);
  const [far] = skyline(11, hz, 30, 150, 26, 60, false), [near, win] = skyline(29, hz, 18, 104, 30, 66, true);
  let stars = ''; for (let i = 0; i < 90; i++) stars += `<circle cx="${(r() * 1096).toFixed(0)}" cy="${(r() * 250).toFixed(0)}" r="${(.4 + r() * .9).toFixed(1)}" opacity="${(.25 + r() * .7).toFixed(2)}"/>`;
  let slits = ''; for (let i = 0; i < 8; i++) slits += `<rect x="500" y="${300 + i * 21}" width="560" height="${2 + i * 1.7}" fill="#000"/>`;
  let glint = ''; for (let i = 0; i < 46; i++) { const y = hz + 5 + (i / 46) ** 1.35 * 160, w = 30 + r() * 110 + i * 2, x = 770 + (r() - .5) * (130 + i * 5) - w / 2; glint += `<rect x="${x.toFixed(0)}" y="${y.toFixed(1)}" width="${w.toFixed(0)}" height="${(1 + i * .05).toFixed(1)}" rx="1" opacity="${(.85 - i * .014).toFixed(2)}"/>`; }
  svg.setAttribute('viewBox', '0 0 1096 620'); svg.setAttribute('preserveAspectRatio', 'xMidYMax slice');
  svg.innerHTML = `<defs>
    <linearGradient id="g-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color:var(--sky1)"/><stop offset=".45" style="stop-color:var(--sky2)"/><stop offset=".78" style="stop-color:var(--sky3)"/><stop offset="1" style="stop-color:var(--sky4)"/></linearGradient>
    <linearGradient id="g-sun" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color:var(--sun1)"/><stop offset="1" style="stop-color:var(--sun2)"/></linearGradient>
    <linearGradient id="g-sea" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color:var(--sea1)"/><stop offset="1" style="stop-color:var(--sea2)"/></linearGradient>
    <radialGradient id="g-glow"><stop offset="0" style="stop-color:var(--glow)" stop-opacity=".75"/><stop offset="1" style="stop-color:var(--glow)" stop-opacity="0"/></radialGradient>
    <mask id="m-sun"><rect width="1096" height="620" fill="#fff"/>${slits}</mask></defs>
    <rect width="1096" height="${hz + 1}" fill="url(#g-sky)"/><g class="stars" fill="#fff">${stars}</g>
    <g class="l1"><ellipse cx="770" cy="330" rx="430" ry="330" fill="url(#g-glow)"/><circle cx="770" cy="312" r="158" fill="url(#g-sun)" mask="url(#m-sun)"/></g>
    <g class="l2"><path d="${far}" style="fill:var(--city1)"/></g><g class="l3"><path d="${near}" style="fill:var(--city2)"/><path d="${win}" style="fill:var(--win)"/></g>
    <rect y="${hz}" width="1096" height="170" fill="url(#g-sea)"/><g style="fill:var(--glint)">${glint}</g>
    <g class="l4" style="fill:var(--palm)"><path class="sway" d="${palm(1010, 660, 430, -46, 150, 5)}"/><path class="sway s2" d="${palm(1080, 660, 300, 20, 128, 9)}"/></g>`;
}
