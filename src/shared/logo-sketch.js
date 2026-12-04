// The berufsbildner.ch mark redrawn by hand, in the ink style of the stick-figure stage:
// three diagonal squares with wobbly double outlines in ink, filled with loose hatching in the
// brand colours (#63AF47 top right, #388583 middle, #0067AD bottom left). Deterministic jitter, so
// the canvas logo, the phone logo and the favicon are the same drawing.
const INK = '#24242C';
const SQ = [['#63AF47', 2, 0], ['#388583', 1, 1], ['#0067AD', 0, 2]];

function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// geometry in units: each square is 1×1, whole mark 3×3
function build(seed = 11) {
  const r = rng(seed), j = (k) => (r() - .5) * k;
  return SQ.map(([col, cx, cy]) => {
    const x0 = cx + .04, y0 = cy + .04, s = .92;
    const corners = [[x0, y0], [x0 + s, y0], [x0 + s, y0 + s], [x0, y0 + s]].map(([x, y]) => [x + j(.1), y + j(.1)]);
    // two outline passes, each a closed path with a bowed midpoint per edge and a slight overshoot
    const passes = [0, 1].map(() => {
      const c = corners.map(([x, y]) => [x + j(.07), y + j(.07)]);
      const segs = [];
      for (let i = 0; i < 4; i++) {
        const a = c[i], b = c[(i + 1) % 4];
        segs.push({ a, m: [(a[0] + b[0]) / 2 + j(.07), (a[1] + b[1]) / 2 + j(.09)], b });
      }
      return segs;
    });
    // hatching: diagonal strokes (45°, bottom-left to top-right), slightly uneven, clipped to the square
    const hatch = [];
    const n = 4;
    for (let i = 1; i < n * 2; i++) {
      const t = i / n + j(.05);              // x+y = const lines inside a 1×1 box: t in (0, 2)
      const lo = Math.max(0, t - 1), hi = Math.min(1, t);
      if (hi - lo < .08) continue;
      const p = (u) => [x0 + .06 + u * (s - .12), y0 + .06 + (t - u) * (s - .12)];
      const u0 = lo + .02 + Math.abs(j(.08)), u1 = hi - .02 - Math.abs(j(.08));
      if (u1 <= u0) continue;
      const A = p(u0), B = p(u1);
      hatch.push([[A[0] + j(.03), A[1] + j(.03)], [B[0] + j(.03), B[1] + j(.03)]]);
    }
    return { col, passes, hatch, corners };
  });
}
const PARTS = build();

// canvas: size = whole mark in px, (x, y) = top-left
export function drawLogoSketch(g, x, y, size, { ink = INK } = {}) {
  const u = size / 3;
  g.save(); g.translate(x, y); g.scale(u, u);
  g.lineCap = 'round'; g.lineJoin = 'round';
  for (const P of PARTS) {
    g.beginPath(); P.corners.forEach(([px, py], i) => i ? g.lineTo(px, py) : g.moveTo(px, py)); g.closePath();
    g.globalAlpha = .1; g.fillStyle = P.col; g.fill(); g.globalAlpha = 1;
    g.strokeStyle = P.col; g.lineWidth = Math.max(2, size / 24) / u;
    g.beginPath(); for (const [a, b] of P.hatch) { g.moveTo(...a); g.lineTo(...b); } g.stroke();
    g.strokeStyle = ink; g.lineWidth = Math.max(1.4, size / 40) / u;
    for (const segs of P.passes) { g.beginPath(); g.moveTo(...segs[0].a); for (const s of segs) g.quadraticCurveTo(...s.m, ...s.b); g.stroke(); }
  }
  g.restore();
}

// SVG string (viewBox in units ×100), for the phone header and favicons
export function logoSketchSVG({ ink = INK, hatchW = 9, inkW = 5, label = 'berufsbildner.ch' } = {}) {
  const f = (v) => (v * 100).toFixed(1);
  let s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-6 -6 312 312" aria-label="${label}" fill="none" stroke-linecap="round" stroke-linejoin="round">`;
  for (const P of PARTS) {
    s += `<path d="M${P.corners.map(([x, y]) => f(x) + ' ' + f(y)).join('L')}Z" fill="${P.col}" fill-opacity=".1" stroke="none"/>`;
    s += `<path d="${P.hatch.map(([a, b]) => `M${f(a[0])} ${f(a[1])}L${f(b[0])} ${f(b[1])}`).join('')}" stroke="${P.col}" stroke-width="${hatchW}"/>`;
    for (const segs of P.passes) s += `<path d="M${f(segs[0].a[0])} ${f(segs[0].a[1])}${segs.map(q => `Q${f(q.m[0])} ${f(q.m[1])} ${f(q.b[0])} ${f(q.b[1])}`).join('')}" stroke="${ink}" stroke-width="${inkW}"/>`;
  }
  return s + '</svg>';
}

// replace the page favicon with the sketch (bolder lines so it reads at 16–32 px)
export function setSketchFavicon(doc = document) {
  const svg = logoSketchSVG({ hatchW: 14, inkW: 9 });
  let l = doc.querySelector('link[rel="icon"]');
  if (!l) { l = doc.createElement('link'); l.rel = 'icon'; doc.head.appendChild(l); }
  l.href = 'data:image/svg+xml,' + encodeURIComponent(svg);
}
