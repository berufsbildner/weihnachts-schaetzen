// The beamer stage in the style of Lemo-Opuscar no. 18 "Stick-figure Explainer":
// warm paper, ink stick people (even hose), one accent (brand red), left-aligned Jost type, logic you can watch.
// One logical 1920 x 1080 frame, scaled to the window. Figures run on real-time springs (src/engine/stick.js).
import QRCode from 'qrcode';
import {
  C, clamp, lerp, seg, ss, bell, eo, eio, mulberry, mix, makePaper, GEO, rest, UP, Rig, popS, idle, walkPose,
  figure, joints, lineW, linkGeo, pathOf, polyLen, strokePoly, text, measure, arrowHead, FONT,
} from '../engine/stick.js';
import { fmt, niceStep } from '../shared/numbers.js';
import { makePersona, cheerPose, drawHead, drawScarf } from './persona.js';
import { drawLogoSketch } from '../shared/logo-sketch.js';

export const W = 1920, H = 1080;
export const M = 124;                                   // the left margin
export const FIELD = { x0: 150, x1: 1450, gy: 880 };    // the players still guessing
export const TREE = { x: 1790, gy: 880, h: 360, w: 210 };
export const AXIS = { x0: 190, x1: 1440, y: 872 };       // the number line in the reveal (x1 shrinks as the tree group grows)
const REV_GY = 742;                                      // feet of the figures in the reveal
const SW = 160;                                          // size of the figures at the tree

const thinkPose = (seed, t) => { const p = idle(seed, t); Object.assign(p, { ra: .35, rb: 2.75, head: .13 + .04 * Math.sin(t * .9 + seed), lean: -.02, la: -.5 + .03 * Math.sin(t * 1.3 + seed) }); return p; };
const HOLD = { la: -.3, lb: .95, ra: .3, rb: -.95 };
// Christmas colours: red hats and gifts, gold for winners (their outline glow, the star above them, the closest marker),
// the brand colours for baubles, gifts and lights
const GOLD = '#F8AC00', RED = C.sig, BLUE = '#0067AD', GREEN = '#63AF47', TEAL = '#388583';
const GIFTS = [[RED, GOLD], [BLUE, GOLD], [GREEN, RED], [TEAL, GOLD], [GOLD, RED]];   // [box, ribbon]
const BULBS = [GOLD, RED, GREEN, BLUE, GOLD, TEAL];

export class Stage {
  constructor(host) {
    this.host = host;
    this.cv = host.querySelector('canvas');
    this.g = this.cv.getContext('2d');
    this.figs = new Map();
    this.t = 0; this.fps = { v: 60, n: 0, t: 0 };
    this.scene = { kind: 'lobby' };
    this.huds = new Map(); this.frame = 0;
    this.rv = null;            // reveal / result tableau
    this.lg = null;            // last gift
    this.fin = null;           // final chain
    this.env = null;           // envelope reveal: { pid, num, name, round, last, t0 }
    this.envImgs = new Map();  // pictograms of the voucher envelopes, loaded on demand
    this.snow = this.makeSnow();
    this.pile = 0;             // gifts under the tree
    this.onCue = () => { };
  }

  async init(progress = () => { }) {
    progress('Schrift wird geladen …', .2);
    await Promise.all(['400', '500', '600'].map(w => document.fonts.load(`${w} 40px ${FONT}`)));
    await document.fonts.ready;
    progress('Papier wird ausgelegt …', .6);
    await new Promise(r => setTimeout(r, 10));
    this.paper = makePaper(W, H);
    progress('Bereit.', 1);
    this.fit(); addEventListener('resize', () => this.fit());
    this.last = performance.now();
    requestAnimationFrame(t => this.loop(t));
  }
  fit() {
    const dpr = Math.min(2, devicePixelRatio || 1);
    this.cv.width = Math.round(innerWidth * dpr); this.cv.height = Math.round(innerHeight * dpr);
    this.cv.style.width = innerWidth + 'px'; this.cv.style.height = innerHeight + 'px';
    const k = Math.min(innerWidth / W, innerHeight / H) * dpr;
    this.k = k; this.ox = (this.cv.width - W * k) / 2; this.oy = (this.cv.height - H * k) / 2;
  }

  // ---------------------------------------------------------------- QR
  setQr(url) { if (this.qrUrl === url) return; this.qrUrl = url; const q = QRCode.create(url, { errorCorrectionLevel: 'M' }); this.qr = { n: q.modules.size, d: q.modules.data }; }
  drawQr(x, y, size, a = 1) {
    const q = this.qr, g = this.g; if (!q || a <= 0) return;
    const m = size / (q.n + 4);   // two-module quiet zone in the paper tone, ink modules (decode-checked in the playtest)
    g.save(); g.globalAlpha *= a; g.fillStyle = C.paper; g.fillRect(x, y, size, size); g.fillStyle = C.ink;
    for (let r = 0; r < q.n; r++) for (let c = 0; c < q.n; c++) if (q.d[r * q.n + c]) g.fillRect(x + (c + 2) * m - .3, y + (r + 2) * m - .3, m + .6, m + .6);
    g.restore();
  }

  // ---------------------------------------------------------------- figures
  add(p, { delay = 0 } = {}) {
    const f = {
      pid: p.pid, name: p.name, seed: (p.order ?? this.figs.size) * 1.37 + 0.3, rig: new Rig(rest()), pe: makePersona(p.pid),
      x: -120, gy: FIELD.gy, S: 240, tx: -120, tgy: FIELD.gy, tS: 240, move: null, pose: 'idle', look: 0, lookV: 0,
      grey: 0, greyT: 0, acc: 0, accT: 0, gift: null, label: '', labelAcc: false, alpha: 1, alphaT: 1, zone: 'field', born: this.t + delay, nameRow: 0, nameMax: 400,
    };
    this.figs.set(p.pid, f);
    return f;
  }
  remove(pid) { const f = this.figs.get(pid); if (f) { f.alphaT = 0; f.dead = this.t; } }
  // move: walk (on the ground), hop (an arc) or snap
  moveTo(f, x, gy, S, how = 'walk', delay = 0) {
    if (!f) return;
    if (S != null) f.tS = S;
    if (how === 'snap' || (Math.abs(f.x - x) < 2 && Math.abs(f.gy - gy) < 2)) { f.x = f.tx = x; f.gy = f.tgy = gy; if (how === 'snap') f.S = f.tS; f.move = null; return; }
    f.tx = x; f.tgy = gy;
    const m = f.pe.m;
    if (how === 'hop') { const d = Math.hypot(x - f.x, gy - f.gy); f.move = { type: 'hop', x0: f.x, y0: f.gy, t0: this.t + delay, dur: clamp(.42 + d / 2600, .45, .8) * (.9 + .1 * m.hop), h: clamp(40 + d * .12, 50, 150) * m.hop }; }
    else f.move = { type: 'walk', t0: this.t + delay, ph: 0, v: (500 + 120 * m.stride) * (.85 + .15 * m.tempo) };
  }
  hop(f, h = 40, delay = 0) { if (f && !f.move) f.move = { type: 'hop', x0: f.x, y0: f.gy, t0: this.t + delay, dur: .36 + .06 * f.pe.m.hop, h: h * f.pe.m.hop }; }

  // field slots for n people (left to right) and their size
  fieldLayout(n) {
    const w = this.rightEdge() - FIELD.x0, sp = Math.min(230, w / Math.max(1, n));
    const S = clamp(sp * 2.05, 190, 300);
    const x0 = FIELD.x0 + sp / 2;
    return { xs: Array.from({ length: n }, (_, i) => x0 + i * sp), S, sp };
  }
  treeLayout(k) {
    const sp = Math.min(60, 330 / Math.max(1, k)), xs = [];
    for (let i = 0; i < k; i++) xs.push(TREE.x - 150 - (k - 1 - i) * sp);
    return { xs, S: SW, left: k ? TREE.x - 150 - (k - 1) * sp - 30 : TREE.x - 130 };
  }
  // right end of the field / number line: left of the tree group
  rightEdge(k = this.treeCount ?? 0) { return Math.min(FIELD.x1, this.treeLayout(k).left - 70); }

  // list: [{pid, name, zone: 'field'|'tree'|'stay', pose, grey}] in order. initial = no walking (after a reload)
  layout(list, { initial = false } = {}) {
    const live = new Set(list.map(p => p.pid));
    for (const pid of [...this.figs.keys()]) if (!live.has(pid) && !this.figs.get(pid).dead) this.remove(pid);
    const field = list.filter(p => p.zone === 'field'), tree = list.filter(p => p.zone === 'tree');
    this.treeCount = tree.length;
    const FL = this.fieldLayout(field.length), TL = this.treeLayout(tree.length);
    const nameRows = FL.sp < 150;
    let k = 0;
    for (const p of list) {
      let f = this.figs.get(p.pid);
      const fresh = !f || f.dead;
      if (fresh) { if (f) this.figs.delete(p.pid); f = this.add(p); }
      f.name = p.name; f.zone = p.zone; f.alphaT = 1;
      if (p.pose) f.pose = p.pose;
      if (p.grey != null) f.greyT = p.grey ? 1 : 0;
      if (p.zone === 'field') {
        const i = field.indexOf(p); f.nameRow = nameRows ? i % 2 : 0; f.nameMax = nameRows ? FL.sp * 2 - 18 : FL.sp - 14;
        if (fresh && !initial) { f.x = f.tx = -80 - k * 40; f.gy = f.tgy = FIELD.gy; f.S = f.tS = FL.S; this.moveTo(f, FL.xs[i], FIELD.gy, FL.S, 'walk', k * .2); k++; }
        else this.moveTo(f, FL.xs[i], FIELD.gy, FL.S, initial ? 'snap' : 'walk');
      } else if (p.zone === 'tree') {
        const i = tree.indexOf(p);
        f.gift = f.gift || { t: this.t - 5 }; f.accT = 0; f.label = '';
        if (fresh || initial) { f.S = SW; this.moveTo(f, TL.xs[i], TREE.gy, SW, 'snap'); }
        else this.moveTo(f, TL.xs[i], TREE.gy, SW, 'walk');
      }
      // 'stay': keep where it is (result tableau)
    }
  }

  // ---------------------------------------------------------------- scale (from 0 unless min > 50 % of max; outliers capped)
  computeScale(values, answer, x0 = AXIS.x0, x1 = Math.min(AXIS.x1, this.rightEdge() - 20)) {
    const all = [...values, answer].filter(Number.isFinite);
    const sorted = [...values].sort((a, b) => a - b);
    const q75 = sorted[Math.floor((sorted.length - 1) * .75)] ?? answer;
    const hi = Math.max(answer, q75) * 2.4 + 1e-9;
    const keep = all.filter(v => v <= hi);
    let max = Math.max(...keep), min = 0;
    const lo = Math.min(...keep);
    if (lo > .5 * max) min = lo - (max - lo) * .25;
    const span = Math.max(max - min, Math.abs(max) * .02, 1e-6);
    max += span * .04;
    if (min > 0) { const st = niceStep(max - min, 5); min = Math.max(0, Math.floor(min / st) * st); }
    if (min < 0 && Math.min(...keep) >= 0) min = 0;
    const st = niceStep(max - min, 5), ticks = [];
    for (let v = Math.ceil(min / st) * st; v <= max + 1e-9; v += st) ticks.push(v);
    const cap = values.some(v => v > hi) ? Math.max(...keep) : Infinity;
    const x = v => x0 + (Math.min(v, max) - min) / (max - min || 1) * (x1 - x0);
    return { min, max, cap, ticks, x };
  }
  // spread figure positions so they keep a minimum gap, as close to their values as possible
  spread(xs, gap, lo, hi) {
    const n = xs.length; if (!n) return [];
    gap = Math.min(gap, (hi - lo) / Math.max(1, n - 1));
    const out = xs.map(x => clamp(x, lo, hi));
    for (let it = 0; it < 300; it++) {
      let moved = false;
      for (let i = 1; i < n; i++) { const d = out[i] - out[i - 1]; if (d < gap - .01) { const push = (gap - d) / 2; out[i - 1] -= push; out[i] += push; moved = true; } }
      for (let i = 0; i < n; i++) out[i] = clamp(out[i], lo, hi);
      if (!moved) break;
    }
    for (let i = 1; i < n; i++) out[i] = Math.max(out[i], out[i - 1] + gap - .01);
    for (let i = n - 1; i >= 0; i--) { if (out[i] > hi) out[i] = hi; if (i < n - 1) out[i] = Math.min(out[i], out[i + 1] - gap + .01); }
    return out;
  }

  // ---------------------------------------------------------------- the reveal (≈ 6.3 s). Resolves when done.
  // r: round, ids: pids with a guess, sorted ascending. static = end state at once (after a reload)
  reveal(r, ids, { static: st = false } = {}) {
    ids = ids.filter(id => this.figs.has(id));
    const sc = this.computeScale(ids.map(id => r.guesses[id]), r.answer);
    const vx = ids.map(id => sc.x(r.guesses[id]));
    const S = clamp(2050 / Math.max(1, ids.length), 170, 210);
    const ax1 = sc.x(sc.max);
    const fx = this.spread(vx, S * .55, AXIS.x0 - 10, ax1 + 20);
    // value labels: alternate two heights where neighbours would touch
    const lw = ids.map(id => measure(this.g, fmt(r.guesses[id]) + ' →', { size: 26, w: 600 }));
    const lrow = ids.map(() => 0);
    for (let i = 1; i < ids.length; i++) if (fx[i] - fx[i - 1] < (lw[i] + lw[i - 1]) / 2 + 14 && lrow[i - 1] === 0) lrow[i] = 1;
    // names: two rows where the figures stand close
    const nameO = { size: 22, w: 500, track: 2 }, gapMin = Math.min(...fx.slice(1).map((x, i) => x - fx[i]), 999);
    const nameRows = ids.some(id => measure(this.g, (this.figs.get(id).name || '').toUpperCase(), nameO) > gapMin - 12) && ids.length > 1;
    const T0 = st ? this.t - 30 : this.t;
    this.rv = { r, ids, sc, vx, fx, S, lrow, ax1, nameRows, gapMin, cy: REV_GY + (nameRows ? 80 : 54), t0: T0, win: new Set(r.winners), ax: sc.x(r.answer), cues: new Set(st ? ['sweep', 'land', 'run', 'win', 'text', 'done'] : []) };
    // people who did not guess leave by fading; the guessers hop onto the line
    for (const f of this.figs.values()) if (f.zone === 'field' && !ids.includes(f.pid)) { f.alphaT = 0; f.zone = 'out'; }
    ids.forEach((id, i) => {
      const f = this.figs.get(id);
      f.zone = 'reveal'; f.greyT = 0; f.pose = 'idle'; f.look = 0; f.nameRow = nameRows ? i % 2 : 0;
      f.label = fmt(r.guesses[id]) + (r.guesses[id] > sc.cap ? ' →' : ''); f.labelAcc = false; f.labelT = T0 + .55 + i * .06;
      if (st) { this.moveTo(f, fx[i], REV_GY, S, 'snap'); f.S = S; }
      else this.moveTo(f, fx[i], REV_GY, S, 'hop', .15 + i * .06);
    });
    if (st) this.finishReveal(true);
    if (st) return Promise.resolve();
    const rv = this.rv;
    return new Promise(res => {
      rv.done = res;
      setTimeout(() => { if (this.rv === rv && !rv.cues.has('done')) { this.t = rv.t0 + 6.3; } }, 9000);   // a hidden tab pauses rAF: jump the clock
      setTimeout(res, 12000);
    });
  }
  finishReveal(stat) {
    const rv = this.rv; if (!rv) return;
    rv.ids.forEach(id => {
      const f = this.figs.get(id); if (!f) return;
      if (rv.win.has(id)) { f.accT = 1; f.pose = 'cheer'; f.gift = { t: stat ? this.t - 5 : this.t + .35 }; f.labelAcc = true; if (stat) f.acc = 1; }
      else { const wx = this.nearestWinnerX(f.x); f.look = Math.sign(wx - f.x); }
    });
  }
  nearestWinnerX(x) { const rv = this.rv; let best = null; for (const id of rv.win) { const f = this.figs.get(id); if (f && (best == null || Math.abs(f.tx - x) < Math.abs(best - x))) best = f.tx; } return best ?? x; }
  clearTableau() {
    this.rv = null; this.lg = null; this.env = null;
    for (const f of this.figs.values()) { f.label = ''; f.labelAcc = false; f.look = 0; f.accT = 0; if (f.pose === 'cheer') f.pose = 'idle'; }
  }
  revealTick() {
    const rv = this.rv; if (!rv || rv.cues.has('done')) return;
    const T = this.t - rv.t0, cue = (k, at, fn) => { if (T >= at && !rv.cues.has(k)) { rv.cues.add(k); fn(); } };
    cue('sweep', 1.55, () => this.onCue('sweep', rv));
    cue('land', 3.55, () => this.onCue('land'));
    cue('run', 3.75, () => this.onCue('run'));
    cue('win', 4.2, () => { this.finishReveal(false); for (const id of rv.win) this.hop(this.figs.get(id), 55); this.onCue('win'); });
    cue('gift', 4.55, () => this.onCue('gift'));
    cue('text', 4.6, () => this.onCue('text'));
    cue('done', 6.3, () => { rv.done?.(); });
  }

  // ---------------------------------------------------------------- last gift (≈ 3 s)
  lastGift(pid, { static: st = false } = {}) {
    const f = this.figs.get(pid); this.rv = null; this.env = null;
    if (st) {
      this.lg = { pid, t0: this.t - 5, name: f?.name || '' };
      if (f) { f.greyT = 0; f.grey = 0; f.zone = 'last'; f.pose = 'cheer'; f.accT = 1; f.acc = 1; f.alphaT = 1; f.nameRow = 0; f.nameMax = 400; f.gift = { t: this.t - 5 }; this.moveTo(f, 760, FIELD.gy, 300, 'snap'); f.S = 300; }
      for (const o of this.figs.values()) if (o !== f) { o.look = Math.sign(760 - o.x); o.alphaT = 1; }
      return Promise.resolve();
    }
    this.lg = { pid, t0: this.t, name: f?.name || '' };
    if (f) { f.greyT = 0; f.zone = 'last'; f.pose = 'idle'; f.nameRow = 0; f.nameMax = 400; this.moveTo(f, 760, FIELD.gy, 300, 'hop'); }
    for (const o of this.figs.values()) if (o !== f) o.look = Math.sign(760 - o.x);
    setTimeout(() => { if (f) { f.accT = 1; this.hop(f, 60); } this.onCue('win'); }, 800);
    setTimeout(() => { if (f) { f.pose = 'cheer'; f.gift = { t: this.t }; } this.onCue('gift'); }, 1200);
    return new Promise(res => setTimeout(res, 3000));
  }

  // ---------------------------------------------------------------- envelope (voucher) reveal: the pictogram is the hero
  envImg(n) {
    let im = this.envImgs.get(n);
    if (!im) { im = new Image(); im.src = `./kuverts/${String(n).padStart(2, '0')}.png`; this.envImgs.set(n, im); }
    return im;
  }
  showEnvelope(e, { animate = true } = {}) {
    this.rv = null; this.lg = null;
    this.env = { ...e, t0: animate ? this.t : this.t - 10 };
    this.envImg(e.num);
    const f = this.figs.get(e.pid);
    for (const o of this.figs.values()) if (o !== f) { o.alphaT = 0; o.label = ''; }
    if (f) {
      f.zone = 'env'; f.alphaT = 1; f.greyT = 0; f.accT = 0; f.label = ''; f.look = -1; f.pose = 'envelope'; f.gift = null;
      if (animate) this.moveTo(f, 1440, FIELD.gy, 300, 'hop'); else { this.moveTo(f, 1440, FIELD.gy, 300, 'snap'); f.S = 300; f.alpha = 1; f.grey = 0; f.acc = 0; }
    }
  }
  clearEnv() { this.env = null; }
  drawEnvHero() {
    const e = this.env; if (!e) return;
    const g = this.g, im = this.envImg(e.num), T = this.t - e.t0;
    if (!im.complete || !im.naturalWidth) return;
    // fit into a box centred on the stage; it draws in from the top (a soft wipe) while fading up
    const bw = 620, bh = 500, cx = 900, cy = 470;
    const k = Math.min(bw / im.naturalWidth, bh / im.naturalHeight), w = im.naturalWidth * k, h = im.naturalHeight * k;
    const u = eio(seg(T, .25, 1.35)), a = eo(seg(T, .2, .9)), dy = 14 * (1 - eo(seg(T, .2, 1.1)));
    if (a <= 0) return;
    g.save(); g.globalAlpha = a;
    g.beginPath(); g.rect(cx - w / 2 - 20, cy - h / 2 - 20, w + 40, (h + 40) * u); g.clip();
    g.drawImage(im, cx - w / 2, cy - h / 2 + dy, w, h);
    g.restore();
  }
  // a paper envelope in ink, flap as a V
  drawEnvelope(cx, cy, s, lw = 5) {
    const g = this.g, w = s, h = s * .66;
    g.save(); g.lineCap = 'round'; g.lineJoin = 'round'; g.strokeStyle = C.ink; g.lineWidth = lw; g.fillStyle = C.paper;
    g.beginPath(); g.roundRect(cx - w / 2, cy - h / 2, w, h, s * .05); g.fill(); g.stroke();
    g.beginPath(); g.moveTo(cx - w / 2 + lw / 2, cy - h / 2 + lw / 2); g.lineTo(cx, cy + h * .08); g.lineTo(cx + w / 2 - lw / 2, cy - h / 2 + lw / 2); g.stroke();
    g.beginPath(); g.arc(cx, cy + h * .08, s * .07, 0, Math.PI * 2); g.fillStyle = C.sig; g.fill(); g.lineWidth = lw * .6; g.stroke();
    g.restore();
  }

  // ---------------------------------------------------------------- final: everyone holds hands, the accent runs through, hands go up
  final(list, { animate = true, x0 = 200, x1 = 1520 } = {}) {
    this.rv = null; this.lg = null;
    const ids = list.map(p => p.pid).filter(id => this.figs.has(id));
    const n = ids.length, sp = Math.min(190, (x1 - x0) / Math.max(1, n - 1));
    const S = clamp(sp * 2.1, 200, 290), start = n > 1 ? x0 + ((x1 - x0) - sp * (n - 1)) / 2 : 800;
    const T0 = animate ? this.t : this.t - 30;
    const clasp = ids.slice(1).map((_, k) => T0 + 1.25 + k * .09);
    const cEnd = clasp.length ? clasp[clasp.length - 1] : T0 + 1.2;
    const run0 = cEnd + .25, runStep = .07;
    this.fin = { ids, sp, S, t0: T0, clasp, run0, runStep, lift0: run0 + Math.max(1, ids.length - 1) * runStep + .15, cues: new Set() };
    if (!animate) { clasp.forEach((_, k) => this.fin.cues.add('c' + k)); this.fin.cues.add('run'); this.fin.cues.add('lift'); }
    ids.forEach((id, i) => {
      const f = this.figs.get(id);
      f.zone = 'final'; f.greyT = 0; f.accT = 0; f.pose = 'idle'; f.look = 0; f.label = ''; f.alphaT = 1; f.gift = f.gift || { t: T0 - 5 };
      if (!animate) { f.grey = 0; f.acc = 0; f.alpha = 1; }
      f.nameRow = sp < 150 ? i % 2 : 0; f.nameMax = sp < 150 ? sp * 2 - 18 : sp - 14;
      f.giftDX = i < n - 1 ? sp / 2 : Math.min(sp / 2, S * .3); f.finEnd = n > 1 && i === 0 ? 'L' : n > 1 && i === n - 1 ? 'R' : '';
      this.moveTo(f, start + i * sp, FIELD.gy, S, animate ? 'walk' : 'snap');
      if (animate && f.move) f.move.v = Math.max(700, Math.abs(f.x - f.tx) / .95);
    });
  }
  finalTick() {
    const fi = this.fin; if (!fi) return;
    const cue = (k, at, fn) => { if (this.t >= at && !fi.cues.has(k)) { fi.cues.add(k); fn(); } };
    fi.clasp.forEach((c, k) => cue('c' + k, c, () => this.onCue('clasp', k)));
    cue('run', fi.run0, () => this.onCue('run'));
    cue('lift', fi.lift0, () => this.onCue('lift'));
  }

  // ---------------------------------------------------------------- loop
  loop(now) {
    const dt = Math.min(.05, (now - this.last) / 1000); this.last = now; this.t += dt; this.dt = dt; this.frame++;
    const fp = this.fps; fp.n++; fp.t += dt; if (fp.t >= .5) { fp.v = fp.n / fp.t; fp.n = 0; fp.t = 0; }
    try {
      this.revealTick(); this.finalTick();
      for (const f of this.figs.values()) this.updateFig(f, dt);
      for (const [pid, f] of this.figs) if (f.dead && this.t - f.dead > .6) this.figs.delete(pid);
      this.draw();
    } finally { requestAnimationFrame(t => this.loop(t)); }
  }

  updateFig(f, dt) {
    const t = this.t;
    const k = 1 - Math.exp(-dt * 7);
    if (f.accT > .5 && f.acc < .05 && f.accAt == null) f.accAt = this.t;
    if (f.accT < .5) f.accAt = null;
    f.grey = lerp(f.grey, f.greyT, k); f.acc = lerp(f.acc, f.accT, 1 - Math.exp(-dt * 12));
    f.alpha = lerp(f.alpha, f.alphaT, 1 - Math.exp(-dt * 6));
    f.lookV = lerp(f.lookV, f.look, 1 - Math.exp(-dt * 5));
    let tg, stiff = 1;
    const mv = f.move;
    if (mv && t >= mv.t0) {
      if (mv.type === 'walk') {
        const d = f.tx - f.x, step = Math.sign(d) * Math.min(Math.abs(d), mv.v * dt);
        f.x += step; f.gy = lerp(f.gy, f.tgy, k); f.S = lerp(f.S, f.tS, 1 - Math.exp(-dt * 4));
        const m = f.pe.m;
        mv.ph += Math.abs(step) / (.64 * f.S * m.stride) * Math.PI * 2;
        tg = walkPose(mv.ph, m.stride, d >= 0 ? 1 : -1); stiff = 1.6;
        tg.hy -= .014 * m.bounce * Math.abs(Math.sin(mv.ph)); tg.lean += (d >= 0 ? 1 : -1) * .02 * (m.stride - 1) * 4; tg.head += m.tilt;
        if (f.gift && f.zone !== 'final') Object.assign(tg, HOLD);
        if (Math.abs(f.tx - f.x) < .5) { f.x = f.tx; f.gy = f.tgy; f.move = null; }
      } else {
        const u = clamp((t - mv.t0) / mv.dur), e = eio(u);
        f.x = lerp(mv.x0, f.tx, e); f.gy = lerp(mv.y0, f.tgy, e) - mv.h * Math.sin(Math.PI * u);
        f.S = lerp(f.S, f.tS, 1 - Math.exp(-dt * 8));
        tg = this.basePose(f, t); tg.lfy = tg.rfy = .05 * Math.sin(Math.PI * u); tg.hy -= .02 * Math.sin(Math.PI * u);
        if (f.pose !== 'cheer' && !f.gift) {
          const k2 = Math.sin(Math.PI * u), st = f.pe.m.hopArms, A = st === 'up' ? 2.3 : st === 'out' ? 1.25 : .35;
          tg.la = lerp(tg.la, -A, k2); tg.ra = lerp(tg.ra, A, k2);
          if (st === 'tuck') { tg.lfy = tg.rfy = .09 * k2; tg.lb = lerp(tg.lb, 1.4, k2); tg.rb = lerp(tg.rb, -1.4, k2); }
        }
        stiff = 1.3;
        if (u >= 1) { f.gy = f.tgy; f.move = null; f.landed = t; }
      }
    } else {
      if (mv && t < mv.t0 && mv.type === 'hop') { tg = this.basePose(f, t); const c = bell(t, mv.t0 - .16, mv.t0 + .02); tg.hy += .035 * c; tg.la -= .1 * c; tg.ra += .1 * c; }
      else tg = this.basePose(f, t);
      f.S = lerp(f.S, f.tS, 1 - Math.exp(-dt * 6));
      if (f.landed && t - f.landed < .25) tg.hy += .025 * bell(t, f.landed - .02, f.landed + .22);
    }
    f.rig.step(tg, dt, stiff);
  }
  // breathing and sway with this person's own tempo, amplitude, bounce and posture
  idleP(f, t) {
    const m = f.pe.m, tt = t * m.tempo, p = idle(f.seed, tt), r0 = rest();
    for (const k of ['hx', 'lean', 'head']) p[k] = r0[k] + (p[k] - r0[k]) * m.sway;
    p.hy += .007 * m.bounce * (.5 + .5 * Math.sin(tt * 2.3 + f.seed * 2));
    p.la -= m.armOut; p.ra += m.armOut; p.lean += m.lean; p.head += m.tilt;
    return p;
  }
  basePose(f, t) {
    let p;
    const m = f.pe.m;
    if (f.pose === 'think') { p = thinkPose(f.seed, t * m.tempo); p.lean += m.lean; }
    else if (f.pose === 'hand') {
      p = this.idleP(f, t);
      if (m.side > 0) Object.assign(p, { la: UP.la - .1, lb: UP.lb - .1 * Math.sin(t * 2 * m.tempo + f.seed), lean: -.025 + m.lean });
      else Object.assign(p, { ra: UP.ra + .1, rb: UP.rb + .1 * Math.sin(t * 2 * m.tempo + f.seed), lean: .025 + m.lean });
    }
    else if (f.pose === 'cheer') { p = cheerPose(this.idleP(f, t), f.pe, t * m.tempo, f.seed); }
    else if (f.pose === 'envelope') { p = this.idleP(f, t); Object.assign(p, { la: -.55, lb: 1.5, ra: .55, rb: -1.5 }); }
    else { p = this.idleP(f, t); if (f.gift && f.zone !== 'final') Object.assign(p, HOLD); }
    if (f.zone === 'final' && this.fin && t >= this.fin.lift0) { if (f.finEnd === 'L') Object.assign(p, { la: UP.la, lb: UP.lb, lean: -.015 }); if (f.finEnd === 'R') Object.assign(p, { ra: UP.ra, rb: UP.rb, lean: .015 }); }
    if (f.lookV) { p.head += .22 * f.lookV; p.lean += .05 * f.lookV; p.hx += .01 * f.lookV; }
    return p;
  }

  // ---------------------------------------------------------------- HUD type: slides up while fading in, leaves by fading
  hud(key, s, x, y, o = {}) {
    if (!s) return;
    let h = this.huds.get(key);
    if (!h || (h.s !== s && !o.live) || h.out) { h = { t0: this.t + (o.delay || 0), s }; this.huds.set(key, h); }
    Object.assign(h, { s, x, y, o, seen: this.frame });
    this.drawHud(h, 1);
  }
  drawHud(h, k) {
    const u = seg(this.t, h.t0, h.t0 + .42), a = eo(u) * k, dy = (h.o.dy ?? 16) * (1 - eo(u));
    if (a <= 0) return;
    if (h.o.draw) h.o.draw(h.x, h.y + dy, a);
    else text(this.g, h.s, h.x, h.y + dy, { ...h.o, a: (h.o.a ?? 1) * a });
  }
  flushHuds() {
    for (const [key, h] of this.huds) {
      if (h.seen === this.frame) continue;
      if (!h.out) h.out = this.t;
      const k = 1 - seg(this.t, h.out, h.out + .3);
      if (k <= 0) { this.huds.delete(key); continue; }
      this.drawHud(h, k);
    }
  }
  wrap(s, maxW, o) {
    const words = String(s).split(/\s+/), lines = []; let line = '';
    for (const w of words) { const tr = line ? line + ' ' + w : w; if (measure(this.g, tr, o) > maxW && line) { lines.push(line); line = w; } else line = tr; }
    if (line) lines.push(line);
    return lines;
  }
  ellipsize(s, maxW, o) {
    if (measure(this.g, s, o) <= maxW) return s;
    let t = s; while (t.length > 1 && measure(this.g, t + '…', o) > maxW) t = t.slice(0, -1);
    return t.trimEnd() + '…';
  }

  // ---------------------------------------------------------------- drawing
  draw() {
    const g = this.g;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = C.paper; g.fillRect(0, 0, this.cv.width, this.cv.height);
    g.setTransform(this.k, 0, 0, this.k, this.ox, this.oy);
    g.drawImage(this.paper, 0, 0);
    const sc = this.scene;
    if (!this.still) this.drawGarland();
    this.drawSnow(sc.kind === 'final' || this.still ? 1 : sc.kind === 'lobby' ? .7 : sc.kind === 'env' ? .12 : .3);
    // the snowman steps back while the number line or the envelope needs the room
    this.snowA = (this.snowA ?? 1) + ((this.rv || this.env ? 0 : 1) - (this.snowA ?? 1)) * Math.min(1, (this.dt || .016) * 4);
    if (this.snowA > .02) { this.g.save(); this.g.globalAlpha = this.snowA; this.drawSnowman(); this.g.restore(); }
    this.drawTree();
    this.drawGround();
    if (this.rv) this.drawAxisBack();
    this.drawEnvHero();
    this.drawFigures();
    if (this.rv) this.drawAxisFront();
    if (!this.still) this.drawText();
    this.flushHuds();
  }

  drawGround() {
    const g = this.g;
    g.save(); g.lineCap = 'round'; g.strokeStyle = C.tint; g.lineWidth = 7;
    // the ground line under the field and the tree; in the reveal the number line takes over the field part
    g.beginPath(); g.moveTo(this.rv ? this.treeLayout(this.treeCount ?? 0).left - 20 : FIELD.x0 - 40, FIELD.gy + 26); g.lineTo(1890, FIELD.gy + 26); g.stroke();
    g.restore();
  }

  drawTree() {
    const g = this.g, { x, gy, h, w } = TREE;
    g.save(); g.lineCap = 'round'; g.lineJoin = 'round'; g.strokeStyle = C.ink; g.lineWidth = 7;
    g.beginPath(); g.moveTo(x, gy + 2); g.lineTo(x, gy - 46); g.stroke();
    // three tiers as one closed outline with the one pale fill
    const tiers = [[gy - 40, w / 2], [gy - 135, w * .38], [gy - 230, w * .26]];
    const P = [[x, gy - h]];
    for (let i = tiers.length - 1; i >= 0; i--) { const [by, hw] = tiers[i]; P.push([x + hw, by]); if (i > 0) P.push([x + tiers[i - 1][1] * .45, by]); }
    const poly = P.concat(P.slice(1).map(([px, py]) => [2 * x - px, py]).reverse());
    g.beginPath(); poly.forEach(([px, py], i) => i ? g.lineTo(px, py) : g.moveTo(px, py)); g.closePath();
    g.fillStyle = C.fill2; g.fill(); g.stroke();
    // garland: a sagging hose per tier, with nodes like the system line
    const gl = [[gy - 72, w * .40], [gy - 165, w * .29], [gy - 258, w * .17]];
    g.lineWidth = 4; g.strokeStyle = C.mute;
    for (const [yy, hw] of gl) { g.beginPath(); g.moveTo(x - hw, yy - 10); g.quadraticCurveTo(x, yy + 26, x + hw, yy - 10); g.stroke(); }
    [[-.55, 0], [0, 0], [.55, 0], [-.45, 1], [.45, 1], [0, 2]].forEach(([u, ti], i) => {
      const [yy, hw] = gl[ti], px = x + u * hw, py = yy - 10 + (1 - u * u) * 18;
      g.beginPath(); g.arc(px, py, 10, 0, Math.PI * 2); g.fillStyle = [BLUE, GREEN, TEAL][i % 3]; g.fill(); g.lineWidth = 4; g.strokeStyle = C.ink; g.stroke();
    });
    const sy = gy - h - 6, r1 = 24, r2 = 10;
    g.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? r2 : r1; const px = x + Math.cos(a) * r, py = sy + Math.sin(a) * r; i ? g.lineTo(px, py) : g.moveTo(px, py); }
    g.closePath(); g.fillStyle = GOLD; g.fill(); g.lineWidth = 5; g.strokeStyle = C.ink; g.stroke();
    g.restore();
    // the pile under the tree: one box per gift still to give, stacked as a small pyramid
    const n = Math.min(this.pile, 15), bs = 33; let i = 0;
    for (let row = 0, per = 6; i < n && per > 0; row++, per--) {
      const cnt = Math.min(per, n - i);
      for (let c = 0; c < cnt; c++, i++) this.drawGift(x - (cnt - 1) * 19 + c * 38, gy + 2 - row * 31 - bs * .45, bs, 1, i * 3 + row, 3.5);
    }
  }
  drawGift(cx, cy, s, a = 1, ci = 0, lw = 5) {
    if (a <= 0) return;
    const g = this.g, h = s / 2, [box, rib] = GIFTS[((ci | 0) % GIFTS.length + GIFTS.length) % GIFTS.length];
    g.save(); g.lineCap = 'round'; g.lineJoin = 'round';
    g.translate(cx, cy); const k = clamp(a, .01, 1.3); g.scale(k, k);
    // coloured box, a ribbon band in a contrasting colour (ink-edged), bow loops, all with the ink outline
    g.fillStyle = box; g.strokeStyle = C.ink; g.lineWidth = lw;
    g.beginPath(); g.roundRect(-h, -h * .8, s, s * .9, s * .06); g.fill();
    const rw = Math.max(lw * 1.2, s * .17);
    g.fillStyle = rib; g.fillRect(-rw / 2, -h * .8, rw, s * .9); g.fillRect(-h, -h * .1 - rw / 2, s, rw);
    g.lineWidth = Math.max(1.5, lw * .45);
    g.beginPath(); g.moveTo(-rw / 2, -h * .8); g.lineTo(-rw / 2, h * .1); g.moveTo(rw / 2, -h * .8); g.lineTo(rw / 2, h * .1); g.stroke();
    g.lineWidth = lw;
    g.beginPath(); g.roundRect(-h, -h * .8, s, s * .9, s * .06); g.stroke();
    g.fillStyle = rib;
    g.beginPath(); g.ellipse(-s * .15, -h * .8 - s * .1, s * .15, s * .09, -.5, 0, Math.PI * 2); g.fill(); g.stroke();
    g.beginPath(); g.ellipse(s * .15, -h * .8 - s * .1, s * .15, s * .09, .5, 0, Math.PI * 2); g.fill(); g.stroke();
    g.restore();
  }
  // a five-pointed gold star with an ink outline (winners)
  drawStar(x, y, r, rot = 0) {
    if (r < .5) return;
    const g = this.g;
    g.save(); g.translate(x, y); g.rotate(.12 * Math.sin(rot * 2.2));
    g.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r * .45 : r; i ? g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr) : g.moveTo(Math.cos(a) * rr, Math.sin(a) * rr); }
    g.closePath(); g.fillStyle = GOLD; g.fill(); g.lineJoin = 'round'; g.lineWidth = Math.max(2.5, r * .2); g.strokeStyle = C.ink; g.stroke();
    g.restore();
  }
  // a gold highlighter band behind a text (winner names and values): ink text stays readable
  highlight(s, x, y, o, a = 1) {
    const w = measure(this.g, s, o), sz = o.size, x0 = o.align === 'center' ? x - w / 2 : x;
    this.g.save(); this.g.globalAlpha *= a; this.g.fillStyle = GOLD;
    this.g.beginPath(); this.g.roundRect(x0 - 10, y - sz * .82, w + 20, sz * 1.08, sz * .3); this.g.fill(); this.g.restore();
  }

  // ---------------------------------------------------------------- figures + names + labels
  drawFigures() {
    const g = this.g, t = this.t;
    const chain = this.fin ? this.drawChain() : null;
    for (const f of this.figs.values()) {
      if (f.alpha < .02 || t < f.born) continue;
      const col = mix(C.ink, C.mute, f.grey), fill = C.paper;
      const red = mix(RED, C.tint, f.grey * .6);
      g.save(); g.globalAlpha = f.alpha;
      const ch = chain?.get(f.pid) || {};
      const fo = { x: f.x, gy: f.gy, S: f.S * f.pe.hS, geo: f.pe.geo, headW: f.pe.headW, noL: ch.noL, noR: ch.noR };
      // winners: a thick gold glow behind the ink lines (the head stays paper, so red hats stay readable)
      if (f.acc > .02) { g.save(); g.globalAlpha *= f.acc; figure(g, { ...fo, col: GOLD, fill: GOLD, lwk: 3.3 }, f.rig.p); g.restore(); }
      const j = figure(g, { ...fo, col, fill }, f.rig.p);
      f.j = j;
      if (f.pe.scarf) drawScarf(g, j, col, j.lw, mix(f.pe.scarfC, C.tint, f.grey * .6));
      drawHead(g, j, f.pe, col, j.lw, red);
      if (f.acc > .02) this.drawStar(j.Hd[0], j.Hd[1] - j.hr * 2.5 - 14, 24 * popS(t - (f.accAt ?? t - 5), 16, .45) * f.acc, t * .8 + f.seed);
      if (f.pose === 'envelope') {
        const s = f.S * .26, hx = (j.aL[1][0] + j.aR[1][0]) / 2, hy = (j.aL[1][1] + j.aR[1][1]) / 2;
        this.drawEnvelope(hx, hy, s, Math.max(3.5, lineW(f.S) * .8));
      }
      if (f.gift) {
        const a = popS(t - f.gift.t, 15, .45), lw = Math.max(3.5, lineW(f.S) * .8);
        const walking = f.move && f.move.type === 'walk' && this.t >= f.move.t0;
        const gc = f.pe.gift;
        if (f.zone === 'final') { const s = f.S * .17; this.drawGift(f.x + (f.giftDX ?? f.S * .3), f.gy - s * .45, s, a, gc, lw); }
        else if (f.pose === 'cheer' && !walking) { const s = f.S * .2; this.drawGift(f.x + f.S * .27, f.gy - s * .45, s, a, gc, lw); }
        else {
          const s = f.S * .24, hx = (j.aL[1][0] + j.aR[1][0]) / 2, hy = (j.aL[1][1] + j.aR[1][1]) / 2;
          this.drawGift(hx, hy + s * .05, s, a, gc, lw);
        }
      }
      g.restore();
      this.drawName(f);
    }
  }
  drawName(f) {
    if (f.alpha < .05 || this.t < f.born || !f.name) return;
    if (!['field', 'reveal', 'final', 'last'].includes(f.zone)) return;
    const rev = f.zone === 'reveal' && this.rv;
    const o = { size: rev ? 22 : 24, w: 500, track: 2 };
    const max = rev ? (this.rv.nameRows ? 2 * this.rv.gapMin - 16 : this.rv.gapMin - 12) : f.nameMax;
    const s = this.ellipsize(f.name.toUpperCase(), max, o);
    const y = rev ? REV_GY + 38 + f.nameRow * 28 : f.gy + 68 + f.nameRow * 32;
    const col = f.grey > .5 && f.acc < .5 ? C.mute : C.ink;
    if (f.acc > .5) this.highlight(s, f.x, y, { ...o, align: 'center' }, f.alpha * Math.min(1, (f.acc - .5) * 2));
    text(this.g, s, f.x, y, { ...o, col, align: 'center', a: f.alpha });
    if (f.label && rev && f.j) {
      const a = eo(seg(this.t, f.labelT, f.labelT + .35));
      const i = this.rv.ids.indexOf(f.pid), top = REV_GY - 1.14 * f.S - 18 - (this.rv.lrow[i] ? 34 : 0);
      const lo = { size: 26, w: 600, align: 'center' };
      if (f.labelAcc && f.acc > .5) this.highlight(f.label, f.x, top + 10 * (1 - a), lo, a * f.alpha);
      text(this.g, f.label, f.x, top + 10 * (1 - a), { ...lo, col: C.ink, a: a * f.alpha });
    }
  }

  // the final chain: links between neighbours, the accent run, the lift wave
  drawChain() {
    const fi = this.fin, g = this.g, t = this.t, out = new Map();
    const F = fi.ids.map(id => this.figs.get(id));
    F.forEach(f => { if (f) f.j = joints({ x: f.x, gy: f.gy, S: f.S * f.pe.hS, geo: f.pe.geo }, f.rig.p); });
    const links = [];
    for (let k = 0; k < F.length - 1; k++) {
      const A = F[k], B = F[k + 1], c = fi.clasp[k];
      if (!A || !B || t < c - .3) continue;
      const lift = popS(t - (fi.lift0 + k * .06), 19, .5);
      const geo = linkGeo(A.j, B.j, t, c, lerp(.17, -.085, lift));
      out.set(A.pid, { ...(out.get(A.pid) || {}), noR: true }); out.set(B.pid, { ...(out.get(B.pid) || {}), noL: true });
      links.push([k, geo, A, B]);
    }
    g.save(); g.lineCap = 'round'; g.lineJoin = 'round';
    for (const [, geo, A, B] of links) {
      g.strokeStyle = C.ink; g.lineWidth = lineW(A.S);
      g.beginPath(); g.moveTo(geo.Si[0], geo.Si[1]); g.quadraticCurveTo(geo.Qi[0], geo.Qi[1], geo.hi[0], geo.hi[1]); g.stroke();
      g.lineWidth = lineW(B.S);
      g.beginPath(); g.moveTo(geo.hj[0], geo.hj[1]); g.quadraticCurveTo(geo.Qj[0], geo.Qj[1], geo.Sj[0], geo.Sj[1]); g.stroke();
    }
    for (const [k, geo, A] of links) {
      if (!geo.joined) continue;
      const u = seg(t, fi.run0 + k * fi.runStep, fi.run0 + (k + 1) * fi.runStep); if (u <= 0) continue;
      const pts = pathOf(geo); g.strokeStyle = C.sig; g.lineWidth = lineW(A.S) + .6;
      strokePoly(g, pts, u * polyLen(pts));
    }
    g.restore();
    return out;
  }

  // ---------------------------------------------------------------- number line
  drawAxisBack() {
    const rv = this.rv, g = this.g, T = this.t - rv.t0, { sc } = rv, y = AXIS.y;
    const d = eio(seg(T, 0, .5));
    g.save(); g.lineCap = 'round'; g.strokeStyle = C.tint; g.lineWidth = 7;
    if (d > 0) { g.beginPath(); g.moveTo(AXIS.x0 - 30, y); g.lineTo(lerp(AXIS.x0 - 30, rv.ax1 + 40, d), y); g.stroke(); }
    const px = this.pointerX();
    sc.ticks.forEach((v, i) => {
      const x = sc.x(v), a = eo(seg(T, .2 + i * .04, .5 + i * .04));
      if (a <= 0) return;
      g.strokeStyle = C.tint; g.lineWidth = 4; g.beginPath(); g.moveTo(x, y + 12); g.lineTo(x, y + 24); g.stroke();
      const near = px == null ? 1 : clamp((Math.abs(px - x) - 90) / 60);
      text(g, fmt(v), x, y + 54, { size: 22, w: 500, col: C.mute, align: 'center', a: a * near });
    });
    if (sc.cap !== Infinity) arrowHead(g, rv.ax1 + 56, y, 0, 16, C.tint, 6);
    rv.ids.forEach((id, i) => {
      const f = this.figs.get(id); if (!f || f.zone !== 'reveal') return;
      const a = eo(seg(T, .7 + i * .06, 1.0 + i * .06)); if (a <= 0) return;
      const x = rv.vx[i], fy = rv.cy;
      g.save(); g.globalAlpha = a; g.strokeStyle = C.tint; g.lineWidth = 4;
      g.beginPath(); g.moveTo(f.tx, fy); g.lineTo(x, y - 14); g.stroke();
      g.beginPath(); g.arc(x, y, 9.5, 0, Math.PI * 2); g.fillStyle = C.tint; g.fill();
      g.beginPath(); g.arc(x, y, 4.5, 0, Math.PI * 2); g.fillStyle = C.paper; g.fill();
      g.restore();
    });
    g.restore();
  }
  pointerX() {
    const rv = this.rv; if (!rv) return null;
    const T = this.t - rv.t0, u = seg(T, 1.55, 3.55); if (u <= 0) return null;
    return lerp(AXIS.x0 - 30, rv.ax, 1 - Math.pow(1 - u, 3));
  }
  drawAxisFront() {
    const rv = this.rv, g = this.g, T = this.t - rv.t0, y = AXIS.y, { sc, r } = rv;
    const px = this.pointerX(); if (px == null) return;
    const u = seg(T, 1.55, 3.55), landed = T >= 3.55;
    g.save(); g.lineCap = 'round'; g.lineJoin = 'round'; g.strokeStyle = C.sig; g.lineWidth = 7;
    // the red runs along the line in front of the pointer, like liquid in a tube; after landing it drains into the answer
    const tail = landed ? lerp(Math.max(AXIS.x0 - 30, rv.ax - 220), rv.ax, ss(seg(T, 3.55, 3.85))) : Math.max(AXIS.x0 - 30, px - 220);
    if (px - tail > 1) { g.beginPath(); g.moveTo(tail, y); g.lineTo(px, y); g.stroke(); }
    // from the answer to the winners: along the line, then up their connectors
    if (T >= 3.75) {
      const v = seg(T, 3.75, 4.2);
      rv.ids.forEach((id, i) => {
        if (!rv.win.has(id)) return;
        const f = this.figs.get(id); if (!f) return;
        const wx = rv.vx[i], fy = rv.cy;
        const pts = [[rv.ax, y], [wx, y], [f.tx, fy]].filter((p, k, a) => k === 0 || Math.hypot(p[0] - a[k - 1][0], p[1] - a[k - 1][1]) > .5);
        if (pts.length > 1) { g.strokeStyle = C.ink; g.lineWidth = 11; strokePoly(g, pts, v * polyLen(pts)); g.strokeStyle = GOLD; g.lineWidth = 6; strokePoly(g, pts, v * polyLen(pts)); }
        if (v >= 1) { g.beginPath(); g.arc(wx, y, 12, 0, Math.PI * 2); g.fillStyle = GOLD; g.fill(); g.lineWidth = 3.5; g.strokeStyle = C.ink; g.stroke(); }
      });
    }
    g.strokeStyle = C.sig;
    // the pointer: a hand-drawn arrow from below, the value counting with it
    const pop = landed ? 1 + .3 * bell(T, 3.55, 3.85) : 1;
    g.lineWidth = 6;
    g.beginPath(); g.moveTo(px, y + 20); g.lineTo(px, y + 62); g.stroke();
    arrowHead(g, px, y + 20, -Math.PI / 2, 18 * pop, C.sig, 6);
    const val = landed ? r.answer : lerp(sc.min, r.answer, 1 - Math.pow(1 - u, 3));
    const shown = landed ? fmt(r.answer) : fmt(roundLike(val, r.answer));
    const tw = measure(g, shown, { size: 44, w: 600 }), cx = clamp(px, AXIS.x0 - 30 + tw / 2, 1880 - tw / 2);
    g.fillStyle = C.paper; g.fillRect(cx - tw / 2 - 14, y + 66, tw + 28, 56);
    text(g, shown, cx, y + 110, { size: 44, w: 600, col: C.sig, align: 'center' });
    if (landed) { const a = popS(T - 3.55, 18, .4); g.beginPath(); g.arc(rv.ax, y, 13 * a, 0, Math.PI * 2); g.fillStyle = C.sig; g.fill(); }
    g.restore();
  }

  // ---------------------------------------------------------------- type per scene (left-aligned on the 124 px margin)
  kicker(key, s, y = 54) {
    const g = this.g;
    this.hud('logo', 'logo', M, y - 27, { dy: 10, draw: (x, yy, a) => { g.save(); g.globalAlpha *= a; drawLogoSketch(g, x - 6, yy - 14, 50); g.restore(); } });
    this.hud(key, s, M + 64, y, { size: 22, w: 500, col: C.mute, track: 3, dy: 10 });
  }
  drawText() {
    const sc = this.scene, g = this.g;
    if (sc.kind === 'lobby') {
      this.kicker('k-lobby', 'BERUFSBILDNER.CH   ·   WEIHNACHTEN 2026');
      this.hud('l-t1', 'Weihnachts-Schätzen', M - 5, 238, { size: 108, w: 600, track: -2.5 });
      this.hud('l-t2', 'Wer am nächsten liegt, bekommt ein Geschenk.', M, 304, { size: 38, w: 400, col: C.mute, delay: .12 });
      this.hud('l-k', 'RAUMCODE', M, 378, { size: 22, w: 500, col: C.mute, track: 3, delay: .2 });
      this.hud('l-code', sc.code, M - 4, 488, { size: 124, w: 600, col: C.sig, track: 8, delay: .25 });
      const cw = measure(g, sc.code, { size: 124, w: 600, track: 8 });
      this.hud('l-how', 'QR-Code scannen, Namen eingeben, fertig.', M + cw + 40, 436, { size: 32, w: 400, col: C.ink, delay: .3 });
      this.hud('l-url', sc.url, M + cw + 40, 480, { size: 24, w: 400, col: C.mute, delay: .35 });
      this.hud('l-count', sc.count, M + cw + 40, 524, { size: 30, w: 600, col: C.ink, live: true, delay: .4 });
      this.hud('l-qr', 'qr', 1480, 128, { dy: 20, delay: .2, draw: (x, y, a) => this.drawQr(x, y, 350, a) });
    } else if (sc.kind === 'input' || sc.kind === 'closed') {
      this.kicker('k-in' + sc.round, `RUNDE ${sc.round}   ·   SCHÄTZFRAGE`);
      const o = { size: sc.qSize, w: 600, track: -1.5 }, lines = this.wrap(sc.q.text, 1240, o);
      lines.forEach((l, i) => this.hud(`q${i}-${sc.q.text}`, l, M - 3, 206 + i * sc.qSize * 1.12, { ...o, delay: .08 * i }));
      const yb = 206 + (lines.length - 1) * sc.qSize * 1.12 + 62;
      const unit = sc.q.unit ? `Antwort in ${sc.q.unit}` : 'Antwort als Zahl';
      this.hud('unit-' + sc.q.text, unit, M, yb, { size: 30, w: 400, col: C.mute, delay: .25 });
      const cnt = sc.kind === 'closed' ? `Eingabe geschlossen  ·  ${sc.guessed} von ${sc.total} haben geschätzt` : `${sc.guessed} von ${sc.total} haben geschätzt`;
      this.hud('count-' + sc.kind, cnt, M, yb + 48, { size: 30, w: 500, col: sc.kind === 'closed' ? C.sig : C.ink, live: true, delay: .3 });
      this.smallQr();
    } else if (sc.kind === 'reveal') {
      this.kicker('k-rv' + sc.round, `RUNDE ${sc.round}   ·   AUFLÖSUNG`);
      // long questions get a smaller size instead of being cut after three lines
      let o = { size: 46, w: 600, track: -1 }, lines = this.wrap(sc.q.text, 960, o);
      while (lines.length > 3 && o.size > 32) { o = { ...o, size: o.size - 2 }; lines = this.wrap(sc.q.text, 960, o); }
      lines.forEach((l, i) => this.hud(`rq${i}-${sc.q.text}`, l, M - 2, 196 + i * o.size * 1.17, { ...o, delay: .05 * i }));
      const rv = this.rv;
      if (rv && rv.cues.has('text')) {
        const r = rv.r, u = r.unit ? ' ' + r.unit : '', X = 1190;
        this.hud('rs-k' + r.round, 'LÖSUNG', X, 140, { size: 22, w: 500, col: C.mute, track: 3 });
        const uw = u ? measure(g, r.unit, { size: 34, w: 500 }) + 14 : 0;
        const as = Math.min(92, 92 * (1870 - X - uw) / Math.max(1, measure(g, fmt(r.answer), { size: 92, w: 600, track: -2 })));
        this.hud('rs-a' + r.round, fmt(r.answer), X - 4, 222, { size: as, w: 600, col: C.sig, track: -2, delay: .05 });
        const aw = measure(g, fmt(r.answer), { size: as, w: 600, track: -2 });
        if (u) this.hud('rs-u' + r.round, r.unit, X + aw + 14, 222, { size: 34, w: 500, col: C.sig, delay: .1 });
        const lbl = r.winners.length > 1 ? 'AM NÄCHSTEN  ·  GLEICHSTAND' : 'AM NÄCHSTEN';
        this.hud('rs-wk' + r.round, lbl, X, 290, { size: 22, w: 500, col: C.mute, track: 3, delay: .15 });
        // all winners stay readable: shrink before cutting (ties with long names)
        let ws = 48, wl = this.wrap(sc.winners, 660, { size: ws, w: 600 });
        while (wl.length > 2 && ws > 34) { ws -= 2; wl = this.wrap(sc.winners, 660, { size: ws, w: 600 }); }
        wl = wl.slice(0, 3); const wlh = ws * 1.12;
        wl.forEach((l, i) => this.hud(`rs-w${i}-` + r.round, l, X - 2, 346 + i * wlh, { size: ws, w: 600, col: C.ink, delay: .2 + .05 * i }));
        const dev = r.dev === 0 ? 'Exakt getroffen!' : `Abweichung ${fmt(r.dev)}${u}`;
        this.hud('rs-d' + r.round, dev, X, 346 + (wl.length - 1) * wlh + 54, { size: 30, w: 400, col: C.mute, delay: .3 });
      }
    } else if (sc.kind === 'env' && this.env) {
      const e = this.env, nn = 'Nº ' + String(e.num).padStart(2, '0');
      this.kicker('k-env' + e.round, e.last ? 'LETZTES GESCHENK   ·   UMSCHLAG' : `RUNDE ${e.round}   ·   UMSCHLAG`);
      const ho = { size: 64, w: 600, track: -1.5 };
      const nm = this.ellipsize(e.name, 1180 - measure(g, ' öffnet ' + nn, ho), ho);
      this.hud('env-h' + e.pid + e.num, `${nm} öffnet ${nn}`, M - 3, 196, { ...ho, delay: .1 });
      this.hud('env-n' + e.pid + e.num, nn, 900, 872, { size: 132, w: 600, track: -2, align: 'center', delay: 1.0, dy: 20 });
    } else if (sc.kind === 'last') {
      this.kicker('k-last', 'LETZTES GESCHENK');
      if (this.lg && this.t - this.lg.t0 > .8) {
        this.hud('lg-n', this.lg.name, M - 5, 250, { size: 108, w: 600, col: C.sig, track: -2.5 });
        this.hud('lg-t', 'bekommt das letzte Geschenk.', M, 318, { size: 40, w: 400, col: C.ink, delay: .1 });
      }
    } else if (sc.kind === 'final') {
      this.kicker('k-fin', 'BERUFSBILDNER.CH   ·   WEIHNACHTEN 2026');
      const w1 = measure(g, 'Frohe ', { size: 108, w: 600, track: -2.5 });
      this.hud('f-1', 'Frohe ', M - 5, 238, { size: 108, w: 600, track: -2.5 });
      this.hud('f-2', 'Weihnachten!', M - 5 + w1, 238, { size: 108, w: 600, track: -2.5, col: C.sig, delay: .1 });
      // one row per person (a tie gives two rows under one round label), in as many columns as needed so nothing is cut
      const rowsAll = [];
      (sc.list || []).forEach(e => (e.people || [{ name: e.names, env: null }]).forEach((p, k) => rowsAll.push({ label: k ? '' : e.label, ...p })));
      // the list must stay above the heads of the hand-in-hand chain (about y 620)
      const n = rowsAll.length, top = 352, bottom = 584;
      let lh = 48, maxRows = Math.floor((bottom - top) / lh) + 1;
      if (n > maxRows * 2) { lh = 38; maxRows = Math.floor((bottom - top) / lh) + 1; }
      const base = lh < 44 ? 27 : 30;
      const cols = Math.max(1, Math.ceil(n / maxRows)), rows = Math.ceil(n / cols), colW = (1810 - M) / cols;
      const labW = 118, envW = 128, nameMax = colW - labW - envW - 24;
      this.hud('f-k', 'DIE GESCHENKE DES ABENDS', M, 302, { size: 22, w: 500, col: C.mute, track: 3, delay: .2 });
      rowsAll.forEach((r, i) => {
        const c = Math.floor(i / rows), rI = i % rows, x = M + c * colW, y = top + rI * lh, key = i + r.name + (r.env || '');
        if (r.label) this.hud('f-l' + key, r.label.toUpperCase(), x, y, { size: 19, w: 500, col: C.mute, track: 2, delay: .3 + i * .04 });
        // shrink long names before shortening them
        let size = base; while (size > 22 && measure(g, r.name, { size, w: 500 }) > nameMax) size -= 1;
        const nm = this.ellipsize(r.name, nameMax, { size, w: 500 });
        this.hud('f-n' + key, nm, x + labW, y + 2, { size, w: 500, col: C.ink, delay: .32 + i * .04 });
        if (r.env) {
          const x1 = x + labW + measure(g, nm, { size, w: 500 }) + 16, no = 'Nº ' + String(r.env).padStart(2, '0');
          this.hud('f-no' + key, no, x1, y + 2, { size: 24, w: 500, col: C.mute, delay: .38 + i * .04 });
          const x2 = x1 + measure(g, no, { size: 24, w: 500 }) + 10;
          this.hud('f-e' + key, 'e', x2, y + 2, { delay: .4 + i * .04, dy: 10, draw: (xx, yy, a) => {
            const im = this.envImg(r.env); if (!im.complete || !im.naturalWidth) return;
            // small, so the thin ink lines are thickened by drawing the image a few times with tiny offsets
            const s = 40, kk = Math.min(s / im.naturalWidth, s / im.naturalHeight), w = im.naturalWidth * kk, h = im.naturalHeight * kk;
            const px = xx + (s - w) / 2, py = yy - 32 + (s - h) / 2;
            g.save(); g.globalAlpha *= a;
            for (const [ox, oy] of [[0, 0], [.8, 0], [-.8, 0], [0, .8], [0, -.8]]) g.drawImage(im, px + ox, py + oy, w, h);
            g.restore();
          } });
        }
      });
    }
  }
  smallQr() {
    if (!this.scene.code) return;
    const s = 176, x = 1880 - s, y = 126;
    this.hud('sqr', 'qr', x, y, { dy: 12, draw: (xx, yy, a) => this.drawQr(xx, yy, s, a) });
    this.hud('sqr-c', `Raum ${this.scene.code}`, x + s, y + s + 34, { size: 24, w: 500, col: C.mute, align: 'right', track: 1 });
  }

  // ---------------------------------------------------------------- snow: ink flakes (six-armed asterisks) and dots, a phase per flake
  makeSnow() { const r = mulberry(7); return Array.from({ length: 64 }, (_, i) => ({ x: r() * W, y: r() * H, v: 16 + r() * 24, a: r() * 6.28, s: 2.5 + r() * 3.5, flake: i % 3 !== 2, rot: r() * 6.28, spin: (r() - .5) * .8 })); }
  drawSnow(k) {
    const g = this.g, t = this.t;
    g.save(); g.lineCap = 'round';
    // fall across the whole window, including letterbox margins above/below or left/right of the 16:9 stage
    const y0 = -this.oy / this.k, x0 = -this.ox / this.k, vh = this.cv.height / this.k, vw = this.cv.width / this.k;
    const n = Math.round(this.snow.length * k * Math.max(1, (vw * vh) / (W * H)));
    for (let i = 0; i < n; i++) {
      const f = this.snow[i % this.snow.length], wrap = Math.floor(i / this.snow.length);
      const y = y0 + (f.y / H * vh + wrap * 137 + t * f.v) % (vh + 40) - 20, x = x0 + ((f.x / W * vw + wrap * 211) % vw) + Math.sin(t * .6 + f.a) * 14;
      if (f.flake) {
        const R = 5 + f.s * 1.6, a0 = f.rot + t * f.spin;
        g.strokeStyle = C.mute; g.globalAlpha = .55; g.lineWidth = 2.2;
        g.beginPath();
        for (let i = 0; i < 6; i++) {
          const a = a0 + i * Math.PI / 3, c = Math.cos(a), sn = Math.sin(a);
          g.moveTo(x, y); g.lineTo(x + c * R, y + sn * R);
          // a small V near the tip of every other arm
          if (i % 2 === 0) { const bx = x + c * R * .6, by = y + sn * R * .6, b = R * .3; g.moveTo(bx + Math.cos(a + 2.4) * b, by + Math.sin(a + 2.4) * b); g.lineTo(bx, by); g.lineTo(bx + Math.cos(a - 2.4) * b, by + Math.sin(a - 2.4) * b); }
        }
        g.stroke();
      } else { g.globalAlpha = 1; g.fillStyle = C.tint; g.beginPath(); g.arc(x, y, f.s, 0, Math.PI * 2); g.fill(); }
    }
    g.restore();
  }

  // ---------------------------------------------------------------- garland across the top: a sagging hose between pins, bulbs as nodes
  drawGarland() {
    const g = this.g, t = this.t, pins = [-30, 470, 980, 1480, 1950];
    g.save(); g.lineCap = 'round'; g.lineJoin = 'round';
    for (let i = 0; i < pins.length - 1; i++) {
      const x0 = pins[i], x1 = pins[i + 1], y0 = 80, sag = 16 + 2.5 * Math.sin(t * .9 + i * 1.7);
      const cx = (x0 + x1) / 2, cy = y0 + sag * 2;
      g.strokeStyle = C.mute; g.lineWidth = 4;
      g.beginPath(); g.moveTo(x0, y0); g.quadraticCurveTo(cx, cy, x1, y0); g.stroke();
      for (let k = 1; k < 8; k++) {
        const u = k / 8, px = (1 - u) * (1 - u) * x0 + 2 * u * (1 - u) * cx + u * u * x1, py = (1 - u) * (1 - u) * y0 + 2 * u * (1 - u) * cy + u * u * y0;
        // every bulb breathes on its own: own tempo and phase, eased so it glows softly rather than blinks
        const id = i * 8 + k, sp = .3 + .45 * ((id * 0.618) % 1), ph = id * 2.399;
        const b = .5 + .5 * Math.sin(t * sp * Math.PI + ph), lum = b * b * (3 - 2 * b);
        const colr = BULBS[id % BULBS.length], by = py + 15;
        if (lum > .05) {
          const gr = g.createRadialGradient(px, by, 2, px, by, 30);
          gr.addColorStop(0, colr); gr.addColorStop(1, 'rgba(245,236,214,0)');
          g.globalAlpha = .45 * lum; g.fillStyle = gr; g.beginPath(); g.arc(px, by, 30, 0, Math.PI * 2); g.fill(); g.globalAlpha = 1;
        }
        g.strokeStyle = C.ink; g.lineWidth = 3.5;
        g.beginPath(); g.moveTo(px, py); g.lineTo(px, py + 6); g.stroke();
        g.beginPath(); g.ellipse(px, by, 7.5, 10, 0, 0, Math.PI * 2);
        g.fillStyle = mix(C.fill2, colr, .42 + .58 * lum); g.fill(); g.stroke();
      }
    }
    g.restore();
  }

  // ---------------------------------------------------------------- left edge: a small fir and a snowman in ink, one pale fill
  drawSnowman() {
    const g = this.g, t = this.t, gy = FIELD.gy + 22;
    g.save(); g.lineCap = 'round'; g.lineJoin = 'round'; g.strokeStyle = C.ink; g.lineWidth = 5;
    // small fir, partly behind the snowman
    const tx = 42, th = 190;
    g.beginPath(); g.moveTo(tx, gy); g.lineTo(tx, gy - 24); g.stroke();
    g.beginPath(); g.moveTo(tx, gy - th);
    [[gy - 120, 34], [gy - 70, 46], [gy - 22, 58]].forEach(([by, hw], i, A) => { g.lineTo(tx + hw, by); if (i < A.length - 1) g.lineTo(tx + hw * .45, by); });
    [[gy - 22, 58], [gy - 70, 46], [gy - 120, 34]].forEach(([by, hw], i) => { g.lineTo(tx - hw, by); if (i < 2) g.lineTo(tx - hw * .45, by - (i === 0 ? 48 : 50)); });
    g.closePath(); g.fillStyle = C.fill2; g.fill(); g.stroke();
    // snowman: three paper circles, coal dots, a stick arm that waves now and then, a pale scarf
    const sx = 106, wob = .25 * Math.max(0, Math.sin(t * .7)) * Math.sin(t * 6);
    const B = [[gy - 34, 34], [gy - 92, 25], [gy - 134, 18]];
    for (const [cy, r] of B) { g.beginPath(); g.arc(sx, cy, r, 0, Math.PI * 2); g.fillStyle = C.snow; g.fill(); g.stroke(); }
    g.fillStyle = C.ink;
    for (const dy of [-10, 2, 14]) { g.beginPath(); g.arc(sx, gy - 92 + dy, 3, 0, Math.PI * 2); g.fill(); }
    g.lineWidth = 4;
    const arm = (side, ang) => { const ax = sx + side * 22, ay = gy - 100, L = 44; const ex = ax + side * Math.cos(ang) * L, ey = ay - Math.sin(ang) * L; g.beginPath(); g.moveTo(ax, ay); g.lineTo(ex, ey); g.moveTo(ax + side * Math.cos(ang) * L * .65, ay - Math.sin(ang) * L * .65); g.lineTo(ex + side * 4, ey - 12); g.stroke(); };
    arm(-1, .45); arm(1, .55 + wob * 2.4);
    // scarf and hat
    g.lineWidth = 11; g.strokeStyle = C.ink; g.beginPath(); g.moveTo(sx - 17, gy - 117); g.quadraticCurveTo(sx, gy - 110, sx + 17, gy - 117); g.stroke();
    g.lineWidth = 5; g.strokeStyle = C.fill2; g.stroke();
    g.strokeStyle = C.ink; g.lineWidth = 4;
    g.beginPath(); g.rect(sx - 12, gy - 176, 24, 26); g.fillStyle = C.ink; g.fill(); g.stroke();
    g.beginPath(); g.moveTo(sx - 21, gy - 150); g.lineTo(sx + 21, gy - 150); g.stroke();
    g.restore();
  }
}

// round a running number like the answer (no false precision while counting)
function roundLike(v, ans) {
  if (Math.abs(ans % 1) > 1e-9) return Math.round(v * 100) / 100;
  const mag = Math.pow(10, Math.max(0, Math.floor(Math.log10(Math.max(1, Math.abs(ans)))) - 3));
  return Math.round(v / mag) * mag;
}
