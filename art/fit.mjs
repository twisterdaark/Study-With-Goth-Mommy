// Fit traced loops into Eclipse pen paths (art.mjs fitRing) and write an SVG + an art module.
import fs from 'node:fs';
const A = await import('/home/user/anime-eclipse/ui/eclipse-ui-studio/examples/build/art.mjs');
const [inp, outSvg, outJson, errArg] = process.argv.slice(2);
const err = +(errArg || 0.6);
const { w, h, layers } = JSON.parse(fs.readFileSync(inp, 'utf8'));
const corners = (P) => {
  const n = P.length, c = [0], k = 3;
  for (let i = 1; i < n; i++) {
    const a = P[(i - k + n) % n], p = P[i], b = P[(i + k) % n];
    const u = [p[0] - a[0], p[1] - a[1]], v = [b[0] - p[0], b[1] - p[1]];
    const cos = (u[0] * v[0] + u[1] * v[1]) / ((Math.hypot(...u) * Math.hypot(...v)) || 1);
    if (cos < 0.35 && i - c[c.length - 1] > 3) c.push(i);
  }
  return c;
};
const out = [];
let nodes = 0;
for (const L of layers) {
  const subs = [];
  for (const P of L.loops) {
    if (P.length < 4) continue;
    const s = A.fitRing(P, corners(P), err); nodes += s.pts.length; subs.push(s);
  }
  if (subs.length) out.push({ color: L.color, subs });
}
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">` +
  out.map((L) => `<path fill="${L.color}" fill-rule="evenodd" d="${A.toSvg(L.subs).replace(/(\d+\.\d)\d+/g, '$1')}"/>`).join('') + '</svg>';
fs.writeFileSync(outSvg, svg);
if (outJson) fs.writeFileSync(outJson, JSON.stringify({ w, h, layers: out.map((L) => ({ color: L.color, subs: L.subs.map((s) => ({ closed: true, pts: s.pts.map((p) => p.map((v) => +v.toFixed(1))) })) })) }));
console.log('layers', out.length, 'nodes', nodes, 'svg KB', (svg.length / 1024) | 0);
