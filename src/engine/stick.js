// SPDX-FileCopyrightText: 2026 Lemomo (LemoLab)
// SPDX-License-Identifier: MIT
//
// Stick-figure rig, figure drawer, springs and hand-holding from Lemo-Opuscar style no. 18
// "Stick-figure Explainer" (https://github.com/lemomo-ai/lemo-opuscar):
//   styles/stick-explainer/demo/index.html  (paper, GEO, rest, ik, joints, ctrl, figure "A even hose",
//                                            SPR/HEADSPR springs, walkPose, UP, popS, elbow, text, arrowHead)
//   styles/stick-explainer/demo/full.js     (idle, elbowD, linkGeoW, pathOf/quadPts/polyLen/strokePoly)
// Licence: MIT, see ./LICENSE-MIT.txt.
// Changes for Weihnachts-Schätzen: ES module; the drawing context is passed in; only drawing A (even hose);
// the offline `simulate()` became a real-time spring rig (`Rig`, same constants, fixed 1/600 s step);
// mirrored walk pose; clasp geometry without rotation; palette accent set to the berufsbildner.ch red;
// per-figure proportions (`f.geo`) and an oval head (`f.headW`) so every player can look a little different.

export const C = { paper: '#F5ECD6', snow: '#FCF8EE', ink: '#24242C', mute: '#9C927C', tint: '#E7DABB', sig: '#C8462F', soft: '#EBC2B6', fill2: '#EDE1C3' };

export const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const seg = (t, a, b) => clamp((t - a) / (b - a));
export const ss = t => { t = clamp(t); return t * t * (3 - 2 * t); };
export const bell = (t, a, b) => { const u = seg(t, a, b); return Math.sin(Math.PI * u) ** 2; };
export const eo = x => { x = clamp(x); return 1 - Math.pow(1 - x, 3); };
export const eio = x => { x = clamp(x); return x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; };
export function mulberry(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function hex(h) { return [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)); }
export function mix(a, b, t) { const A = hex(a), B = hex(b); return 'rgb(' + A.map((v, i) => Math.round(lerp(v, B[i], clamp(t)))).join(',') + ')'; }

// ---------------- Paper: one flat warm off-white with a very fine matte grain, drawn once ----------------
export function makePaper(W, H) {
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const x = cv.getContext('2d'); x.fillStyle = C.paper; x.fillRect(0, 0, W, H);
  const id = x.getImageData(0, 0, W, H), d = id.data, r = mulberry(11);
  for (let i = 0; i < d.length; i += 4) { const n = (r() + r() - 1) * 3.2; d[i] += n; d[i + 1] += n * .94; d[i + 2] += n * .8; }   // warm grain, like masking tape
  x.putImageData(id, 0, 0);
  return cv;
}

// ---------------- Skeleton (figure height = 1; angle 0 points down, +π/2 right, ±π up) ----------------
export const GEO = { thigh: .215, shin: .215, hipH: .42, spine: .285, sh: .065, upper: .18, fore: .155, headR: .112, stance: .09 };
export function rest() {
  return { hx: 0, hy: 0, lean: 0, bend: 0, head: 0, la: -.56, lb: .24, ra: .56, rb: -.24, lfx: 0, lfy: 0, rfx: 0, rfy: 0, hdx: 0, hdy: 0 };
}
export const KEYS = Object.keys(rest());
const GEO0 = GEO;
const dirv = a => [Math.sin(a), Math.cos(a)];
export const UP = { la: -2.25, lb: -.5, ra: 2.25, rb: .5 };

function ik(H, F, L1, L2, side) {
  let dx = F[0] - H[0], dy = F[1] - H[1], d = Math.hypot(dx, dy); const m = (L1 + L2) * .9995;
  if (d > m) { F = [H[0] + dx / d * m, H[1] + dy / d * m]; dx = F[0] - H[0]; dy = F[1] - H[1]; d = m; }
  const a = (L1 * L1 - L2 * L2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, L1 * L1 - a * a));
  const px = H[0] + a * dx / d, py = H[1] + a * dy / d; let nx = -dy / d, ny = dx / d;
  if (nx * side < 0) { nx = -nx; ny = -ny; }
  return [[px + nx * h, py + ny * h], F];
}
// All joints of one figure in pixels. The head sits on the neck; its lag only rotates it about the neck.
export function joints(f, p) {
  const GEO = f.geo || GEO0, S = f.S, bx = f.x, gy = f.gy, prof = !!f.prof, face = f.face || 1;
  const Hp = [bx + p.hx * S, gy - (GEO.hipH - p.hy) * S];
  const sd = dirv(Math.PI - p.lean);
  const N = [Hp[0] + sd[0] * GEO.spine * S, Hp[1] + sd[1] * GEO.spine * S];
  const mid = [(Hp[0] + N[0]) / 2, (Hp[1] + N[1]) / 2], perp = [-sd[1], sd[0]];
  const Cc = [mid[0] + perp[0] * p.bend * S, mid[1] + perp[1] * p.bend * S];
  const u = 1 - GEO.sh / GEO.spine;
  const Sh = [(1 - u) * (1 - u) * Hp[0] + 2 * (1 - u) * u * Cc[0] + u * u * N[0], (1 - u) * (1 - u) * Hp[1] + 2 * (1 - u) * u * Cc[1] + u * u * N[1]];
  const lag = clamp(p.hdx / GEO.headR * .9, -.35, .35);
  const hd = dirv(Math.PI - (p.lean + p.head + lag)), hr = GEO.headR * S;
  const Hd = [N[0] + hd[0] * hr, N[1] + hd[1] * hr];
  const arm = (a, b) => { const e = dirv(a), E = [Sh[0] + e[0] * GEO.upper * S, Sh[1] + e[1] * GEO.upper * S]; const w = dirv(a + b); return [E, [E[0] + w[0] * GEO.fore * S, E[1] + w[1] * GEO.fore * S]]; };
  const st = prof ? 0 : GEO.stance;
  const footL = [bx + (-st + p.lfx) * S, gy - p.lfy * S], footR = [bx + (st + p.rfx) * S, gy - p.rfy * S];
  const kL = prof ? face : -1, kR = prof ? face : 1;
  return { Hp, N, Cc, Sh, Hd, S, hr, hang: Math.atan2(hd[1], hd[0]), geo: GEO, aL: arm(p.la, p.lb), aR: arm(p.ra, p.rb), lL: ik(Hp, footL, GEO.thigh * S, GEO.shin * S, kL), lR: ik(Hp, footR, GEO.thigh * S, GEO.shin * S, kR) };
}

// ---------------- Drawing A, "even hose": each limb one quadratic curve, joint as control point (k ≈ .8) ----------------
export const FIG_A = { w: 8, head: 7.5, k: .8 };
export function ctrl(A, B, E, k) { const m = [(A[0] + E[0]) / 2, (A[1] + E[1]) / 2]; return [B[0] + (B[0] - m[0]) * k, B[1] + (B[1] - m[1]) * k]; }
export const qpt = (A, Q, E, t) => { const s = 1 - t; return [s * s * A[0] + 2 * s * t * Q[0] + t * t * E[0], s * s * A[1] + 2 * s * t * Q[1] + t * t * E[1]]; };
// line weight: one per figure, ≈ 8 px at 380 px tall, √ scale clamped .6–1.05; `lwk` grows it with a pop-in
export const lineW = (S, lwk = 1) => Math.max(3 * lwk, FIG_A.w * clamp(Math.sqrt(S / 380), .6, 1.05) * lwk);
export function figure(g, f, p) {
  const S = f.S, j = joints(f, p), col = f.col || C.ink, fill = f.fill || C.paper, lwk = f.lwk ?? 1;
  const sc = clamp(Math.sqrt(S / 380), .6, 1.05) * lwk, w = Math.max(3 * lwk, FIG_A.w * sc), hw = Math.max(3 * lwk, FIG_A.head * sc);
  g.save(); g.strokeStyle = col; g.fillStyle = col; g.lineCap = 'round'; g.lineJoin = 'round';
  g.lineWidth = w; g.beginPath();
  for (const [K, F] of [j.lL, j.lR]) { const Q = ctrl(j.Hp, K, F, FIG_A.k); g.moveTo(j.Hp[0], j.Hp[1]); g.quadraticCurveTo(Q[0], Q[1], F[0], F[1]); }
  g.moveTo(j.Hp[0], j.Hp[1]); g.quadraticCurveTo(j.Cc[0], j.Cc[1], j.N[0], j.N[1]);
  [j.aL, j.aR].forEach(([El, Hn], ai) => { if (ai === 0 && f.noL || ai === 1 && f.noR) return; const Q = ctrl(j.Sh, El, Hn, FIG_A.k); g.moveTo(j.Sh[0], j.Sh[1]); g.quadraticCurveTo(Q[0], Q[1], Hn[0], Hn[1]); });
  g.stroke();
  const hwid = f.headW ?? 1;
  g.beginPath(); g.ellipse(j.Hd[0], j.Hd[1], j.hr, j.hr * hwid, j.hang, 0, Math.PI * 2); g.fillStyle = fill; g.fill();
  g.lineWidth = hw; g.stroke();
  j.lw = w;
  g.restore();
  return j;
}

// ---------------- Springs: one damped spring per parameter (upper arm fast, forearm slower, head loosest) ----------------
export const SPR = { hx: [20, .8], hy: [24, .62], lean: [13, .6], bend: [12, .55], head: [9, .42], la: [13, .58], ra: [13, .58], lb: [9.5, .46], rb: [9.5, .46], lfx: [30, .85], lfy: [30, .85], rfx: [30, .85], rfy: [30, .85] };
const HEADSPR = [16, .38];
export class Rig {
  constructor(pose = rest()) { this.p = { ...pose }; this.v = {}; for (const k in this.p) this.v[k] = 0; this.hp = null; this.hv = [0, 0]; }
  snap(pose) { Object.assign(this.p, pose); for (const k in this.v) this.v[k] = 0; this.hp = null; }
  // advance by dt seconds towards target pose tg (fixed 1/600 s sub-steps; `stiff` scales ω for quick cues)
  step(tg, dt, stiff = 1) {
    const h = 1 / 600; let n = Math.min(60, Math.max(1, Math.round(dt / h)));
    const s = this.p, v = this.v;
    while (n--) {
      for (const k in SPR) { const w = SPR[k][0] * stiff, z = SPR[k][1]; const a = w * w * (tg[k] - s[k]) - 2 * z * w * v[k]; v[k] += a * h; s[k] += v[k] * h; }
      const R = [s.hx + Math.sin(s.lean) * GEO.spine + Math.sin(s.lean + s.head) * GEO.headR, GEO.hipH - s.hy + Math.cos(s.lean) * GEO.spine + Math.cos(s.lean + s.head) * GEO.headR];
      if (!this.hp) this.hp = [...R];
      const [w, z] = HEADSPR;
      for (let q = 0; q < 2; q++) { const a = w * w * (R[q] - this.hp[q]) - 2 * z * w * this.hv[q]; this.hv[q] += a * h; this.hp[q] += this.hv[q] * h; }
      s.hdx = clamp(this.hp[0] - R[0], -.03, .03); s.hdy = clamp(this.hp[1] - R[1], -.03, .03);
    }
    return s;
  }
}
// step response of a damped spring 0 → 1 with one overshoot (pop-in, raising hands)
export function popS(tau, w = 17, z = .45) { if (tau <= 0) return 0; const wd = w * Math.sqrt(1 - z * z); return 1 - Math.exp(-z * w * tau) * (Math.cos(wd * tau) + z * w / wd * Math.sin(wd * tau)); }

// ---------------- Poses ----------------
// breathing and sway, a phase per person so a crowd never moves in unison
export function idle(seed, t) {
  const p = rest(), ph = seed * 1.93 + .4;
  p.hx += .004 * Math.sin(t * 1.25 + ph); p.lean += .012 * Math.sin(t * 1.05 + ph * 1.3);
  p.hy += .004 * (.5 + .5 * Math.sin(t * 2.1 + ph)); p.la -= .03 * Math.sin(t * 1.5 + ph); p.ra += .03 * Math.sin(t * 1.5 + ph + .7);
  p.head += .05 * Math.sin(t * .7 + ph * 2.1);
  return p;
}
// profile walk cycle (dir +1 = to the right, -1 = to the left)
export function walkPose(ph, k = 1, dir = 1) {
  const p = rest(), A = .16 * k;
  p.lfx = A * Math.sin(ph); p.rfx = -A * Math.sin(ph);
  p.lfy = .045 * k * Math.max(0, Math.cos(ph)); p.rfy = .045 * k * Math.max(0, -Math.cos(ph));
  p.hy = .012 + .012 * Math.abs(Math.cos(ph)); p.lean = .07 * k; p.bend = -.01; p.head = .04;
  p.la = -.75 * k * Math.sin(ph); p.lb = .55 + .25 * Math.sin(ph); p.ra = .75 * k * Math.sin(ph); p.rb = .55 - .25 * Math.sin(ph);
  return dir > 0 ? p : mirror(p);
}
export function mirror(p) {
  const q = { ...p };
  q.hx = -p.hx; q.lean = -p.lean; q.bend = -p.bend; q.head = -p.head; q.lfx = -p.rfx; q.rfx = -p.lfx; q.lfy = p.rfy; q.rfy = p.lfy;
  q.la = -p.ra; q.ra = -p.la; q.lb = -p.rb; q.rb = -p.lb;
  return q;
}

// ---------------- Holding hands: both hands travel to a clasp point; once clasped the two control points line up ----------------
export const L2D = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t)];
export function elbowD(Sh, Hn, L1, L2) {
  let dx = Hn[0] - Sh[0], dy = Hn[1] - Sh[1], d = Math.hypot(dx, dy) || 1e-6;
  if (d >= L1 + L2) return [Sh[0] + dx * L1 / (L1 + L2), Sh[1] + dy * L1 / (L1 + L2)];
  const a = (L1 * L1 - L2 * L2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, L1 * L1 - a * a));
  let nx = -dy / d, ny = dx / d; if (ny < 0) { nx = -nx; ny = -ny; }
  return [Sh[0] + a * dx / d + nx * h, Sh[1] + a * dy / d + ny * h];
}
// A: joints of the left person (its right hand), B: of the right person (its left hand).
// c = clasp time, T = now, sag = how far the clasp hangs below the shoulders (× S; negative = lifted)
export function linkGeo(A, B, T, c, sag = .17) {
  let r = seg(T, c - .3, c); r = r < .3 ? -.10 * Math.sin(Math.PI * r / .3) : ss((r - .3) / .7);
  const joined = T >= c, S = (A.S + B.S) / 2;
  const tc = T - c, bounce = tc > 0 ? .045 * Math.exp(-tc * 6) * Math.sin(tc * 21) : 0;
  const Pc = [(A.Sh[0] + B.Sh[0]) / 2, (A.Sh[1] + B.Sh[1]) / 2 + (sag + bounce) * S];
  const hi = L2D(A.aR[1], Pc, r), hj = L2D(B.aL[1], Pc, r);
  const GA = A.geo || GEO, GB = B.geo || GEO;
  const Ei = elbowD(A.Sh, hi, GA.upper * A.S, GA.fore * A.S), Ej = elbowD(B.Sh, hj, GB.upper * B.S, GB.fore * B.S);
  let Qi = ctrl(A.Sh, Ei, hi, FIG_A.k), Qj = ctrl(B.Sh, Ej, hj, FIG_A.k);
  const jw = joined ? ss(seg(T, c, c + .14)) : 0;
  if (jw > 0) {
    let d = [Qj[0] - Qi[0], Qj[1] - Qi[1]]; const l = Math.hypot(d[0], d[1]) || 1; d = [d[0] / l, d[1] / l];
    const li = Math.hypot(Pc[0] - Qi[0], Pc[1] - Qi[1]), lj = Math.hypot(Qj[0] - Pc[0], Qj[1] - Pc[1]);
    Qi = L2D(Qi, [Pc[0] - d[0] * li, Pc[1] - d[1] * li], jw); Qj = L2D(Qj, [Pc[0] + d[0] * lj, Pc[1] + d[1] * lj], jw);
  }
  return { Si: A.Sh, Qi, hi, Sj: B.Sh, Qj, hj, Pc, joined };
}
export function quadPts(A, Q, E, n = 16) { const o = []; for (let i = 0; i <= n; i++) o.push(qpt(A, Q, E, i / n)); return o; }
export function polyLen(P) { let L = 0; for (let i = 1; i < P.length; i++) L += Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]); return L; }
export function strokePoly(g, P, upto) {
  g.beginPath(); g.moveTo(P[0][0], P[0][1]); let L = 0;
  for (let i = 1; i < P.length; i++) {
    const s = Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]);
    if (L + s >= upto) { const u = (upto - L) / (s || 1); g.lineTo(lerp(P[i - 1][0], P[i][0], u), lerp(P[i - 1][1], P[i][1], u)); break; }
    g.lineTo(P[i][0], P[i][1]); L += s;
  }
  g.stroke();
}
export const pathOf = G => quadPts(G.Si, G.Qi, G.hi).concat(quadPts(G.hj, G.Qj, G.Sj).slice(1));

// ---------------- Type and guides ----------------
export const FONT = 'Jost';
// "Nº" as on the berufsbildner.ch envelopes: a small raised o with a rule under it (fonts draw º very differently)
const ORD = 'º';
function ordText(g, s, x, y, o) {
  const { size = 28, w = 500, col = C.ink, align = 'left', track = 0, a = 1 } = o, os = size * .56;
  const parts = s.split(ORD), wOf = t => measure(g, t, { size, w, track }), oW = measure(g, 'o', { size: os, w, track: 0 });
  const total = parts.reduce((acc, t) => acc + wOf(t), 0) + (parts.length - 1) * (oW + size * .06);
  let cx = align === 'center' ? x - total / 2 : align === 'right' ? x - total : x;
  g.save(); g.globalAlpha *= clamp(a); g.fillStyle = col; g.textAlign = 'left'; g.textBaseline = 'alphabetic';
  parts.forEach((t, i) => {
    g.font = `${w} ${size}px ${FONT}`; g.letterSpacing = track + 'px'; g.fillText(t, cx, y); cx += wOf(t);
    if (i < parts.length - 1) {
      g.font = `${w} ${os}px ${FONT}`; g.letterSpacing = '0px'; const oy = y - size * .36;
      g.fillText('o', cx + size * .02, oy); g.fillRect(cx + size * .02, oy + size * .09, oW, Math.max(1.5, size * .055)); cx += oW + size * .06;
    }
  });
  g.restore(); return total;
}
export function text(g, s, x, y, o = {}) {
  if (s && String(s).includes(ORD)) return (o.a ?? 1) <= 0 ? 0 : ordText(g, String(s), x, y, o);
  const { size = 28, w = 500, col = C.ink, align = 'left', track = 0, a = 1 } = o;
  if (a <= 0 || !s) return 0;
  g.save(); g.globalAlpha *= clamp(a); g.font = `${w} ${size}px ${FONT}`; g.fillStyle = col; g.textAlign = align; g.textBaseline = 'alphabetic';
  g.letterSpacing = track + 'px'; g.fillText(s, x, y);
  const wd = g.measureText(s).width; g.restore();
  return wd;
}
export function measure(g, s, { size = 28, w = 500, track = 0 } = {}) {
  if (s && String(s).includes(ORD)) { const p = String(s).split(ORD), oW = measure(g, 'o', { size: size * .56, w }); return p.reduce((acc, t) => acc + measure(g, t, { size, w, track }), 0) + (p.length - 1) * (oW + size * .06); }
  g.save(); g.font = `${w} ${size}px ${FONT}`; g.letterSpacing = track + 'px'; const m = g.measureText(s).width; g.restore(); return m;
}
export function arrowHead(g, x, y, ang, len, col, lw) {
  g.save(); g.strokeStyle = col; g.lineWidth = lw; g.lineCap = 'round'; g.lineJoin = 'round';
  g.beginPath(); g.moveTo(x + Math.cos(ang + 2.55) * len, y + Math.sin(ang + 2.55) * len); g.lineTo(x, y);
  g.lineTo(x + Math.cos(ang - 2.55) * len, y + Math.sin(ang - 2.55) * len); g.stroke(); g.restore();
}
