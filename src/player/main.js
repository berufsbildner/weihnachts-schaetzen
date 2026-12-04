import './player.css';
import { setOrd, ORD_CSS } from '../shared/ord.js';
document.head.append(Object.assign(document.createElement('style'), { textContent: ORD_CSS }));
import { Peer } from 'peerjs';
import { hostId, peerOptions, cleanCode, cleanName, randomId } from '../shared/net.js';
import { logoSketchSVG, setSketchFavicon } from '../shared/logo-sketch.js';
import { parseNumber, fmt } from '../shared/numbers.js';

const $ = s => document.querySelector(s);
$('#logo').innerHTML = logoSketchSVG();
setSketchFavicon();
$('#bg').style.backgroundImage = `url("${new URL('./bg.jpg', location.href)}")`;

// ---------------------------------------------------------------- identity: a random id in localStorage, no account
const LS = { pid: 'bbx-xmas-pid', name: 'bbx-xmas-name', room: 'bbx-xmas-room', pending: 'bbx-xmas-pending' };
let pid = localStorage.getItem(LS.pid);
if (!pid) { pid = 'p-' + randomId(14); localStorage.setItem(LS.pid, pid); }
const url = new URL(location.href);
let room = cleanCode(url.searchParams.get('r') || localStorage.getItem(LS.room) || '');
let name = cleanName(localStorage.getItem(LS.name) || '');
let st = null;                 // last state from the host
let renaming = false;

// ---------------------------------------------------------------- connection (only to the host), reconnect every 2 s
let peer = null, conn = null, lastSeen = 0, retryT = 0, connecting = false;
const connEl = $('#conn');
const status = (txt, ok = false) => { connEl.textContent = txt; connEl.classList.toggle('ok', ok); };
const isOpen = () => conn && conn.open;

function ensurePeer() {
  if (peer && !peer.destroyed) { if (peer.disconnected) try { peer.reconnect(); } catch { } return peer; }
  peer = new Peer(peerOptions());
  peer.on('error', err => {
    if (err.type === 'peer-unavailable') status(`Raum ${room} nicht erreichbar – neuer Versuch …`);
    else if (['network', 'server-error', 'socket-error', 'socket-closed', 'disconnected'].includes(err.type)) status('Netzwerk weg – neuer Versuch …');
    else console.warn(err.type, err);
    connecting = false; schedule();
  });
  peer.on('disconnected', () => { if (!isOpen()) schedule(); });
  peer.on('close', () => { peer = null; schedule(); });
  return peer;
}
function connect() {
  clearTimeout(retryT); retryT = 0;
  if (!room || isOpen() || connecting) return;
  connecting = true;
  status('verbinde …');
  const p = ensurePeer();
  const go = () => {
    if (isOpen()) { connecting = false; return; }
    try { conn?.close(); } catch { }
    const c = conn = p.connect(hostId(room), { reliable: true, serialization: 'json' });
    const to = setTimeout(() => { if (!c.open && c === conn) { connecting = false; try { c.close(); } catch { } schedule(); } }, 9000);
    c.on('open', () => {
      clearTimeout(to); connecting = false; lastSeen = Date.now();
      status('verbunden', true);
      c.send({ t: 'hello', pid, name });
      flushPending();
    });
    c.on('data', onData);
    c.on('close', () => { if (c === conn) { connecting = false; status('Verbindung unterbrochen – neuer Versuch …'); schedule(); } });
    c.on('error', () => { if (c === conn) { connecting = false; schedule(); } });
  };
  if (p.open) go(); else p.once('open', go);
}
function schedule() { if (retryT) return; retryT = setTimeout(() => { retryT = 0; connect(); }, 2000); }
function send(m) { if (isOpen()) { try { conn.send(m); return true; } catch { } } return false; }
// watchdog: the host pings every 3 s; silence for 10 s means the channel is dead even if nobody said so
setInterval(() => {
  if (isOpen() && Date.now() - lastSeen > 10000) { status('Verbindung hängt – neuer Versuch …'); try { conn.close(); } catch { } conn = null; connecting = false; schedule(); }
  if (!isOpen() && !connecting && room) schedule();
}, 1000);
document.addEventListener('visibilitychange', () => { if (!document.hidden && !isOpen()) { connecting = false; connect(); } });
addEventListener('online', () => { connecting = false; connect(); });

function onData(d) {
  lastSeen = Date.now();
  if (!d || d.t !== 'state') return;
  const prev = st; st = d;
  // a pending guess that the host has now stored is done
  const pend = getPending();
  if (pend && (st.round !== pend.round || st.phase !== 'input' || st.myGuess === pend.value)) localStorage.removeItem(LS.pending);
  render(prev);
}

// ---------------------------------------------------------------- guesses: stored until the host has them
const getPending = () => { try { return JSON.parse(localStorage.getItem(LS.pending)); } catch { return null; } };
function flushPending() { const p = getPending(); if (p && st && st.phase === 'input' && st.round === p.round) send({ t: 'guess', round: p.round, value: p.value }); }

// ---------------------------------------------------------------- screens
const screens = ['sJoin', 'sName', 'sWait', 'sGuess', 'sInfo', 'sResult', 'sFinal', 'sRemoved'];
const show = id => screens.forEach(s => { $('#' + s).hidden = s !== id; });

function envCards() {
  const n = st?.env;
  document.querySelectorAll('.env-card').forEach(c => {
    c.hidden = !n; if (!n) return;
    const nn = String(n).padStart(2, '0'), im = c.querySelector('img');
    if (!im.src.endsWith(`/kuverts/${nn}.png`)) im.src = `./kuverts/${nn}.png`;
    setOrd(c.querySelector('.no'), 'Nº ' + nn);
  });
}
function render(prev) {
  if (st) envCards();
  if (!room) return show('sJoin');
  if (!st) { if (!name) return show('sName'); $('#waitTitle').textContent = 'Einen Moment …'; $('#waitText').textContent = `Verbinde mit Raum ${room}.`; $('#renameBtn').hidden = true; return show('sWait'); }
  if (st.removed) return show('sRemoved');
  if (!st.joined || renaming) { if (!$('#nameIn').value) $('#nameIn').value = name; return show('sName'); }
  const ph = st.phase;
  $('#renameBtn').hidden = ph !== 'lobby';
  if (ph === 'lobby') {
    $('#waitTitle').textContent = `Hallo ${st.name}!`;
    $('#waitText').textContent = 'Du bist dabei. Gleich kommt die erste Frage – schau zur Leinwand.';
    return show('sWait');
  }
  if (ph === 'input' && st.eligible) {
    const fresh = !prev || prev.round !== st.round || prev.phase !== 'input' || prev.q?.text !== st.q?.text || $('#sGuess').hidden;
    $('#roundLbl').textContent = `Runde ${st.round} · ${st.count.guessed} von ${st.count.total} haben geschätzt`;
    $('#qText').textContent = st.q?.text || '';
    $('#unitLbl').textContent = st.q?.unit ? `Deine Schätzung in ${st.q.unit}` : 'Deine Schätzung';
    if (fresh) {
      const pend = getPending();
      const v = pend && pend.round === st.round ? pend.value : st.myGuess;
      $('#guessIn').value = v != null ? fmt(v) : '';
      updatePreview();
    }
    updateSaved();
    return show('sGuess');
  }
  if (ph === 'input' || ph === 'closed' || ph === 'reveal') {
    $('#infoRound').textContent = st.round ? `Runde ${st.round}` : '';
    $('#infoQ').textContent = st.q?.text || '';
    const mine = st.myGuess != null ? `Deine Schätzung: ${fmt(st.myGuess)}${st.q?.unit ? ' ' + st.q.unit : ''}.` : '';
    if (!st.eligible && ph !== 'reveal') { $('#infoTitle').textContent = 'Du hast schon ein Geschenk'; $('#infoText').textContent = 'Lehn dich zurück und schau zu, wer als Nächstes gewinnt.'; }
    else if (ph === 'input') { $('#infoTitle').textContent = 'Gleich geht’s los'; $('#infoText').textContent = 'Warte auf die nächste Frage.'; }
    else if (ph === 'closed') { $('#infoTitle').textContent = 'Eingabe geschlossen'; $('#infoText').textContent = mine || 'Diesmal ohne deine Schätzung.'; }
    else { $('#infoTitle').textContent = 'Schau auf die Leinwand!'; $('#infoText').textContent = st.played ? 'Die Auflösung läuft. ' + mine : 'Die Auflösung läuft.'; }
    return show('sInfo');
  }
  if (ph === 'result' && st.res) {
    const r = st.res, u = r.unit ? ' ' + r.unit : '';
    $('#resRound').textContent = `Runde ${r.round}`;
    $('#resQ').textContent = r.text;
    const val = (el, v) => { el.textContent = v == null ? '–' : fmt(v); if (v != null && r.unit) { const sm = document.createElement('small'); sm.textContent = r.unit; el.append(sm); } };
    val($('#resAns'), r.answer);
    val($('#resMine'), r.myGuess);
    val($('#resDev'), r.myGuess != null ? Math.abs(r.myGuess - r.answer) : null);
    $('#resWinLbl').textContent = r.winners.length > 1 ? 'Am nächsten (Gleichstand)' : 'Am nächsten';
    $('#resWin').textContent = r.winners.join(' & ');
    $('#winBanner').hidden = !r.iWon;
    if (r.iWon && !(prev && prev.phase === 'result' && prev.res?.round === r.round && prev.res?.iWon)) confetti();
    return show('sResult');
  }
  if (ph === 'final' && st.final) {
    const f = st.final;
    $('#finalText').textContent = f.iLast ? 'Das letzte Geschenk gehört dir – hol es dir!' : 'Danke fürs Mitspielen. Das waren die Geschenke des Abends:';
    const ol = $('#finalList'); ol.innerHTML = '';
    f.list.forEach(w => { const li = document.createElement('li'); const sp = document.createElement('span'); sp.textContent = w.last ? 'Zuletzt' : `Runde ${w.round}`; li.append(sp, setOrd(document.createElement('bdi'), w.names.map((n, i) => w.envs?.[i] ? `${n} · Nº ${String(w.envs[i]).padStart(2, '0')}` : n).join(' & '))); ol.append(li); });
    if (f.iLast && !(prev && prev.phase === 'final')) confetti();
    return show('sFinal');
  }
  $('#waitTitle').textContent = 'Einen Moment …'; $('#waitText').textContent = ''; show('sWait');
}

function updatePreview() {
  const raw = $('#guessIn').value, v = parseNumber(raw), p = $('#preview');
  p.classList.toggle('bad', !!raw.trim() && v == null);
  p.textContent = '';
  if (!raw.trim()) p.innerHTML = '&nbsp;';
  else if (v == null) p.textContent = 'Das ist keine Zahl, die ich lesen kann.';
  else { const b = document.createElement('b'); b.textContent = fmt(v) + (st?.q?.unit ? ' ' + st.q.unit : ''); p.append('Wird gespeichert als ', b); }
  $('#guessBtn').disabled = v == null;
}
function updateSaved() {
  const el = $('#savedLbl'), pend = getPending();
  if (pend && st && pend.round === st.round) { el.hidden = false; el.className = 'saved pending'; el.textContent = isOpen() ? 'Wird gesendet …' : `Noch nicht gesendet (${fmt(pend.value)}) – wird geschickt, sobald die Verbindung steht.`; }
  else if (st && st.myGuess != null) { el.hidden = false; el.className = 'saved'; el.textContent = `✓ Gespeichert: ${fmt(st.myGuess)}${st.q?.unit ? ' ' + st.q.unit : ''}. Du kannst sie ändern, bis die Eingabe schliesst.`; }
  else el.hidden = true;
  $('#guessBtn').textContent = st && st.myGuess != null ? 'Schätzung ändern' : 'Schätzung senden';
}

// ---------------------------------------------------------------- forms
$('#joinForm').onsubmit = e => { e.preventDefault(); const c = cleanCode($('#codeIn').value); if (c.length !== 4) return; room = c; localStorage.setItem(LS.room, room); url.searchParams.set('r', room); history.replaceState(null, '', url); render(); connect(); };
$('#codeIn').oninput = e => { e.target.value = cleanCode(e.target.value); };
$('#nameForm').onsubmit = e => {
  e.preventDefault(); const n = cleanName($('#nameIn').value); if (!n) return;
  name = n; localStorage.setItem(LS.name, name); renaming = false;
  if (!send({ t: 'name', name })) connect();
  if (st) { st.joined = true; st.name = name; }
  $('#waitTitle').textContent = `Hallo ${name}!`; $('#waitText').textContent = 'Du bist angemeldet.'; show('sWait');
  render();
};
$('#renameBtn').onclick = () => { renaming = true; $('#nameIn').value = name; render(); $('#nameIn').focus(); };
$('#rejoinBtn').onclick = () => { send({ t: 'name', name: name || 'Gast' }); };
$('#guessIn').oninput = updatePreview;
$('#guessForm').onsubmit = e => {
  e.preventDefault();
  const v = parseNumber($('#guessIn').value); if (v == null || !st) return;
  localStorage.setItem(LS.pending, JSON.stringify({ round: st.round, value: v }));
  send({ t: 'guess', round: st.round, value: v });
  $('#guessIn').value = fmt(v); updatePreview(); updateSaved();
  $('#guessIn').blur();
};

// ---------------------------------------------------------------- confetti for winners
function confetti() {
  const cv = $('#confetti'), ctx = cv.getContext('2d'), dpr = Math.min(2, devicePixelRatio || 1);
  cv.width = innerWidth * dpr; cv.height = innerHeight * dpr; ctx.scale(dpr, dpr);
  const cols = ['#C8462F', '#C8462F', '#24242C', '#E7DABB', '#9C927C'];   // the accent, ink and paper greys
  const ps = Array.from({ length: 160 }, () => ({ x: innerWidth / 2 + (Math.random() - .5) * 80, y: innerHeight * .35, vx: (Math.random() - .5) * 13, vy: -Math.random() * 13 - 4, r: Math.random() * 6, vr: (Math.random() - .5) * .4, w: 6 + Math.random() * 7, h: 4 + Math.random() * 5, c: cols[(Math.random() * cols.length) | 0] }));
  const t0 = performance.now();
  if (navigator.vibrate) try { navigator.vibrate([120, 60, 220]); } catch { }
  const step = t => {
    const age = (t - t0) / 1000; ctx.clearRect(0, 0, innerWidth, innerHeight);
    for (const p of ps) { p.vy += .32; p.vx *= .99; p.x += p.vx; p.y += p.vy; p.r += p.vr; ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r); ctx.globalAlpha = Math.max(0, 1 - Math.max(0, age - 3) / 1.5); ctx.fillStyle = p.c; ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h); ctx.restore(); }
    if (age < 4.6) requestAnimationFrame(step); else ctx.clearRect(0, 0, innerWidth, innerHeight);
  };
  requestAnimationFrame(step);
}

// ---------------------------------------------------------------- start
if (room) { localStorage.setItem(LS.room, room); if (!url.searchParams.get('r')) { url.searchParams.set('r', room); history.replaceState(null, '', url); } }
render();
if (room) connect();
window.__player = { get state() { return st; }, get pid() { return pid; }, get open() { return isOpen(); } };
