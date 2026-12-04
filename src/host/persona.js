// Every player gets a little personality, seeded from the player id (the same person looks and moves
// the same after a reload): proportions, head shape, hair, a hat or antlers, glasses, a scarf,
// and their own tempo, sway, bounce, stride, hop and cheer. All drawn as ink lines in the figure's
// own colour (grey while thinking, red when winning), so the one-accent rule of style no. 18 holds.
import { C, GEO, mulberry, UP } from '../engine/stick.js';

function hashStr(s) { let h = 2166136261; for (const ch of String(s)) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
const pick = (r, list) => list[Math.floor(r() * list.length) % list.length];
const range = (r, a, b) => a + (b - a) * r();

const HATS = ['santa', 'beanie', 'tophat', 'antlers', 'earmuffs', 'bow'];
const HAIR = ['spiky', 'curl', 'bun', 'fringe', 'pony', 'long', 'tuft'];

export function makePersona(pid) {
  const r = mulberry(hashStr(pid) || 7);
  r(); r();
  const leg = range(r, .86, 1.14), arm = range(r, .86, 1.14), torso = range(r, .88, 1.12);
  const geo = {
    ...GEO,
    thigh: GEO.thigh * leg, shin: GEO.shin * leg, hipH: GEO.hipH * leg,
    spine: GEO.spine * torso, upper: GEO.upper * arm, fore: GEO.fore * arm,
    headR: GEO.headR * range(r, .8, 1.3), stance: GEO.stance * range(r, .65, 1.35),
  };
  const hat = r() < .55 ? pick(r, HATS) : null;
  const hair = r() < .8 ? pick(r, HAIR) : null;
  return {
    geo,
    hS: range(r, .84, 1.08),                    // overall height
    headW: range(r, .8, 1.2),                 // < 1 narrow, > 1 wide (oval head)
    hat, hair,
    glasses: r() < .32 ? pick(r, ['round', 'square', 'shades']) : null,
    scarf: hat !== 'tophat' && r() < .3,
    scarfC: pick(r, ['#C8462F', '#C8462F', '#388583', '#63AF47']),
    m: {
      tempo: range(r, .75, 1.35), sway: range(r, .5, 1.9), bounce: range(r, .5, 1.7),
      stride: range(r, .82, 1.2), hop: range(r, .75, 1.35), hopArms: pick(r, ['up', 'out', 'tuck']),
      cheer: pick(r, ['V', 'wide', 'pump', 'wave']), armOut: range(r, -.12, .2), lean: range(r, -.03, .03),
      tilt: range(r, -.06, .06), side: r() < .5 ? -1 : 1,
    },
    gift: Math.floor(r() * 5),
  };
}

// cheer poses
export function cheerPose(p, pe, t, seed) {
  const m = pe.m;
  if (m.cheer === 'V') { Object.assign(p, UP); p.lb += .08 * Math.sin(t * 4 + seed); p.rb -= .08 * Math.sin(t * 4 + seed); }
  else if (m.cheer === 'wide') { Object.assign(p, { la: -1.95, lb: -.35, ra: 1.95, rb: .35 }); p.la -= .1 * Math.sin(t * 5 + seed); p.ra += .1 * Math.sin(t * 5 + seed); }
  else if (m.cheer === 'pump') {
    const k = Math.max(0, Math.sin(t * 7 + seed));
    if (m.side > 0) Object.assign(p, { ra: 2.9 - .25 * k, rb: .1, la: -.9, lb: .5 }); else Object.assign(p, { la: -2.9 + .25 * k, lb: -.1, ra: .9, rb: -.5 });
  } else { Object.assign(p, UP); const w = Math.sin(t * 9 + seed); p.lb += .5 * w; p.rb += .5 * w; p.la += .12 * w; p.ra += .12 * w; }
  return p;
}

// hair, hats, glasses: drawn in the head's own frame (up = -y), after the head
export function drawHead(g, j, pe, col, lw, red = C.sig) {
  const r = j.hr, w = j.hr * pe.headW, l = Math.max(2.5, lw * .8);
  g.save(); g.translate(j.Hd[0], j.Hd[1]); g.rotate(j.hang + Math.PI / 2);
  g.strokeStyle = col; g.fillStyle = col; g.lineWidth = l; g.lineCap = 'round'; g.lineJoin = 'round';
  const covered = ['santa', 'beanie', 'tophat', 'earmuffs'].includes(pe.hat);
  const hair = pe.hair;
  // hair
  if (hair === 'long' || hair === 'pony' || (!covered && hair)) {
    g.beginPath();
    if (hair === 'spiky') for (let i = 0; i < 5; i++) { const a = -Math.PI / 2 + (i - 2) * .32, x0 = Math.cos(a) * w * .96, y0 = Math.sin(a) * r * .96; g.moveTo(x0, y0); g.lineTo(x0 * 1.35, y0 * 1.38); }
    else if (hair === 'tuft') { g.moveTo(0, -r); g.quadraticCurveTo(-r * .1, -r * 1.5, r * .35, -r * 1.55); g.moveTo(r * .05, -r); g.quadraticCurveTo(r * .2, -r * 1.35, r * .5, -r * 1.3); }
    else if (hair === 'curl') { g.moveTo(0, -r); g.bezierCurveTo(-r * .05, -r * 1.45, r * .55, -r * 1.45, r * .35, -r * 1.15); g.bezierCurveTo(r * .2, -r * .95, -r * .05, -r * 1.15, r * .15, -r * 1.3); }
    else if (hair === 'bun') { g.moveTo(r * .26, -r * 1.2); g.arc(0, -r * 1.2, r * .26, 0, Math.PI * 2); }
    else if (hair === 'fringe') { g.moveTo(-w * .9, -r * .45); g.quadraticCurveTo(-w * .05, -r * .15, w * .7, -r * .72); g.moveTo(-w * .55, -r * .82); g.quadraticCurveTo(-w * .1, -r * .5, w * .25, -r * .6); }
    else if (hair === 'pony') { g.moveTo(w * .85, -r * .55); g.quadraticCurveTo(w * 1.7, -r * .3, w * 1.45, r * .55); g.moveTo(w * 1.15, -r * .5); g.arc(w * 1.05, -r * .5, r * .1, 0, Math.PI * 2); }
    else if (hair === 'long') { for (const sx of [-1, 1]) { g.moveTo(sx * w * .9, -r * .45); g.quadraticCurveTo(sx * w * 1.25, r * .3, sx * w * 1.05, r * 1.15); } }
    g.stroke();
    if (hair === 'bun') { g.fillStyle = C.paper; g.beginPath(); g.arc(0, -r * 1.2, r * .26, 0, Math.PI * 2); g.fill(); g.stroke(); }
  }
  // hats
  const fillPale = red;
  if (pe.hat === 'santa') {
    g.beginPath(); g.moveTo(-w * .92, -r * .62); g.quadraticCurveTo(-w * .4, -r * 1.75, w * 1.15, -r * 1.6); g.quadraticCurveTo(w * .55, -r * 1.2, w * .92, -r * .62); g.closePath();
    g.fillStyle = red; g.fill(); g.stroke();
    g.beginPath(); g.roundRect(-w * 1.08, -r * .78, w * 2.16, r * .34, r * .17); g.fillStyle = C.paper; g.fill(); g.stroke();
    g.beginPath(); g.arc(w * 1.18, -r * 1.6, r * .2, 0, Math.PI * 2); g.fillStyle = C.paper; g.fill(); g.stroke();
  } else if (pe.hat === 'beanie') {
    g.beginPath(); g.moveTo(-w * .98, -r * .5); g.bezierCurveTo(-w * 1.0, -r * 1.42, w * 1.0, -r * 1.42, w * .98, -r * .5); g.closePath();
    g.fillStyle = fillPale; g.fill(); g.stroke();
    g.beginPath(); g.roundRect(-w * 1.04, -r * .66, w * 2.08, r * .3, r * .1); g.fillStyle = C.paper; g.fill(); g.stroke();
    g.beginPath(); g.moveTo(-w * .35, -r * .9); g.lineTo(-w * .35, -r * 1.05); g.moveTo(w * .3, -r * .9); g.lineTo(w * .3, -r * 1.05); g.stroke();
    g.beginPath(); g.arc(0, -r * 1.27, r * .17, 0, Math.PI * 2); g.fillStyle = red; g.fill(); g.stroke();
  } else if (pe.hat === 'tophat') {
    g.beginPath(); g.rect(-w * .7, -r * 1.95, w * 1.4, r * 1.2); g.fillStyle = col; g.fill(); g.stroke();
    g.beginPath(); g.rect(-w * .7, -r * 1.05, w * 1.4, r * .22); g.fillStyle = red; g.fill(); g.stroke();
    g.beginPath(); g.moveTo(-w * 1.35, -r * .76); g.lineTo(w * 1.35, -r * .76); g.stroke();
  } else if (pe.hat === 'antlers') {
    g.beginPath();
    for (const sx of [-1, 1]) {
      g.moveTo(sx * w * .45, -r * .88); g.quadraticCurveTo(sx * w * .55, -r * 1.4, sx * w * 1.0, -r * 1.8);
      g.moveTo(sx * w * .58, -r * 1.3); g.lineTo(sx * w * 1.15, -r * 1.4);
      g.moveTo(sx * w * .52, -r * 1.12); g.lineTo(sx * w * .2, -r * 1.52);
    }
    g.stroke();
  } else if (pe.hat === 'earmuffs') {
    g.beginPath(); g.moveTo(-w * 1.02, -r * .1); g.bezierCurveTo(-w * 1.1, -r * 1.5, w * 1.1, -r * 1.5, w * 1.02, -r * .1); g.stroke();
    for (const sx of [-1, 1]) { g.beginPath(); g.ellipse(sx * w * 1.02, 0, r * .26, r * .32, 0, 0, Math.PI * 2); g.fillStyle = fillPale; g.fill(); g.stroke(); }
  } else if (pe.hat === 'bow') {
    const bx = w * .62, by = -r * .8;
    g.beginPath(); g.ellipse(bx - r * .2, by - r * .05, r * .2, r * .12, -.5, 0, Math.PI * 2); g.ellipse(bx + r * .2, by + r * .05, r * .2, r * .12, -.5, 0, Math.PI * 2);
    g.fillStyle = fillPale; g.fill(); g.stroke();
  }
  // glasses
  if (pe.glasses) {
    const gy = -r * .02, gx = w * .4, gr = r * .23;
    g.lineWidth = Math.max(2, l * .7);
    g.beginPath();
    if (pe.glasses === 'square') { g.roundRect(-gx - gr, gy - gr * .8, gr * 2, gr * 1.6, gr * .3); g.roundRect(gx - gr, gy - gr * .8, gr * 2, gr * 1.6, gr * .3); }
    else { g.moveTo(-gx + gr, gy); g.arc(-gx, gy, gr, 0, Math.PI * 2); g.moveTo(gx + gr, gy); g.arc(gx, gy, gr, 0, Math.PI * 2); }
    if (pe.glasses === 'shades') { g.fillStyle = col; g.fill(); }
    g.stroke();
    g.beginPath(); g.moveTo(-gx + gr, gy - gr * .2); g.quadraticCurveTo(0, gy - gr * .7, gx - gr, gy - gr * .2); g.stroke();
  }
  g.restore();
}

// a scarf: an outlined band round the neck with one hanging end
export function drawScarf(g, j, col, lw, fillC = C.fill2) {
  const S = j.S, N = j.N, dx = .075 * S;
  const band = [[N[0] - dx, N[1] + .005 * S], [N[0], N[1] + .03 * S], [N[0] + dx, N[1] + .005 * S]];
  const tail = [[N[0] + .03 * S, N[1] + .025 * S], [N[0] + .075 * S, N[1] + .1 * S], [N[0] + .06 * S, N[1] + .16 * S]];
  g.save(); g.lineCap = 'round'; g.lineJoin = 'round';
  for (const [c, k] of [[col, 2.7], [fillC, 1.35]]) {
    g.strokeStyle = c; g.lineWidth = lw * k;
    g.beginPath(); g.moveTo(...band[0]); g.quadraticCurveTo(...band[1], ...band[2]); g.stroke();
    g.beginPath(); g.moveTo(...tail[0]); g.quadraticCurveTo(...tail[1], ...tail[2]); g.stroke();
  }
  g.restore();
}
