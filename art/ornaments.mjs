// Gothic ornaments for the study app, hand-drawn with Eclipse UI Studio's pen toolkit (art.mjs): control points placed
// by eye, turned into bezier pen paths, written out as SVG for the web app.
// usage: node art/ornaments.mjs <path to anime-eclipse>/ui/eclipse-ui-studio/examples/build/art.mjs src/assets/art/
import fs from 'node:fs';
const [artPath, outDir] = process.argv.slice(2);
const A = await import(artPath);
const circ = (cx, cy, r, n, a0 = 0) => Array.from({ length: n }, (_, i) => { const a = a0 + (i / n) * Math.PI * 2; return [cx + Math.cos(a) * r, cy + Math.sin(a) * r]; });
const svg = (w, h, body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">${body}</svg>`;
const path = (subs, fill, extra = '') => `<path d="${A.toSvg(subs)}" fill="${fill}" ${extra}/>`;

// crescent: outer circle arc walked one way, inner (offset) circle arc walked back
function crescent(cx, cy, R, off, r2) {
  const pts = [];
  // intersection angles of circle (cx,cy,R) and (cx+off,cy-off*0.35,r2)
  const ox = cx + off, oy = cy - off * 0.35, d = Math.hypot(ox - cx, oy - cy);
  const a = (R * R - r2 * r2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, R * R - a * a));
  const bx = cx + (a * (ox - cx)) / d, by = cy + (a * (oy - cy)) / d;
  const p1 = [bx + (h * (oy - cy)) / d, by - (h * (ox - cx)) / d], p2 = [bx - (h * (oy - cy)) / d, by + (h * (ox - cx)) / d];
  const ang = (p, c) => Math.atan2(p[1] - c[1], p[0] - c[0]);
  let s = ang(p1, [cx, cy]), e = ang(p2, [cx, cy]); while (e < s) e += Math.PI * 2;
  // outer arc goes the long way round (the lit side)
  const outerFrom = e, outerTo = s + Math.PI * 2;
  for (let i = 0; i <= 14; i++) { const t = outerFrom + ((outerTo - outerFrom) * i) / 14; pts.push([cx + Math.cos(t) * R, cy + Math.sin(t) * R, i === 0 || i === 14]); }
  let s2 = ang(p1, [ox, oy]), e2 = ang(p2, [ox, oy]); while (s2 < e2) s2 += Math.PI * 2;
  for (let i = 1; i < 10; i++) { const t = s2 - ((s2 - e2) * i) / 10; pts.push([ox + Math.cos(t) * r2, oy + Math.sin(t) * r2]); }
  return A.smooth(pts.reverse(), { closed: true });
}
const star = (cx, cy, R, r) => A.smooth(Array.from({ length: 8 }, (_, i) => { const a = -Math.PI / 2 + (i * Math.PI) / 4, q = i % 2 ? r : R; return [cx + Math.cos(a) * q, cy + Math.sin(a) * q, true]; }));

// 1. moon emblem (logo)
{
  const moon = crescent(60, 60, 44, 22, 38);
  const body = `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#e9dcff"/><stop offset="1" stop-color="#9b6fd6"/></linearGradient></defs>`
    + path([moon], 'url(#g)') + path([star(86, 34, 9, 2.6)], '#f0b6c8') + path([star(94, 62, 5, 1.5)], '#cdb3f2');
  fs.writeFileSync(outDir + 'moon.svg', svg(120, 120, body));
}

// scroll curl at the right end of a rule (mirror it for the left end): it carries on from the rule, rolls under,
// up and back over itself in a tightening spiral, ending in a dot
function curl(x, y, s) {
  const cx = x + 9 * s, cy = y - 9 * s, a0 = Math.atan2(y - cy, x - cx), pts = [];
  for (let i = 0; i <= 22; i++) {
    const t = i / 22, a = a0 - t * Math.PI * 1.7, r = (12.7 - t * 8.5) * s;
    pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r, (2.2 - t * 1.6) * s]);
  }
  pts[0] = [x, y, 2 * s];
  const e = pts.at(-1);
  return [A.limb(pts), A.smooth(circ(e[0], e[1], 2.1 * s, 10))];
}
// 2. divider: long tapered rule, centre diamond and moon, mirrored curls
{
  const W = 520, cy = 22, cx = W / 2;
  const rule = A.limb([[44, cy, 2], [140, cy, 1.5], [cx - 30, cy, 2], [cx - 16, cy, 0.4]], {});
  const ruleR = A.mirror(rule, cx);
  const diamond = A.smooth([[cx, cy - 12, true], [cx + 9, cy, true], [cx, cy + 12, true], [cx - 9, cy, true]]);
  const hole = A.reverse(A.smooth([[cx, cy - 6, true], [cx + 4.5, cy, true], [cx, cy + 6, true], [cx - 4.5, cy, true]]).pts);
  const right = curl(W - 44, cy, 1), left = right.map((p) => A.mirror(p, cx));
  const thornsL = [A.limb([[cx - 34, cy, 1.6], [cx - 40, cy - 7, 0]]), A.limb([[cx - 34, cy, 1.6], [cx - 40, cy + 7, 0]])];
  const thornsR = thornsL.map((t) => A.mirror(t, cx));
  const body = path([rule, ruleR, ...left, ...right, ...thornsL, ...thornsR], '#8f6fb8') + path([diamond, { closed: true, pts: hole }], '#d9c2ff');
  fs.writeFileSync(outDir + 'divider.svg', svg(W, 44, body));
}

// 3. corner filigree for panels (top-left; CSS mirrors it for the other corners)
{
  const S = 64;
  const armH = A.limb([[4, 4, 2.4], [22, 4, 1.8], [44, 5, 0.9], [58, 7, 0]]);
  const armV = A.limb([[4, 4, 2.4], [4, 22, 1.8], [5, 44, 0.9], [7, 58, 0]]);
  const inner = A.limb([[10, 10, 1.4], [30, 10, 0.8], [40, 12, 0]]);
  const innerV = A.limb([[10, 10, 1.4], [10, 30, 0.8], [12, 40, 0]]);
  const leaf = A.smooth([[15, 15, true], [23, 17], [27, 27, true], [17, 23]]);
  const bud = A.smooth(circ(31, 31, 2.2, 8));
  const dot = A.smooth(circ(4, 4, 3.4, 10));
  fs.writeFileSync(outDir + 'corner.svg', svg(S, S, path([armH, armV], '#a48ad0') + path([inner, innerV], '#a48ad0') + path([leaf, bud], '#a48ad0') + path([dot], '#cdb3f2')));
}

// 4. candle flame icon (loading)
{
  const flame = A.smooth([[20, 4, true], [27, 18], [27, 28], [20, 34], [13, 28], [13, 18]]);
  const core = A.smooth([[20, 16, true], [23, 25], [20, 30], [17, 25]]);
  const candle = A.smooth([[13, 36, true], [27, 36, true], [27, 70, true], [13, 70, true]]);
  const drip = A.limb([[24, 36, 3], [24, 44, 2.2], [24, 48, 0]]);
  const body = `<defs><radialGradient id="f" cx="0.5" cy="0.7" r="0.6"><stop offset="0" stop-color="#fff4c9"/><stop offset="0.5" stop-color="#ffb35c"/><stop offset="1" stop-color="#e0506e"/></radialGradient></defs>`
    + path([candle, drip], '#e8dccb') + path([flame], 'url(#f)') + path([core], '#fffbe8');
  fs.writeFileSync(outDir + 'candle.svg', svg(40, 72, body));
}
console.log('ornaments written');
