import '@fontsource/jost/400.css';
import '@fontsource/jost/500.css';
import '@fontsource/jost/600.css';
import './host.css';
import { Game, ENV_COUNT, envLabel } from './game.js';
import { setOrd, ORD_CSS } from '../shared/ord.js';
document.head.append(Object.assign(document.createElement('style'), { textContent: ORD_CSS }));
import { Stage } from './stage.js';
import { sound } from './audio.js';
import { fmt, parseNumber } from '../shared/numbers.js';
import { psParam, cleanName } from '../shared/net.js';
import { DEFAULT_QUESTIONS } from '../shared/questions.js';
import { setSketchFavicon } from '../shared/logo-sketch.js';
setSketchFavicon();

const $ = s => document.querySelector(s);
const params = new URLSearchParams(location.search);
const STILL = params.has('still');
if (STILL) document.body.classList.add('still');

const game = new Game();
const stage = new Stage($('#stage'));
window.__game = game; window.__stage = stage; window.__sound = sound;   // for tests and debugging

// ---------------------------------------------------------------- loading
const loadMsg = $('#loadMsg'), loadBar = $('#loadBar');
await stage.init((m, p) => { loadMsg.textContent = m; loadBar.style.width = Math.round(p * 100) + '%'; });
$('#loading').classList.add('done');
window.__ready = true;
if (STILL) {
  // a still for the phone background: people holding hands next to the tree, no type
  stage.still = true; stage.scene = { kind: 'still' }; stage.pile = 0;
  const demo = ['a', 'b', 'c'].map((pid, i) => ({ pid, name: '', zone: 'field', order: i * 3 + 1 }));
  stage.layout(demo, { initial: true });
  stage.final(demo, { animate: false, x0: 1180, x1: 1580 });
  window.__still = true; throw 'still';
}

// ---------------------------------------------------------------- links
function playerUrl() {
  const u = new URL('./', location.href);
  u.search = ''; u.hash = '';
  u.searchParams.set('r', game.code);
  if (psParam()) u.searchParams.set('ps', psParam());
  return u.toString();
}
const shortUrl = () => playerUrl().replace(/^https?:\/\//, '');
const toast = (msg, sec = 3) => { const t = $('#toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('on'), sec * 1000); };

let busy = false;           // a reveal / last-gift / final sequence is running
let tableau = false;        // the result of the last reveal is on screen
let finalShown = false;
let envKey = null;          // which envelope the stage shows ('pid:num')
const known = new Set(), guessedBefore = new Set();

const joinNames = names => names.length > 2 ? names.slice(0, -1).join(', ') + ' & ' + names.at(-1) : names.join(' & ');
const winnerNames = r => joinNames(r.winners.map(id => game.s.players[id]?.name || '?'));
const qSize = text => { const n = text.length; return n <= 70 ? 76 : n <= 110 ? 68 : 60; };

// ---------------------------------------------------------------- what the stage shows
function syncScene() {
  const s = game.s, ph = s.phase, q = game.question();
  if (busy && ['last', 'final'].includes(stage.scene.kind)) return;
  if (game.s.envShow) return;                          // the envelope reveal sets its own scene
  if (ph === 'final' && !finalShown) return;          // the last-gift sequence sets its own scene
  stage.setQr(playerUrl());
  const all = game.playersAll().length;
  if (ph === 'lobby') stage.scene = { kind: 'lobby', code: game.code, url: shortUrl(), count: all === 0 ? 'Noch niemand dabei' : all === 1 ? '1 Person ist dabei' : `${all} Personen sind dabei` };
  else if ((ph === 'input' || ph === 'closed') && q) stage.scene = { kind: ph, round: s.round, q: { text: q.text, unit: q.unit }, qSize: qSize(q.text), guessed: game.guessedCount(), total: game.eligible().length, code: game.code };
  else if ((ph === 'reveal' || ph === 'result') && q) { const r = game.lastRound(); stage.scene = { kind: 'reveal', round: s.round, q: { text: q.text, unit: q.unit }, winners: r ? winnerNames(r) : '', code: game.code }; }
  else if (ph === 'final') stage.scene = { kind: 'final', list: finalEntries() };
}
const finalEntries = () => game.winnerList().map(w => ({ label: w.last ? 'Zuletzt' : `Runde ${w.round}`, names: w.names.map((n, i) => w.envs[i] ? `${n} · ${envLabel(w.envs[i])}` : n).join(' & '), envs: w.envs, people: w.names.map((n, i) => ({ name: n, env: w.envs[i] || null })) }));

// ---------------------------------------------------------------- where the figures belong when nothing is animating
function syncFigs(initial = false) {
  const s = game.s, ph = s.phase, players = game.playersAll();
  if (busy || ph === 'reveal' || (ph === 'final' && finalShown) || stage.env || (ph === 'final' && s.lastStep)) return;
  stage.pile = game.eligible().length;
  const input = ph === 'input' || ph === 'closed';
  let joinK = 0;
  const list = players.map(p => {
    if (!known.has(p.pid)) { known.add(p.pid); if (!initial) sound.join(joinK++); }
    const guessed = game.isGuessed(p.pid);
    if (input && p.won == null && guessed && !guessedBefore.has(p.pid)) { guessedBefore.add(p.pid); if (!initial) { sound.guessed(game.guessedCount()); const f = stage.figs.get(p.pid); if (f) stage.hop(f, 34); } }
    if (!guessed) guessedBefore.delete(p.pid);
    if (tableau && stage.figs.has(p.pid)) return { pid: p.pid, name: p.name, order: p.order, zone: 'stay' };
    if (p.won != null) return { pid: p.pid, name: p.name, order: p.order, zone: 'tree', pose: 'idle', grey: false };
    return { pid: p.pid, name: p.name, order: p.order, zone: 'field', pose: input ? (guessed ? 'hand' : 'think') : 'idle', grey: input && !guessed };
  });
  stage.layout(list, { initial });
}

// ---------------------------------------------------------------- restored picture after a (re)load
function restore() {
  const s = game.s;
  game.playersAll().forEach(p => { known.add(p.pid); if (game.isGuessed(p.pid)) guessedBefore.add(p.pid); });
  if (s.phase === 'result') {
    const r = game.lastRound();
    syncFigs(true);
    if (r && !r.last) { stage.reveal(r, sortedIds(r), { static: true }); tableau = true; stage.pile = Math.max(0, game.eligible().length); }
    syncEnv(false);
    return;
  }
  if (s.phase === 'final' && s.lastStep) { lastTableau(lastPid(), false); syncEnv(false); return; }
  if (s.phase === 'final') { syncFigs(true); showFinal(false); return; }
  syncFigs(true);
}
const sortedIds = r => Object.keys(r.guesses).sort((a, b) => r.guesses[a] - r.guesses[b] || ((game.s.players[a]?.name || '') > (game.s.players[b]?.name || '') ? 1 : -1));

// ---------------------------------------------------------------- sequences
stage.onCue = (k, arg) => {
  if (k === 'sweep') sound.sweep(2);
  else if (k === 'land') sound.land();
  else if (k === 'run') sound.run();
  else if (k === 'win') sound.win();
  else if (k === 'gift') { sound.gift(); stage.pile = game.eligible().length; }
  else if (k === 'clasp') sound.clasp(arg);
  else if (k === 'lift') sound.lift();
};
function onRound() {
  tableau = false; stage.clearTableau();
  guessedBefore.clear();
  syncScene(); syncFigs();
  sound.round();
}
async function runReveal(r) {
  busy = true; updateBar();
  try {
    syncScene();
    const ids = sortedIds(r);
    sound.duck(7.5);
    ids.forEach((_, i) => setTimeout(() => sound.hop(i), (.25 + i * .06) * 1000));
    await stage.reveal(r, ids);
    tableau = true;
    game.revealDone();
  } finally { busy = false; syncScene(); updateBar(); }
}
function showFinal(animate) {
  finalShown = true;
  stage.clearTableau(); tableau = false;
  stage.scene = { kind: 'final', list: finalEntries() };
  stage.pile = 0;
  stage.final(game.playersAll(), { animate });
}
async function runFinal(pid) {
  busy = true; updateBar();
  try {
    stage.clearTableau(); tableau = false;
    // everyone with a gift goes to the tree; the last one steps forward
    const list = game.playersAll().map(p => ({ pid: p.pid, name: p.name, order: p.order, zone: p.pid === pid ? 'field' : 'tree', pose: 'idle', grey: false }));
    stage.layout(list);
    stage.scene = { kind: 'last' };
    sound.duck(pid ? 6 : 3);
    if (pid) await stage.lastGift(pid);
    if (!game.s.lastStep) { sound.finale(); showFinal(true); }
  } finally { busy = false; updateBar(); }
}
const lastPid = () => { const r = game.lastRound(); return r?.last ? r.winners[0] : null; };
// the last-gift picture without animation (after a reload, or when the envelope is skipped / undone)
function lastTableau(pid, animate) {
  const list = game.playersAll().map(p => ({ pid: p.pid, name: p.name, order: p.order, zone: p.pid === pid ? 'field' : 'tree', pose: 'idle', grey: false }));
  stage.clearTableau(); tableau = false;
  stage.layout(list, { initial: !animate }); stage.pile = 0;
  stage.scene = { kind: 'last' };
  if (pid) stage.lastGift(pid, { static: true });
}
// ---------------------------------------------------------------- envelopes on stage
function syncEnv(animate = true) {
  const e = game.s.envShow, key = e ? e.pid + ':' + e.num : null;
  if (key === envKey) return;
  envKey = key;
  if (e) {
    const p = game.s.players[e.pid];
    tableau = false;
    stage.showEnvelope({ ...e, name: p?.name || '?' }, { animate });
    stage.scene = { kind: 'env' };
    sound.hold(true);
    if (animate) sound.envelope();
  } else if (stage.env) {
    const wasLast = !!stage.env.last;
    stage.clearEnv(); sound.hold(false);
    if (!wasLast && game.s.phase === 'final') return;    // "Letztes Geschenk": the last-gift sequence takes over
    // back to the picture behind it: the result tableau, or the last gift
    const s = game.s;
    if (s.phase === 'result') { const r = game.lastRound(); syncScene(); syncFigs(true); if (r && !r.last) { stage.reveal(r, sortedIds(r), { static: true }); tableau = true; } }
    else if (s.phase === 'final' && s.lastStep) lastTableau(lastPid(), false);
  }
}
game.addEventListener('finale', () => { sound.hold(false); sound.finale(); showFinal(true); updateBar(); });

// ---------------------------------------------------------------- envelope picker (moderator)
const picker = $('#picker'), pkGrid = $('#pkGrid');
let pkPid = null, pkTyped = '';
const pickerOpen = () => !picker.hidden;
function openPicker(pid) {
  pkPid = pid; pkTyped = '';
  const p = game.s.players[pid], r = game.envStepRound(), taken = game.envAssigned(), free = game.envFree();
  $('#pkKick').textContent = r?.last ? 'Letztes Geschenk' : `Runde ${r?.round ?? ''}` + (r && r.winners.length > 1 ? `  ·  Gleichstand, ${r.winners.indexOf(pid) + 1} von ${r.winners.length}` : '');
  $('#pkTitle').textContent = `Umschlag für ${p?.name || '?'}`;
  const hint = $('#pkHint');
  hint.textContent = free.length ? 'Den Umschlag anklicken, den die Person gewählt hat – oder Nummer tippen und Enter drücken.' : 'Keine Umschläge mehr frei – bitte überspringen.';
  hint.classList.toggle('warn', !free.length);
  pkGrid.innerHTML = '';
  for (let n = 1; n <= ENV_COUNT; n++) {
    const b = document.createElement('button'); b.dataset.n = n;
    const im = document.createElement('img'); im.src = `./kuverts/${String(n).padStart(2, '0')}.png`; im.alt = '';
    const lb = document.createElement('span'); setOrd(lb, envLabel(n));
    b.append(im, lb);
    const t = taken.get(n);
    if (t) { b.disabled = true; const sm = document.createElement('small'); sm.textContent = t.name; b.append(sm); b.title = `${envLabel(n)} – vergeben an ${t.name}`; }
    else b.onclick = () => pickEnv(n);
    pkGrid.append(b);
  }
  showTyped();
  picker.hidden = false;
}
function closePicker() { picker.hidden = true; pkPid = null; pkTyped = ''; }
function pickEnv(n) {
  if (pkPid == null) return;
  if (!game.envFree().includes(n)) { toast(`${envLabel(n)} ist schon vergeben`); return; }
  const pid = pkPid; closePicker();
  game.assignEnv(pid, n);
}
function showTyped() {
  setOrd($('#pkTyped'), pkTyped ? envLabel(+pkTyped) : '');
  pkGrid.querySelectorAll('button').forEach(b => b.classList.toggle('typed', !!pkTyped && +b.dataset.n === +pkTyped));
}
function pickerKey(e) {
  if (/^[0-9]$/.test(e.key)) { pkTyped = (pkTyped + e.key).slice(-2); if (+pkTyped > ENV_COUNT) pkTyped = e.key; showTyped(); }
  else if (e.key === 'Backspace') { pkTyped = pkTyped.slice(0, -1); showTyped(); }
  else if (e.key === 'Enter') { const n = +pkTyped; if (n >= 1 && n <= ENV_COUNT) pickEnv(n); }
  else if (e.key === 'Escape') closePicker();
  e.preventDefault();
}
$('#pkCancel').onclick = closePicker;
$('#pkSkip').onclick = () => { const pid = pkPid; closePicker(); if (pid) game.skipEnv(pid); };
$('#envSkipBtn').onclick = () => { closePicker(); game.skipAllEnv(); };

// ---------------------------------------------------------------- control bar
const drawer = $('#drawer');
const mainBtn = $('#mainBtn'), otherBtn = $('#otherBtn'), reopenBtn = $('#reopenBtn');
function updateBar() {
  const a = game.mainAction(), ph = game.phase;
  mainBtn.textContent = a.label; mainBtn.disabled = !a.ok || busy; mainBtn.title = a.why || '';
  otherBtn.hidden = !['input', 'closed'].includes(ph);
  reopenBtn.hidden = ph !== 'closed';
  $('#envSkipBtn').hidden = a.id !== 'env';
  const info = [];
  if (a.why) info.push(a.why);
  if (a.note) info.push(a.note);
  else if (['input', 'closed'].includes(ph)) info.push(`${game.guessedCount()} von ${game.eligible().length} haben geschätzt`);
  else if (ph === 'lobby') info.push(`${game.playersAll().length} angemeldet`);
  const left = game.unusedQuestions().length;
  if (left < 3 && ph !== 'final') info.push(`nur noch ${left} Frage${left === 1 ? '' : 'n'}`);
  $('#barInfo').textContent = info.join(' · ');
}
function doMain() {
  sound.unlock();
  const a = game.mainAction(); if (!a.ok || busy) { if (a.why) toast(a.why); return; }
  if (a.id === 'start') game.startRound();
  else if (a.id === 'close') { game.close(); sound.closed(); }
  else if (a.id === 'reveal') { if (!game.reveal()) toast('Keine Schätzungen in dieser Runde'); }
  else if (a.id === 'next') { if (!game.next()) toast('Keine Fragen mehr übrig – bitte neue erfassen'); }
  else if (a.id === 'last' || a.id === 'finish') game.lastGift();
  else if (a.id === 'env') openPicker(a.pid);
  else if (a.id === 'finale') game.finishLast();
}
mainBtn.onclick = doMain;
otherBtn.onclick = () => { sound.unlock(); if (!game.otherQuestion()) toast('Keine weiteren Fragen übrig'); };
reopenBtn.onclick = () => game.reopen();
$('#fsBtn').onclick = () => { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen?.(); };
const soundLabels = () => { $('#musicBtn').textContent = sound.musicMuted ? 'Musik aus' : 'Musik an'; $('#fxBtn').textContent = sound.fxMuted ? 'Effekte aus' : 'Effekte an'; $('#musicBtn').classList.toggle('off', sound.musicMuted); $('#fxBtn').classList.toggle('off', sound.fxMuted); };
$('#musicBtn').onclick = () => { sound.unlock(); sound.musicMuted = !sound.musicMuted; soundLabels(); };
$('#fxBtn').onclick = () => { sound.unlock(); sound.setFxMuted(!sound.fxMuted); soundLabels(); if (!sound.fxMuted) sound.gift(); };
soundLabels();
addEventListener('keydown', e => {
  sound.unlock();
  if (pickerOpen()) { if (!e.target.closest?.('dialog')) pickerKey(e); return; }
  const tg = e.target; if (tg.closest && (tg.closest('input, textarea, select, dialog') || (!drawer.hidden && tg.closest('#drawer')))) return;
  if ([' ', 'Enter', 'ArrowRight', 'PageDown'].includes(e.key)) { e.preventDefault(); if (!e.repeat) doMain(); }
  if (e.key === 'f') $('#fsBtn').click();
});
addEventListener('pointerdown', () => sound.unlock());
document.querySelectorAll('#bar button').forEach(b => b.addEventListener('click', () => b.blur()));
let idleT; const wake = () => { document.body.classList.remove('idle'); clearTimeout(idleT); idleT = setTimeout(() => document.body.classList.add('idle'), 3500); };
addEventListener('mousemove', wake); wake();

const netEl = $('#net');
game.addEventListener('net', e => { const n = e.detail; netEl.className = 'net ' + n.status; netEl.textContent = n.status === 'online' ? 'online' : n.detail || n.status; });

// ---------------------------------------------------------------- settings drawer
$('#setBtn').onclick = () => { drawer.hidden = !drawer.hidden; renderDrawer(true); };
$('#drawerClose').onclick = () => { drawer.hidden = true; document.activeElement?.blur(); };
$('#creditsLink').onclick = e => { e.preventDefault(); $('#credits').showModal(); };
$('#creditsBtn').onclick = () => $('#credits').showModal();
$('#guestForm').onsubmit = e => { e.preventDefault(); const n = cleanName($('#guestName').value); if (!n) return; game.addGuest(n); $('#guestName').value = ''; };

function renderPlayers() {
  const ul = $('#pList');
  if (ul.contains(document.activeElement)) return;   // don't yank a field while someone types
  ul.innerHTML = '';
  const ph = game.phase;
  game.playersAll().forEach(p => {
    const li = document.createElement('li');
    const dot = document.createElement('i'); dot.className = 'dot ' + (p.guest ? 'guest' : game.online(p.pid) ? 'on' : '');
    dot.title = p.guest ? 'Gast (ohne Handy)' : game.online(p.pid) ? 'verbunden' : 'nicht verbunden';
    const nm = document.createElement('span'); nm.className = 'nm'; nm.textContent = p.name;
    const st = document.createElement('span'); st.className = 'st';
    st.textContent = p.won === 'last' ? 'Geschenk zuletzt' : p.won != null ? `Geschenk Runde ${p.won}` : game.isGuessed(p.pid) ? 'geschätzt' : '';
    li.append(dot, nm, st);
    if (p.guest && p.won == null && ph === 'input') {
      const inp = document.createElement('input'); inp.inputMode = 'decimal'; inp.placeholder = 'Schätzung'; inp.value = game.s.guesses[p.pid] != null ? fmt(game.s.guesses[p.pid]) : '';
      inp.onchange = () => { const v = parseNumber(inp.value); if (inp.value.trim() === '') game.setGuess(p.pid, null); else if (v == null) { inp.classList.add('bad'); return; } else game.setGuess(p.pid, v); inp.classList.remove('bad'); inp.value = v == null ? '' : fmt(v); };
      inp.onkeydown = e => { if (e.key === 'Enter') inp.blur(); };
      inp.onblur = () => setTimeout(renderPlayers, 50);
      li.append(inp);
    }
    const del = document.createElement('button'); del.textContent = 'Entfernen'; del.title = 'Aus dem Spiel nehmen';
    del.onclick = () => { if (confirm(`${p.name} aus dem Spiel entfernen?`)) game.removePlayer(p.pid); };
    li.append(del);
    ul.append(li);
  });
  $('#pCount').textContent = `(${game.playersAll().length}, davon ${game.eligible().length} ohne Geschenk)`;
  document.querySelectorAll('#drawer .code').forEach(e => { e.textContent = game.code; });
}
function renderQuestions(force = false) {
  const ol = $('#qList');
  if (!force && ol.contains(document.activeElement)) return;
  ol.innerHTML = '';
  const used = new Set(game.s.usedQ);
  game.questions.forEach(q => {
    const li = document.createElement('li');
    if (used.has(q.id)) li.classList.add('used'); if (q.id === game.s.qid && game.phase !== 'lobby') li.classList.add('current');
    const ta = document.createElement('textarea'); ta.value = q.text; ta.placeholder = 'Frage';
    const row = document.createElement('div'); row.className = 'row';
    const ans = document.createElement('input'); ans.className = 'ans'; ans.inputMode = 'decimal'; ans.placeholder = 'Lösung'; ans.value = fmt(q.answer);
    const unit = document.createElement('input'); unit.placeholder = 'Einheit'; unit.value = q.unit || '';
    const note = document.createElement('input'); note.placeholder = 'Quelle / Notiz'; note.value = q.note || '';
    const del = document.createElement('button'); del.textContent = 'Löschen';
    const tl = document.createElement('div'); tl.className = 'tagline'; tl.textContent = used.has(q.id) ? (q.id === game.s.qid ? 'aktuelle Frage' : 'schon gestellt') : 'noch offen';
    const save = () => {
      const v = parseNumber(ans.value);
      if (v == null) { ans.classList.add('bad'); return; }
      ans.classList.remove('bad'); Object.assign(q, { text: ta.value.trim() || q.text, answer: v, unit: unit.value.trim(), note: note.value.trim() });
      ans.value = fmt(v); game.saveQuestions();
    };
    [ta, ans, unit, note].forEach(e => e.onchange = save);
    del.onclick = () => { if (confirm('Diese Frage löschen?')) { game.questions.splice(game.questions.indexOf(q), 1); game.saveQuestions(); renderQuestions(true); } };
    row.append(ans, unit, note, del);
    li.append(ta, row, tl); ol.append(li);
  });
  const left = game.unusedQuestions().length;
  $('#qCount').textContent = `(${game.questions.length}, ${left} offen)`;
  const w = $('#qWarn'); w.hidden = left >= 3; w.textContent = left ? `Nur noch ${left} offene Frage${left === 1 ? '' : 'n'} – bei Bedarf neue erfassen.` : 'Alle Fragen sind gestellt. Bitte neue Fragen erfassen.';
}
function renderEnvs() {
  const ul = $('#eList'); ul.innerHTML = '';
  const taken = game.envAssigned();
  for (let n = 1; n <= ENV_COUNT; n++) {
    const li = document.createElement('li'), t = taken.get(n);
    const im = document.createElement('img'); im.src = `./kuverts/${String(n).padStart(2, '0')}.png`; im.alt = '';
    const no = document.createElement('span'); no.className = 'no'; setOrd(no, envLabel(n));
    const who = document.createElement('span'); who.className = 'who' + (t ? ' taken' : ''); who.textContent = t ? `${t.name} · ${t.last ? 'zuletzt' : 'Runde ' + t.round}` : 'frei';
    li.append(im, no, who);
    if (t) { const b = document.createElement('button'); b.textContent = 'Zurücknehmen'; b.onclick = () => { if (confirm(`${envLabel(n)} von ${t.name} zurücknehmen?`)) game.undoEnv(n); }; li.append(b); }
    ul.append(li);
  }
  $('#eCount').textContent = `(${ENV_COUNT - taken.size} von ${ENV_COUNT} frei)`;
}
function renderDrawer(force) { if (drawer.hidden) return; renderPlayers(); renderQuestions(force); renderEnvs(); }
$('#qAdd').onclick = () => { game.questions.push({ id: 'u' + Date.now().toString(36), text: 'Neue Frage?', answer: 1000, unit: '', note: '' }); game.saveQuestions(); renderQuestions(true); const tas = $('#qList').querySelectorAll('textarea'); tas[tas.length - 1]?.focus(); tas[tas.length - 1]?.select(); };
$('#qReset').onclick = () => { if (!confirm('Standardfragen wiederherstellen? Eigene Änderungen gehen verloren.')) return; game.questions = DEFAULT_QUESTIONS.map(q => ({ ...q })); game.saveQuestions(); renderQuestions(true); };
const ng = $('#newGame');
ng.onclick = () => {
  if (!ng.classList.contains('armed')) { ng.classList.add('armed'); ng.textContent = 'Wirklich alles zurücksetzen? Nochmals klicken'; setTimeout(() => { ng.classList.remove('armed'); ng.textContent = 'Neues Spiel …'; }, 5000); return; }
  resetGame();
};
function resetGame() {
  if (!confirm('Neues Spiel starten? Alle Anmeldungen, Schätzungen und Gewinner dieses Spiels werden gelöscht. Es gibt einen neuen Raumcode.')) return;
  try { game.peer?.destroy(); } catch { }
  game.newGame(); location.reload();
}
$('#resetBtn').onclick = resetGame;
setInterval(() => { $('#fps').textContent = `${Math.round(stage.fps.v)} fps`; if (!drawer.hidden) renderPlayers(); }, 1000);

// ---------------------------------------------------------------- wire it up
game.addEventListener('change', e => {
  if (e.detail === 'questions') { renderDrawer(); updateBar(); return; }
  if (!busy) syncScene();
  if (!busy) syncEnv();
  syncFigs(); updateBar(); renderDrawer();
});
game.addEventListener('presence', () => renderDrawer());
game.addEventListener('round', () => onRound());
game.addEventListener('reveal', e => runReveal(e.detail));
game.addEventListener('final', e => runFinal(e.detail));

syncScene(); restore(); updateBar();
game.startPeer();
