// End-to-end play-through: 1 host tab + 6 phones + 1 guest, all through a local PeerJS server.
// Covers joining, guessing (Swiss formats), a tie, an empty round, host reload, player reload, last gift, finale.
// Usage: npm run build && npm test          (starts `peerjs --port 9000` and `vite preview` if they aren't running)
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const BASE = process.env.BASE || 'http://localhost:4174/';
const PS = process.env.PS || 'localhost:9000';
const OUT = fileURLToPath(new URL('../screenshots/', import.meta.url));
mkdirSync(OUT, { recursive: true });
const procs = [];
const up = async url => { try { const r = await fetch(url); return r.status < 500; } catch { return false; } };
const wait = ms => new Promise(r => setTimeout(r, ms));
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
let failures = 0;
const check = (ok, msg) => { if (ok) log('  ✓', msg); else { failures++; log('  ✗', msg); } };

async function ensureServers() {
  if (!(await up(`http://${PS}/peerjs/id`))) { procs.push(spawn('npx', ['peerjs', '--port', PS.split(':')[1] || '9000'], { stdio: 'ignore' })); }
  if (!(await up(BASE))) { procs.push(spawn('npx', ['vite', 'preview', '--port', '4174', '--strictPort'], { stdio: 'ignore' })); }
  for (let i = 0; i < 60 && !((await up(BASE)) && (await up(`http://${PS}/peerjs/id`))); i++) await wait(500);
}

const swiss = v => { const r = Math.round(v); return r.toString().replace(/\B(?=(\d{3})+(?!\d))/g, "'"); };

await ensureServers();
// On macOS the application firewall silently drops incoming WebRTC for the unsigned "Chromium for Testing";
// the installed Google Chrome is allowed, so prefer it (override with CHANNEL=chromium).
const channel = process.env.CHANNEL || (process.platform === 'darwin' ? 'chrome' : undefined);
const browser = await chromium.launch({ channel: channel === 'chromium' ? undefined : channel, args: process.platform === 'darwin' ? ['--use-angle=metal'] : ['--use-gl=angle'] });
const errors = [];
const watch = (p, who) => { p.on('pageerror', e => { errors.push(`${who}: ${e.message}`); log('[pageerror]', who, e.message); }); p.on('console', m => { if (m.type() === 'error' && !/WebRTC|ICE|Could not connect|Lost connection|ERR_CONNECTION|peer/i.test(m.text())) log('[console]', who, m.text().slice(0, 200)); }); };

// ---------------------------------------------------------------- host
const hostCtx = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
const host = await hostCtx.newPage(); watch(host, 'host');
await host.goto(`${BASE}host.html?ps=${PS}`);
await host.waitForFunction(() => window.__ready, null, { timeout: 60000 });
check(await host.evaluate(() => !!(window.__game && window.__stage && window.__stage.fps)), 'host exposes __game, __stage, __ready');
await host.evaluate(() => { localStorage.removeItem('bbx-xmas-game'); });   // a fresh game for the test
await host.reload();
await host.waitForFunction(() => window.__ready, null, { timeout: 60000 });
await host.waitForFunction(() => window.__game.net.status === 'online', null, { timeout: 30000 });
const code = await host.evaluate(() => window.__game.code);
log('host online, room', code);
const G = fn => host.evaluate(fn);
const shotHost = async name => { await host.mouse.move(5, 5); await host.screenshot({ path: `${OUT}${name}.png` }); log('  📸', name); };

// ---------------------------------------------------------------- phones
const NAMES = ['Anna', 'Beat', 'Chantal', 'Dario', 'Esther', 'Fritz Müller-Lüdenscheidt'];
const phones = [];
for (const [i, name] of NAMES.entries()) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const page = await ctx.newPage(); watch(page, name);
  await page.goto(`${BASE}?r=${code}&ps=${PS}`);
  await page.waitForSelector('#sName:not([hidden])', { timeout: 20000 });
  await page.fill('#nameIn', name);
  if (i === 0) await page.screenshot({ path: `${OUT}phone-01-name.png` });
  await page.click('#nameForm button');
  phones.push({ name, page, ctx });
}
await host.waitForFunction(n => window.__game.playersAll().length === n, NAMES.length, { timeout: 30000 });
check(true, `${NAMES.length} phones joined`);
await phones[0].page.waitForSelector('#sWait:not([hidden])');
await phones[0].page.screenshot({ path: `${OUT}phone-02-lobby.png` });

// guest without a phone, through the settings panel
await host.click('#setBtn');
await host.fill('#guestName', 'Gisela (Gast)');
await host.press('#guestName', 'Enter');
await host.waitForFunction(() => window.__game.playersAll().length === 7);
await host.screenshot({ path: `${OUT}host-settings.png` });
await host.click('#drawerClose');
check(true, 'guest added via settings');
await wait(4500);
await shotHost('host-01-lobby');
// the QR code sits on the beige paper (no white card): decode it from the stage canvas (Chrome's BarcodeDetector)
const decodeQr = () => G(async () => {
  if (!('BarcodeDetector' in window)) return null;
  const r = await new BarcodeDetector({ formats: ['qr_code'] }).detect(document.querySelector('#paint'));
  return r.map(x => x.rawValue);
});
{
  const q = await decodeQr();
  if (q == null) log('  (no BarcodeDetector in this browser – QR decode not checked; ink #24242C on #F5ECD6 has a contrast of about 13:1)');
  else check(q.some(u => u.includes(`r=${code}`)), `lobby QR decodes on the paper tone (${q[0] || 'nothing'})`);
}

const byName = async () => Object.fromEntries((await G(() => window.__game.playersAll().map(p => [p.name, p.pid]))));
const pids = await byName();
const phoneOf = n => phones.find(p => p.name === n);

async function guessPhone(n, value, typed = swiss(value)) {
  const ph = phoneOf(n);
  await ph.page.waitForSelector('#sGuess:not([hidden])', { timeout: 20000 });
  await ph.page.fill('#guessIn', typed);
  await ph.page.click('#guessBtn');
  await host.waitForFunction(([pid]) => window.__game.s.guesses[pid] != null, [pids[n]], { timeout: 15000 });
}
async function guessGuest(value) {
  await host.click('#setBtn');
  const inp = host.locator('#pList li', { hasText: 'Gisela' }).locator('input');
  await inp.fill(swiss(value)); await inp.press('Enter');
  await host.waitForFunction(([pid]) => window.__game.s.guesses[pid] != null, [pids['Gisela (Gast)']], { timeout: 5000 });
  await host.click('#drawerClose');
}
const main = () => host.keyboard.press('Space');
const revealTimes = [];
async function revealAndWait(tag) {
  await main();                                                           // close input
  await host.waitForFunction(() => window.__game.phase === 'closed');
  if (tag) await shotHost(`${tag}-0-closed`);
  await main();                                                           // start reveal
  await host.waitForFunction(() => window.__game.phase === 'reveal');
  const tr = Date.now();
  if (tag) { await wait(1500); await shotHost(`${tag}-a-line`); await wait(1500 - (Date.now() - tr - 1500)); await shotHost(`${tag}-b-sweep`); }
  await host.waitForFunction(() => window.__game.phase === 'result', null, { timeout: 90000 });
  revealTimes.push((Date.now() - tr) / 1000);
  await wait(700);
  if (tag) await shotHost(`${tag}-c-result`);
  return G(() => window.__game.lastRound());
}

// envelope step: Space opens the picker, then a typed number + Enter (or a click) picks; returns the number
async function pickEnvelope({ typed = null, click = null, shot = null, envShot = null } = {}) {
  check((await G(() => window.__game.mainAction().id)) === 'env', 'main button offers the envelope step');
  await main();
  await host.waitForSelector('#picker:not([hidden])');
  if (shot) { await wait(500); await shotHost(shot); }
  let n;
  if (click) { n = click; await host.click(`#pkGrid button[data-n="${click}"]`); }
  else { const free = await G(() => window.__game.envFree()); n = Number(typed ?? free[0]); for (const ch of String(typed ?? n)) await host.keyboard.press(ch); await host.keyboard.press('Enter'); }
  await host.waitForFunction(num => window.__game.s.envShow?.num === num, n, { timeout: 5000 });
  check(await host.isHidden('#picker'), `envelope Nº ${String(n).padStart(2, '0')} picked, picker closed`);
  if (envShot) { await wait(2200); await shotHost(envShot); }
  return n;
}

// ---------------------------------------------------------------- round 1: Swiss formats, an outlier, a tie
await main();
await host.waitForFunction(() => window.__game.phase === 'input');
let ans = await G(() => window.__game.question().answer);
log('round 1 answer', ans);
await guessPhone('Anna', ans * .9, swiss(ans * .9));                  // 1'234'567
await guessPhone('Beat', ans * 1.1, String(Math.round(ans * 1.1)).replace(/\B(?=(\d{3})+(?!\d))/g, ' '));   // 1 234 567
await guessPhone('Chantal', ans * .5, String(Math.round(ans * .5)).replace(/\B(?=(\d{3})+(?!\d))/g, '’'));
await wait(1200);
await shotHost('host-02-input-partial');
// phone typing preview (not submitted yet)
{ const pg = phoneOf('Dario').page; await pg.waitForSelector('#sGuess:not([hidden])'); await pg.fill('#guessIn', (ans * 1.6 / 1e6).toFixed(1).replace('.', ',') + ' Mio'); await pg.screenshot({ path: `${OUT}phone-03-guess-preview.png` }); }
await guessPhone('Dario', Math.round(ans * 1.6));
await guessPhone('Esther', ans * 2.5);
await guessPhone('Fritz Müller-Lüdenscheidt', ans * 40);               // capped outlier
await guessGuest(ans * .3);
// change a guess before closing
await guessPhone('Esther', ans * 2.2);
check((await G(() => window.__game.guessedCount())) === 7, 'all 7 guessed (incl. guest), one changed');
await phoneOf('Anna').page.screenshot({ path: `${OUT}phone-04-saved.png` });
await shotHost('host-03-input-all');
{ const q = await decodeQr(); if (q != null) check(q.some(u => u.includes(`r=${code}`)), 'small QR in the corner decodes too'); }
let r = await revealAndWait('host-04-r1');
const wn = r.winners.map(id => Object.keys(pids).find(n => pids[n] === id)).sort();
check(wn.join(',') === 'Anna,Beat', `tie: winners ${wn.join(' & ')}`);
await phoneOf('Anna').page.waitForSelector('#sResult:not([hidden])');
await wait(600);
await phoneOf('Anna').page.screenshot({ path: `${OUT}phone-05-result-winner.png` });
await phoneOf('Chantal').page.screenshot({ path: `${OUT}phone-06-result-other.png` });
check(await phoneOf('Anna').page.isVisible('#winBanner'), 'winner sees the win banner');
check(!(await phoneOf('Chantal').page.isVisible('#winBanner')), 'loser does not');

// envelopes for both tie winners: typed "07" for the first, a click for the second
const e1 = await pickEnvelope({ typed: '07', shot: 'host-04-r1-d-picker', envShot: 'host-04-r1-e-envelope' });
const w1 = await G(() => window.__game.s.envShow.pid);
const wPhone = phones.find(p => pids[p.name] === w1);
if (wPhone) { await wPhone.page.waitForSelector('#sResult .env-card:not([hidden])', { timeout: 10000 }); await wait(400); await wPhone.page.screenshot({ path: `${OUT}phone-05b-envelope.png` }); check(true, 'winner phone shows the envelope'); }
check((await G(() => window.__game.mainAction().id)) === 'env', 'tie: a second envelope is due');
await main();
await host.waitForSelector('#picker:not([hidden])');
check(await host.isDisabled(`#pkGrid button[data-n="${e1}"]`), 'a used envelope is disabled in the picker');
await wait(400); await shotHost('host-04-r1-f-picker-tie');
await host.click('#pkGrid button[data-n="12"]');
await host.waitForFunction(() => window.__game.s.envShow?.num === 12);
await wait(2200); await shotHost('host-04-r1-g-envelope-tie');
check((await G(() => window.__game.lastRound().winners.map(id => window.__game.lastRound().env[id]).sort((a, b) => a - b).join(','))) === '7,12', 'both tie winners have their envelopes (7, 12)');
// host reload during the envelope reveal: the assignment and the picture survive
await host.reload();
await host.waitForFunction(() => window.__ready, null, { timeout: 60000 });
await host.waitForFunction(() => window.__game.net.status === 'online', null, { timeout: 100000 });
await wait(1500);
check((await G(() => window.__game.envAssigned().size)) === 2 && (await G(() => window.__stage.env?.num)) === 12, 'host reload keeps the envelopes and the envelope picture');
check((await G(() => window.__game.mainAction().id)) === 'next', 'after the envelopes: next question');
await shotHost('host-04-r1-h-env-reloaded');

// ---------------------------------------------------------------- round 2: host reload and phone reload mid-input
await main();
await host.waitForFunction(() => window.__game.phase === 'input');
await wait(2500);
await shotHost('host-05-r2-input-garland');
ans = await G(() => window.__game.question().answer);
await guessPhone('Chantal', ans * .8);
await guessPhone('Dario', ans * 1.3);
await phoneOf('Anna').page.screenshot({ path: `${OUT}phone-07-has-gift.png` });
log('reloading host …');
await host.reload();
await host.waitForFunction(() => window.__ready, null, { timeout: 60000 });
const t0 = Date.now();
await host.waitForFunction(() => window.__game.net.status === 'online', null, { timeout: 100000 });
log(`host back online after ${((Date.now() - t0) / 1000).toFixed(1)} s`);
check((await G(() => window.__game.phase)) === 'input' && (await G(() => window.__game.guessedCount())) === 2, 'host reload keeps phase and guesses');
await host.waitForFunction(n => [...window.__game.conns.values()].filter(Boolean).length >= n, phones.length, { timeout: 30000 }).catch(() => { });
check((await G(() => [...window.__game.conns.values()].filter(Boolean).length)) >= phones.length, 'all phones reconnected to the reloaded host');
log('reloading a phone …');
const chPid = await phoneOf('Chantal').page.evaluate(() => window.__player.pid);
await phoneOf('Chantal').page.reload();
await phoneOf('Chantal').page.waitForFunction(() => window.__player.state && window.__player.state.joined, null, { timeout: 20000 });
check(chPid === await phoneOf('Chantal').page.evaluate(() => window.__player.pid), 'phone reload keeps identity');
check(await phoneOf('Chantal').page.inputValue('#guessIn') !== '', 'phone reload shows the stored guess');
await guessPhone('Esther', ans * 1.7);
await guessPhone('Fritz Müller-Lüdenscheidt', ans * .2);
await guessGuest(ans * 3);
r = await revealAndWait('host-06-r2');
check(r.winners.length === 1, 'round 2 has one winner');
// host reload while the result is on screen: the tableau is restored without replaying the reveal
await host.reload();
await host.waitForFunction(() => window.__ready, null, { timeout: 60000 });
await host.waitForFunction(() => window.__game.net.status === 'online', null, { timeout: 100000 });
await wait(1200);
check((await G(() => window.__game.phase)) === 'result' && (await G(() => !!window.__stage.rv)), 'host reload in the result keeps the result picture');
await shotHost('host-06-r2-d-reloaded');
await pickEnvelope({ typed: '3', envShot: 'host-06-r2-e-envelope' });

// ---------------------------------------------------------------- round 3: an empty round is caught, then reopened
await main();
await host.waitForFunction(() => window.__game.phase === 'input');
await main();
await host.waitForFunction(() => window.__game.phase === 'closed');
check((await G(() => window.__game.mainAction().ok)) === false, 'reveal blocked without guesses');
await host.click('#reopenBtn');
await host.waitForFunction(() => window.__game.phase === 'input');
// "Andere Frage"
const q1 = await G(() => window.__game.s.qid);
await host.click('#otherBtn');
check(q1 !== await G(() => window.__game.s.qid), 'other question picked');

// ---------------------------------------------------------------- play on until the last gift
let round = 3;
while (true) {
  const el = await G(() => window.__game.eligible().map(p => p.name));
  ans = await G(() => window.__game.question().answer);
  for (const [i, n] of el.entries()) {
    const v = ans * (1 + (i + 1) * .07 * (i % 2 ? 1 : -1));
    if (n === 'Gisela (Gast)') await guessGuest(v); else await guessPhone(n, v);
  }
  r = await revealAndWait(round === 3 ? 'host-07-r3' : null);
  log(`round ${round}: winner(s)`, r.winners.length, 'left', await G(() => window.__game.eligible().length));
  // envelopes: pick for every winner, except one round skipped with the bar button
  if (round === 4) { await host.click('#envSkipBtn'); check((await G(() => window.__game.mainAction().id)) !== 'env', 'envelope step can be skipped'); }
  else while ((await G(() => window.__game.mainAction().id)) === 'env') await pickEnvelope();
  const a = await G(() => window.__game.mainAction().id);
  if (a !== 'next') break;
  await main(); round++;
  await host.waitForFunction(() => window.__game.phase === 'input');
}
const lastName = await G(() => window.__game.eligible()[0]?.name);
check((await G(() => window.__game.mainAction().id)) === 'last', `last gift pending for ${lastName}`);
await shotHost('host-08-before-last');
await main();
await host.waitForFunction(() => window.__game.phase === 'final');
await wait(2000);
await shotHost('host-09-last-gift');
await wait(1500);
await pickEnvelope({ click: await G(() => window.__game.envFree().at(-1)), envShot: 'host-09-last-envelope' });
check((await G(() => window.__game.mainAction().id)) === 'finale', 'after the last envelope: Abschluss');
await main();
await wait(6500);
await shotHost('host-10-final');
const fl = await G(() => window.__stage.scene.list || []);
const nEnv = await G(() => window.__game.envAssigned().size);
check(fl.filter(e => /Nº \d\d/.test(e.names)).length > 0 && fl.map(e => (e.names.match(/Nº \d\d/g) || []).length).reduce((a, b) => a + b, 0) === nEnv, `final list shows the envelope numbers (${nEnv})`);
check(revealTimes.every(t => t <= 8), `reveal is short: ${revealTimes.map(t => t.toFixed(1)).join(' / ')} s (≤ 8 s each)`);
const lp = phoneOf(lastName) || phones[0];
await lp.page.waitForSelector('#sFinal:not([hidden])', { timeout: 20000 });
await wait(800);
await lp.page.screenshot({ path: `${OUT}phone-08-final.png` });
check((await G(() => window.__game.playersAll().every(p => p.won != null))), 'everyone got a gift');
check((await G(() => window.__game.s.garland.length)) === 7, 'all 7 are with the gifts (garland list)');
check((await G(() => window.__stage.fin && window.__stage.fin.ids.length)) === 7, 'final chain holds all 7 people');
const fps = await G(() => window.__stage.fps.v);
log('stage fps (headless):', fps.toFixed(1));
check(errors.length === 0, `no page errors (${errors.length})`);

await browser.close();
procs.forEach(p => p.kill());
log(failures ? `${failures} check(s) failed` : 'all checks passed');
process.exit(failures ? 1 : 0);
