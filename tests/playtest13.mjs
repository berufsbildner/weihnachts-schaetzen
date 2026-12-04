// Crowd play-through: 12 phones + 1 guest = 13 players, every round to the end (tie, tight cluster, envelopes, last gift, final).
// Checks the game logic and writes screenshots of every crowded scene to screenshots/p13-*.png for a visual check.
// Usage: npm run build, then (peerjs on :9000 and vite preview on :4174 running) node tests/playtest13.mjs
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const BASE = process.env.BASE || 'http://localhost:4174/', PS = process.env.PS || 'localhost:9000';
const OUT = fileURLToPath(new URL('../screenshots/', import.meta.url)); mkdirSync(OUT, { recursive: true });
const wait = ms => new Promise(r => setTimeout(r, ms));
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
let failures = 0; const check = (ok, msg) => { if (ok) log('  ✓', msg); else { failures++; log('  ✗', msg); } };
const swiss = v => Math.round(v).toString().replace(/\B(?=(\d{3})+(?!\d))/g, "'");

const browser = await chromium.launch({ channel: process.platform === 'darwin' ? 'chrome' : undefined, args: process.platform === 'darwin' ? ['--use-angle=metal'] : [] });
const errors = []; const watch = (p, who) => p.on('pageerror', e => { errors.push(`${who}: ${e.message}`); log('[pageerror]', who, e.message); });
const host = await (await browser.newContext({ viewport: { width: 1920, height: 1080 } })).newPage(); watch(host, 'host');
await host.goto(`${BASE}host.html?ps=${PS}`);
await host.waitForFunction(() => window.__ready, null, { timeout: 60000 });
await host.evaluate(() => localStorage.removeItem('bbx-xmas-game')); await host.reload();
await host.waitForFunction(() => window.__ready, null, { timeout: 60000 });
await host.waitForFunction(() => window.__game.net.status === 'online', null, { timeout: 30000 });
const code = await host.evaluate(() => window.__game.code);
const G = fn => host.evaluate(fn), Ga = (fn, a) => host.evaluate(fn, a);
const shot = async name => { await host.mouse.move(5, 5); await host.screenshot({ path: `${OUT}p13-${name}.png` }); log('  📸', name); };
const main = () => host.keyboard.press('Space');

const NAMES = ['Anna', 'Beat', 'Chantal', 'Dario', 'Esther', 'Fritz Müller-Lüdenscheidt', 'Gabriela Hofstetter-Vonlanthen', 'Hans', 'Ines', 'Jürg', 'Katharina', 'Lukas'];
const phones = [];
for (const name of NAMES) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const page = await ctx.newPage(); watch(page, name);
  await page.goto(`${BASE}?r=${code}&ps=${PS}`);
  await page.waitForSelector('#sName:not([hidden])', { timeout: 30000 });
  await page.fill('#nameIn', name); await page.click('#nameForm button');
  phones.push({ name, page });
}
await host.click('#setBtn'); await host.fill('#guestName', 'Maximilian (Gast)'); await host.press('#guestName', 'Enter'); await host.click('#drawerClose');
await host.waitForFunction(() => window.__game.playersAll().length === 13, null, { timeout: 60000 });
check(true, '12 phones + 1 guest joined (13)');
await wait(4000); await shot('01-lobby');

const pids = Object.fromEntries(await G(() => window.__game.playersAll().map(p => [p.name, p.pid])));
const nameOf = id => Object.keys(pids).find(n => pids[n] === id);
async function guess(name, value) {
  if (name.includes('(Gast)')) {
    await host.click('#setBtn'); const inp = host.locator('#pList li', { hasText: 'Maximilian' }).locator('input');
    await inp.fill(swiss(value)); await inp.press('Enter'); await host.click('#drawerClose');
  } else {
    const pg = phones.find(p => p.name === name).page;
    await pg.waitForSelector('#sGuess:not([hidden])', { timeout: 30000 }); await pg.fill('#guessIn', swiss(value)); await pg.click('#guessBtn');
  }
  await Ga(pid => new Promise((res, rej) => { const t0 = Date.now(); const f = () => window.__game.s.guesses[pid] != null ? res() : Date.now() - t0 > 20000 ? rej('timeout') : setTimeout(f, 100); f(); }), pids[name]);
}

let round = 0;
while (true) {
  const el = await G(() => window.__game.eligible().map(p => p.name));
  if (el.length <= 1) break;
  round++;
  await main(); await host.waitForFunction(() => window.__game.phase === 'input');
  const ans = await G(() => window.__game.question().answer);
  // round 1: a tie between the two long names; round 2: a tight cluster; later: spread guesses
  const vals = el.map((n, k) => round === 1 ? (n.startsWith('Fritz') ? ans * .9 : n.startsWith('Gabriela') ? ans * 1.1 : ans * (1.3 + .15 * k))
    : round === 2 ? ans * (1.01 + .012 * k) : ans * (1.05 + .2 * k) + 1);
  for (const [k, n] of el.entries()) await guess(n, Math.max(1, vals[k]));
  check((await G(() => window.__game.guessedCount())) === el.length, `round ${round}: all ${el.length} guessed (answer ${ans})`);
  if (round <= 2) { await wait(1500); await shot(`r${round}-input`); }
  await main(); await host.waitForFunction(() => window.__game.phase === 'closed');
  await main(); await host.waitForFunction(() => window.__game.phase === 'reveal');
  if (round <= 2) { await wait(2600); await shot(`r${round}-sweep`); }
  await host.waitForFunction(() => window.__game.phase === 'result', null, { timeout: 90000 });
  await wait(900); if (round <= 2 || round === 6) await shot(`r${round}-result`);
  const r = await G(() => window.__game.lastRound());
  if (round === 1) check(r.winners.map(nameOf).sort().join() === 'Fritz Müller-Lüdenscheidt,Gabriela Hofstetter-Vonlanthen', 'round 1: tie of the two long names');
  // one envelope per winner, typed
  for (let w = 0; w < r.winners.length; w++) {
    check((await G(() => window.__game.mainAction().id)) === 'env', `round ${round}: envelope step offered`);
    await main(); await host.waitForSelector('#picker:not([hidden])');
    if (round === 6) { await wait(400); await shot('picker-many-used'); }
    const n = (await G(() => window.__game.envFree()))[0];
    for (const ch of String(n)) await host.keyboard.press(ch); await host.keyboard.press('Enter');
    await Ga(num => new Promise(res => { const f = () => window.__game.s.envShow?.num === num ? res() : setTimeout(f, 100); f(); }), n);
    if (round === 1) { await wait(2200); await shot(`r1-envelope-${w + 1}`); }
  }
  check((await G(() => window.__game.mainAction().id)) === 'next' || (await G(() => window.__game.eligible().length)) <= 1, `round ${round}: next after envelopes`);
}
check(round >= 11, `${round} rounds played until one person was left`);
await wait(1500); await shot('before-last');
check((await G(() => window.__game.mainAction().id)) === 'last', 'last gift offered');
await main(); await wait(3500); await shot('last-gift');
await host.waitForFunction(() => window.__game.mainAction().id === 'env', null, { timeout: 20000 });
await main(); await host.waitForSelector('#picker:not([hidden])');
const nl = (await G(() => window.__game.envFree()))[0];
for (const ch of String(nl)) await host.keyboard.press(ch); await host.keyboard.press('Enter');
await wait(2200); await shot('last-envelope');
await main(); await host.waitForFunction(() => window.__game.phase === 'final', null, { timeout: 20000 });
await wait(7000); await shot('final');
check((await G(() => window.__game.playersAll().every(p => p.won != null))), 'all 13 got a gift');
check((await G(() => window.__game.envAssigned().size)) === 13, '13 envelopes assigned');
const cut = await G(() => [...window.__stage.huds.entries()].filter(([k, h]) => k.startsWith('f-') && typeof h.s === 'string' && h.s.endsWith('…')).map(([, h]) => h.s));
check(cut.length === 0, `final list: nothing cut off${cut.length ? ' – ' + cut.join(' | ') : ''}`);
const fp = phones.find(p => p.name.startsWith('Gabriela')).page; await fp.waitForSelector('#sFinal:not([hidden])', { timeout: 20000 }); await wait(500);
await fp.screenshot({ path: `${OUT}p13-phone-final.png`, fullPage: true });
const fps = await G(() => window.__stage.fps.v); log('stage fps (headless, 13 players):', fps.toFixed(1));
check(fps > 45, 'stage stays smooth with 13 players');
check(errors.length === 0, `no page errors (${errors.length})`);
await browser.close();
log(failures ? `${failures} check(s) failed` : 'all checks passed'); process.exit(failures ? 1 : 0);
