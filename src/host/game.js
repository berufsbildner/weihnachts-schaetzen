// The host is the only instance with the full game state. Players get a personal view only.
import { Peer } from 'peerjs';
import { DEFAULT_QUESTIONS } from '../shared/questions.js';
import { ROOM_LETTERS, hostId, peerOptions, cleanName, randomId } from '../shared/net.js';

const LS_GAME = 'bbx-xmas-game', LS_Q = 'bbx-xmas-questions-v2'   // v2: new fun-fact set (older stored lists are ignored);
export const PHASES = ['lobby', 'input', 'closed', 'reveal', 'result', 'final'];
// the gifts are vouchers in numbered envelopes Nº 01 … Nº 17; each round's winners pick one at the table
export const ENV_COUNT = 17;
export const envLabel = n => 'Nº ' + String(n).padStart(2, '0');

const newCode = () => { const a = new Uint8Array(4); crypto.getRandomValues(a); return Array.from(a, b => ROOM_LETTERS[b % ROOM_LETTERS.length]).join(''); };

export class Game extends EventTarget {
  constructor() {
    super();
    this.questions = this._loadQuestions();
    this.s = this._loadGame();
    if (!this.s) this.s = this._fresh();
    if (this.s.phase === 'reveal') this.s.phase = 'result';   // a reload mid-reveal lands on the result
    this.conns = new Map();         // conn -> pid
    this.net = { status: 'offline', detail: '' };
    this.save();
  }

  // ---------- persistence
  _fresh() {
    return { v: 1, code: newCode(), created: Date.now(), phase: 'lobby', round: 0, qid: null, usedQ: [], players: {}, order: 0, guesses: {}, rounds: [], garland: [], ended: false };
  }
  _loadGame() { try { const s = JSON.parse(localStorage.getItem(LS_GAME)); return s && s.v === 1 && s.code ? s : null; } catch { return null; } }
  _loadQuestions() {
    try { const q = JSON.parse(localStorage.getItem(LS_Q)); if (Array.isArray(q) && q.length) return q; } catch { }
    return DEFAULT_QUESTIONS.map(q => ({ ...q }));
  }
  save() { localStorage.setItem(LS_GAME, JSON.stringify(this.s)); }
  saveQuestions() { localStorage.setItem(LS_Q, JSON.stringify(this.questions)); this.changed('questions'); }
  changed(what = 'state') { this.save(); this.broadcast(); this.dispatchEvent(new CustomEvent('change', { detail: what })); }
  emit(type, detail) { this.dispatchEvent(new CustomEvent(type, { detail })); }

  // ---------- derived
  get phase() { return this.s.phase; }
  get code() { return this.s.code; }
  playersAll() { return Object.values(this.s.players).filter(p => !p.removed).sort((a, b) => a.order - b.order); }
  eligible() { return this.playersAll().filter(p => p.won == null); }
  question() { return this.questions.find(q => q.id === this.s.qid) || this.s.qSnap || null; }
  unusedQuestions() { return this.questions.filter(q => !this.s.usedQ.includes(q.id)); }
  lastRound() { return this.s.rounds[this.s.rounds.length - 1] || null; }
  guessedCount() { return this.eligible().filter(p => this.s.guesses[p.pid] != null).length; }
  isGuessed(pid) { return this.s.guesses[pid] != null; }
  // what the main button would do now
  mainAction() {
    const ph = this.s.phase, el = this.eligible().length;
    if (ph === 'lobby') return { id: 'start', label: 'Spiel starten', ok: el >= 2 && this.unusedQuestions().length > 0, why: el < 2 ? 'Mindestens 2 Mitspielende nötig' : (this.unusedQuestions().length ? '' : 'Keine Fragen übrig') };
    if (ph === 'input') return { id: 'close', label: 'Eingabe schliessen', ok: true };
    if (ph === 'closed') return { id: 'reveal', label: 'Auflösung starten', ok: this.guessedCount() > 0, why: this.guessedCount() ? '' : 'Niemand hat geschätzt – wieder öffnen oder andere Frage' };
    if (ph === 'reveal') return { id: 'wait', label: 'Auflösung läuft …', ok: false };
    if (ph === 'result' || (ph === 'final' && this.s.lastStep)) {
      // envelope step: one pick per winner, before anything else happens
      const pend = this.envPending();
      if (pend.length && this.envFree().length) {
        const r = this.envStepRound(), nm = this.s.players[pend[0]]?.name || '?';
        return { id: 'env', label: r.winners.length > 1 ? `Umschlag wählen (${nm})` : 'Umschlag wählen', ok: true, pid: pend[0] };
      }
      if (ph === 'final') return { id: 'finale', label: 'Abschluss', ok: true, note: pend.length ? 'Keine Umschläge mehr frei' : '' };
      const note = pend.length ? 'Keine Umschläge mehr frei' : '';
      if (el >= 2) return { id: 'next', label: 'Nächste Frage', ok: this.unusedQuestions().length > 0, why: this.unusedQuestions().length ? '' : 'Keine Fragen übrig – bitte im Einstellungs-Panel neue erfassen', note };
      if (el === 1) return { id: 'last', label: 'Letztes Geschenk vergeben', ok: true, note };
      return { id: 'finish', label: 'Abschluss', ok: true, note };
    }
    return { id: 'none', label: 'Frohe Weihnachten!', ok: false };
  }

  // ---------- players
  addPlayer(pid, name, guest = false) {
    name = cleanName(name); if (!name) return null;
    let p = this.s.players[pid];
    if (p) { p.name = name; p.removed = false; }
    else p = this.s.players[pid] = { pid, name, guest, order: ++this.s.order, won: null, joined: Date.now() };
    this.changed('players');
    return p;
  }
  addGuest(name) { return this.addPlayer('g-' + randomId(8), name, true); }
  removePlayer(pid) {
    const p = this.s.players[pid]; if (!p) return;
    p.removed = true; delete this.s.guesses[pid];
    this.s.garland = this.s.garland.filter(x => x !== pid);
    this.changed('players');
  }
  setGuess(pid, value, round = this.s.round) {
    const p = this.s.players[pid];
    if (!p || p.removed || p.won != null || this.s.phase !== 'input' || round !== this.s.round) return false;
    if (value == null) { delete this.s.guesses[pid]; this.changed('guess'); return true; }
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 1e15) return false;
    const first = this.s.guesses[pid] == null;
    this.s.guesses[pid] = value;
    this.changed('guess');
    if (first) this.emit('guessed', pid);
    return true;
  }

  // ---------- flow
  _pickQuestion() {
    const free = this.unusedQuestions(); if (!free.length) return null;
    const q = free[0];
    this.s.usedQ.push(q.id); this.s.qid = q.id; this.s.qSnap = { ...q };
    return q;
  }
  startRound() {
    if (this.eligible().length < 2) return false;
    if (!this._pickQuestion()) return false;
    this.s.round++; this.s.guesses = {}; this.s.phase = 'input';
    this.changed('round'); this.emit('round');
    return true;
  }
  otherQuestion() {
    if (!['input', 'closed'].includes(this.s.phase)) return false;
    if (!this._pickQuestion()) return false;
    this.s.guesses = {}; this.s.phase = 'input';
    this.changed('round'); this.emit('round');
    return true;
  }
  close() { if (this.s.phase !== 'input') return; this.s.phase = 'closed'; this.changed('phase'); }
  reopen() { if (this.s.phase !== 'closed') return; this.s.phase = 'input'; this.changed('phase'); }
  // compute the ranking and winners; the stage animates, then calls revealDone()
  reveal() {
    if (this.s.phase !== 'closed') return null;
    const q = this.question(); const el = this.eligible();
    const guesses = {}; el.forEach(p => { if (this.s.guesses[p.pid] != null) guesses[p.pid] = this.s.guesses[p.pid]; });
    const ids = Object.keys(guesses); if (!ids.length) return null;
    const devs = ids.map(id => Math.abs(guesses[id] - q.answer));
    const best = Math.min(...devs), eps = Math.max(1e-9, Math.abs(q.answer) * 1e-12);
    const winners = ids.filter((id, i) => devs[i] - best <= eps);
    const r = { round: this.s.round, qid: q.id, text: q.text, unit: q.unit, answer: q.answer, note: q.note, guesses, winners, dev: best, at: Date.now() };
    this.s.rounds.push(r);
    winners.forEach(id => { this.s.players[id].won = r.round; });
    this.s.phase = 'reveal';
    this.save(); this.dispatchEvent(new CustomEvent('change', { detail: 'phase' }));
    this.broadcast();
    this.emit('reveal', r);
    return r;
  }
  revealDone() { if (this.s.phase === 'reveal') { this.s.phase = 'result'; this.changed('phase'); } }
  // ---------- envelopes (stored per round: r.env = { pid: number, or 0 = skipped })
  envAssigned() {
    const m = new Map();
    for (const r of this.s.rounds) for (const [pid, n] of Object.entries(r.env || {})) if (n) m.set(n, { pid, round: r.round, last: !!r.last, name: this.s.players[pid]?.name || '?' });
    return m;
  }
  envFree() { const a = this.envAssigned(); return Array.from({ length: ENV_COUNT }, (_, i) => i + 1).filter(n => !a.has(n)); }
  envOf(pid) { for (const r of this.s.rounds) if (r.env?.[pid]) return r.env[pid]; return null; }
  // the round whose winners pick now: the result just shown, or the last gift
  envStepRound() {
    const ph = this.s.phase, r = this.lastRound();
    if (ph === 'result' && r && !r.last) return r;
    if (ph === 'final' && this.s.lastStep && r?.last) return r;
    return null;
  }
  envPending() {
    const r = this.envStepRound(); if (!r) return [];
    return r.winners.filter(id => !(r.env && id in r.env) && this.s.players[id] && !this.s.players[id].removed);
  }
  assignEnv(pid, num) {
    const r = this.envStepRound();
    if (!r || !this.envPending().includes(pid) || !this.envFree().includes(num)) return false;
    (r.env ||= {})[pid] = num;
    this.s.envShow = { pid, num, round: r.round, last: !!r.last };
    this.changed('env'); this.emit('envelope', this.s.envShow);
    return true;
  }
  skipEnv(pid) {
    const r = this.envStepRound(); if (!r || !this.envPending().includes(pid)) return false;
    (r.env ||= {})[pid] = 0; this.s.envShow = null;
    this.changed('env'); return true;
  }
  skipAllEnv() { const r = this.envStepRound(); if (!r) return false; for (const id of this.envPending()) (r.env ||= {})[id] = 0; this.s.envShow = null; this.changed('env'); return true; }
  // undo a pick (misclick): the envelope is free again; in the current step the winner picks anew
  undoEnv(num) {
    for (const r of this.s.rounds) for (const [pid, n] of Object.entries(r.env || {})) if (n === num) delete r.env[pid];
    if (this.s.envShow?.num === num) this.s.envShow = null;
    this.changed('env'); return true;
  }
  // "Abschluss" after the last gift's envelope: on to the final picture
  finishLast() {
    if (this.s.phase !== 'final' || !this.s.lastStep) return false;
    this.s.lastStep = false; this.s.envShow = null;
    this.changed('phase'); this.emit('finale');
    return true;
  }

  // "Nächste Frage": winners go to the garland, next round starts
  next() {
    if (this.s.phase !== 'result') return false;
    this.s.envShow = null;
    const r = this.lastRound(); if (r) r.winners.forEach(id => { if (!this.s.garland.includes(id)) this.s.garland.push(id); });
    if (this.eligible().length >= 2) return this.startRound();
    return false;
  }
  lastGift() {
    if (this.s.phase !== 'result') return false;
    const r = this.lastRound(); if (r) r.winners.forEach(id => { if (!this.s.garland.includes(id)) this.s.garland.push(id); });
    const el = this.eligible();
    if (el.length === 1) {
      const p = el[0];
      p.won = 'last';
      this.s.rounds.push({ round: this.s.round + 1, last: true, winners: [p.pid], at: Date.now() });
      this.s.garland.push(p.pid);
      this.s.lastStep = true;     // the last person still picks an envelope before the final picture
    }
    this.s.envShow = null;
    this.s.phase = 'final'; this.s.ended = true;
    this.changed('phase'); this.emit('final', el[0]?.pid || null);
    return true;
  }
  newGame() {
    this.s = this._fresh();
    this.save();
    this.dispatchEvent(new CustomEvent('change', { detail: 'new' }));
    this.restartPeer();
  }
  winnerList() {
    return this.s.rounds.map(r => ({ round: r.round, last: !!r.last, names: r.winners.map(id => this.s.players[id]?.name || '?'), envs: r.winners.map(id => r.env?.[id] || 0), text: r.text, answer: r.answer, unit: r.unit, dev: r.dev }));
  }

  // ---------- personal view for one phone
  view(pid) {
    const s = this.s, p = s.players[pid];
    const v = { t: 'state', code: s.code, phase: s.phase, round: s.round, joined: !!(p && !p.removed), removed: !!(p && p.removed) };
    if (!p || p.removed) return v;
    const el = this.eligible();
    v.name = p.name; v.won = p.won; v.eligible = p.won == null;
    const en = this.envOf(pid); if (en) v.env = en;
    v.count = { guessed: this.guessedCount(), total: el.length };
    const q = this.question();
    if (q && ['input', 'closed', 'reveal', 'result'].includes(s.phase)) v.q = { text: q.text, unit: q.unit };
    if (s.phase === 'reveal') { const r = this.lastRound(); v.myGuess = r?.guesses[pid] ?? null; v.played = !!r && pid in r.guesses; }
    else if (p.won == null) v.myGuess = s.guesses[pid] ?? null;
    if ((s.phase === 'result' || s.phase === 'final')) {
      const r = s.rounds.filter(x => !x.last).slice(-1)[0];
      if (r && s.phase === 'result') v.res = { round: r.round, text: r.text, answer: r.answer, unit: r.unit, myGuess: r.guesses[pid] ?? null, winners: r.winners.map(id => s.players[id]?.name || '?'), iWon: r.winners.includes(pid), dev: r.dev };
    }
    if (s.phase === 'final') v.final = { list: this.winnerList(), lastName: s.rounds.find(r => r.last) ? s.players[s.rounds.find(r => r.last).winners[0]]?.name : null, iLast: p.won === 'last' };
    return v;
  }

  // ---------- network (PeerJS, host side)
  startPeer() {
    this.destroyed = false; this.idTries = 0; this.idStart = Date.now();
    this._open();
    clearInterval(this.pingT);
    this.pingT = setInterval(() => { for (const c of this.conns.keys()) if (c.open) try { c.send({ t: 'ping' }); } catch { } }, 3000);
  }
  restartPeer() {
    try { this.peer?.destroy(); } catch { }
    this.conns.clear();
    this.startPeer();
  }
  _setNet(status, detail = '') { this.net = { status, detail }; this.emit('net', this.net); }
  _open() {
    clearTimeout(this.retryT);
    const code = this.s.code;
    const peer = this.peer = new Peer(hostId(code), peerOptions());
    this._setNet('connecting', 'Verbinde mit Vermittlung …');
    peer.on('open', () => { if (peer !== this.peer) return; this.idStart = Date.now(); this._setNet('online', ''); });
    peer.on('connection', conn => this._conn(conn));
    peer.on('disconnected', () => {
      if (peer !== this.peer || this.destroyed) return;
      this._setNet('connecting', 'Vermittlung getrennt – verbinde neu …');
      setTimeout(() => { if (peer === this.peer && !peer.destroyed && peer.disconnected) try { peer.reconnect(); } catch { } }, 2000);
    });
    peer.on('error', err => {
      if (peer !== this.peer) return;
      const t = err.type;
      if (t === 'unavailable-id') {
        // the broker still holds our old id for a while after a reload: try again every 3 s for ~90 s
        const waited = (Date.now() - this.idStart) / 1000;
        try { peer.destroy(); } catch { }
        if (waited < 95) { this._setNet('connecting', `Raum ${code} wird noch freigegeben … (${Math.round(waited)} s)`); this.retryT = setTimeout(() => this._open(), 3000); }
        else this._setNet('error', `Raum-ID ${hostId(code)} bleibt belegt. Läuft das Spiel noch in einem anderen Tab?`);
      } else if (['network', 'server-error', 'socket-error', 'socket-closed'].includes(t)) {
        this._setNet('connecting', 'Netzwerkfehler – neuer Versuch …');
        try { peer.destroy(); } catch { }
        this.retryT = setTimeout(() => this._open(), 3000);
      } else if (t === 'browser-incompatible') this._setNet('error', 'Dieser Browser kann kein WebRTC.');
      else console.warn('peer error', t, err);
    });
  }
  _conn(conn) {
    this.conns.set(conn, null);
    conn.on('data', d => this._msg(conn, d));
    const drop = () => { this.conns.delete(conn); this.emit('presence'); };
    conn.on('close', drop); conn.on('error', drop);
  }
  _msg(conn, d) {
    if (!d || typeof d !== 'object') return;
    if (d.t === 'hello') {
      const pid = String(d.pid || '').slice(0, 40); if (!pid) return;
      // one live connection per pid: close older ones
      for (const [c, id] of this.conns) if (id === pid && c !== conn) { this.conns.delete(c); try { c.close(); } catch { } }
      this.conns.set(conn, pid);
      const p = this.s.players[pid], name = cleanName(d.name);
      if (!p && name) this.addPlayer(pid, name);
      else if (p && !p.removed && name && name !== p.name) this.addPlayer(pid, name);
      this.emit('presence');
      this.sendTo(conn);
    } else if (d.t === 'name') {
      const pid = this.conns.get(conn); if (!pid) return;
      if (cleanName(d.name)) this.addPlayer(pid, d.name);
      this.sendTo(conn);
    } else if (d.t === 'guess') {
      const pid = this.conns.get(conn); if (!pid) return;
      const v = d.value === null ? null : Number(d.value);
      this.setGuess(pid, v, Number(d.round));
      this.sendTo(conn);
    }
  }
  sendTo(conn) { const pid = this.conns.get(conn); if (pid && conn.open) try { conn.send(this.view(pid)); } catch { } }
  broadcast() { for (const c of this.conns.keys()) this.sendTo(c); }
  online(pid) { for (const [c, id] of this.conns) if (id === pid && c.open) return true; return false; }
}
