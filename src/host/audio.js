// Small, light, pitched sounds that follow the hands (style no. 18): kalimba per join and per guess,
// glockenspiel ticks for the sweeping pointer, a vibraphone chord when the answer lands, a soft tap per clasp,
// a harp run for the finale. All synthesised with Web Audio; starts after the first click or key press.
const D = 293.66;                                         // D4, the piece is in D major
const MAJ = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24, 26, 28];   // pentatonic steps, climbing
const hz = semi => D * Math.pow(2, semi / 12);
import { SONGS, chordTones } from './songs.js';
const MUSIC_GAIN = .32, DUCK = .12;

class Sound {
  // music and sound effects are switched separately: _muted = music off, fxMuted = effects off (both remembered)
  constructor() {
    this.ctx = null; this.music = null;
    this._muted = localStorage.getItem('bbx-xmas-music') === 'off'; this.fxMuted = localStorage.getItem('bbx-xmas-fx') === 'off';
  }
  get musicMuted() { return this._muted; }
  set musicMuted(m) { this._muted = m; localStorage.setItem('bbx-xmas-music', m ? 'off' : 'on'); if (this.mus) this.mus.gain.setTargetAtTime(m ? 0 : this.musLevel(), this.now(), .08); }
  setFxMuted(m) { this.fxMuted = m; localStorage.setItem('bbx-xmas-fx', m ? 'off' : 'on'); }
  get muted() { return this._muted && this.fxMuted; }
  set muted(m) { this.musicMuted = m; this.setFxMuted(m); }
  unlock() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    try {
      const ctx = this.ctx = new (window.AudioContext || window.webkitAudioContext)();
      this.out = ctx.createGain(); this.out.gain.value = .55;
      const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 3;
      // a short room so the plucks do not sound dry
      const conv = ctx.createConvolver(), len = ctx.sampleRate * 1.4, ir = ctx.createBuffer(2, len, ctx.sampleRate);
      for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2); }
      conv.buffer = ir; this.wet = ctx.createGain(); this.wet.gain.value = .18;
      this.out.connect(comp); this.out.connect(conv); conv.connect(this.wet); this.wet.connect(comp); comp.connect(ctx.destination);
      // the music has its own bus (quiet, ducked during the reveal), into the same room
      this.mus = ctx.createGain(); this.mus.gain.value = 0; this.mus.connect(this.out);
      this.startMusic();
    } catch { this.ctx = null; }
  }
  // music notes (dest = music bus) only depend on the music switch (its bus gain), effects on the effects switch
  can(dest) { return dest && dest === this.mus ? !!this.ctx && this.ctx.state === 'running' : this.ok; }
  get ok() { return this.ctx && !this.fxMuted && this.ctx.state === 'running'; }
  now() { return this.ctx.currentTime; }

  // a tone: partials [[ratio, gain]], exponential decay
  tone(f, { t = 0, dur = .8, gain = .2, partials = [[1, 1]], type = 'sine', attack = .004, at = null, dest = null } = {}) {
    if (!this.can(dest)) return;
    const c = this.ctx, t0 = at ?? this.now() + t, g = c.createGain();
    g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(gain, t0 + attack); g.gain.exponentialRampToValueAtTime(.0001, t0 + dur);
    g.connect(dest || this.out);
    for (const [r, a] of partials) {
      const o = c.createOscillator(), og = c.createGain(); o.type = type; o.frequency.value = f * r; og.gain.value = a;
      o.connect(og); og.connect(g); o.start(t0); o.stop(t0 + dur + .05);
    }
  }
  noise({ t = 0, dur = .2, gain = .1, f0 = 800, f1 = 3000, q = .8, type = 'bandpass', at = null, dest = null, decay = false } = {}) {
    if (!this.can(dest)) return;
    const c = this.ctx, t0 = at ?? this.now() + t, n = Math.ceil(c.sampleRate * dur), b = c.createBuffer(1, n, c.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    const s = c.createBufferSource(); s.buffer = b;
    const fl = c.createBiquadFilter(); fl.type = type; fl.Q.value = q; fl.frequency.setValueAtTime(f0, t0); fl.frequency.exponentialRampToValueAtTime(f1, t0 + dur);
    const g = c.createGain(); g.gain.setValueAtTime(0, t0);
    if (decay) { g.gain.linearRampToValueAtTime(gain, t0 + .003); g.gain.exponentialRampToValueAtTime(.0001, t0 + dur); }
    else { g.gain.linearRampToValueAtTime(gain, t0 + dur * .3); g.gain.linearRampToValueAtTime(0, t0 + dur); }
    s.connect(fl); fl.connect(g); g.connect(dest || this.out); s.start(t0); s.stop(t0 + dur + .02);
  }
  kalimba(f, t = 0, gain = .18) { this.tone(f, { t, dur: .9, gain, partials: [[1, 1], [5.4, .12], [2, .08]] }); this.tone(f * 8, { t, dur: .03, gain: gain * .25 }); }
  glock(f, t = 0, gain = .08) { this.tone(f, { t, dur: .9, gain, partials: [[1, 1], [2.76, .35], [5.4, .12]] }); }
  marimba(f, t = 0, gain = .16) { this.tone(f, { t, dur: .5, gain, partials: [[1, 1], [4, .2], [10, .03]] }); }
  vib(f, t = 0, gain = .1, dur = 2.4) { this.tone(f, { t, dur, gain, partials: [[1, 1], [4, .08]], attack: .01 }); }

  // ---- cues
  pop(i = 0) { this.tone(420, { dur: .09, gain: .07 }); this.tone(880, { t: .02, dur: .12, gain: .05 }); this.kalimba(hz(MAJ[i % MAJ.length]), .05, .14); }
  join(i) { this.pop(i); }
  guessed(i) { this.kalimba(hz(MAJ[(i + 2) % MAJ.length]), 0, .16); }
  round() { [0, 4, 7].forEach((s, k) => this.marimba(hz(s - 12), k * .07, .12)); this.noise({ dur: .35, gain: .04, f0: 600, f1: 3000 }); }
  closed() { this.marimba(hz(7 - 12), 0, .14); this.marimba(hz(-12), .12, .14); }
  hop(i) { this.marimba(hz(MAJ[i % 8] - 12), 0, .1); }
  sweep(dur = 2) {                                        // a filtered breath left → right with glock ticks slowing down
    this.noise({ dur, gain: .045, f0: 500, f1: 4000, q: 1.2 });
    let t = 0, k = 0; while (t < dur - .05) { this.glock(hz(MAJ[k % 6] + 12), t, .05); k++; t += .07 + .2 * Math.pow(t / dur, 2); }
  }
  land() { [0, 4, 7, 11, 14].forEach((s, k) => this.vib(hz(s), k * .015, .085)); this.tone(D / 2, { dur: .5, gain: .2 }); }
  run() { this.noise({ dur: .4, gain: .035, f0: 1200, f1: 5000 }); }
  win() { [0, 4, 7, 12, 16].forEach((s, k) => this.kalimba(hz(s), k * .06, .15)); }
  gift() { this.tone(520, { dur: .07, gain: .06 }); this.glock(hz(19), .05, .08); this.glock(hz(24), .14, .07); }
  clasp(k) { this.noise({ dur: .05, gain: .06, f0: 900, f1: 600, q: 1, type: 'lowpass' }); this.kalimba(hz(MAJ[k % MAJ.length]), 0, .1); }
  lift() { [0, 4, 7, 12, 16, 19, 24].forEach((s, k) => this.tone(hz(s), { t: k * .045, dur: 1.6, gain: .09, partials: [[1, 1], [2, .3], [3, .1]], type: 'triangle' })); [0, 4, 7, 11].forEach(s => this.vib(hz(s - 12), .3, .07, 3.2)); }
  // an envelope is opened: a paper rustle and a calm rising glockenspiel third
  envelope() { this.noise({ dur: .35, gain: .05, f0: 2500, f1: 1200, q: .7 }); this.noise({ t: .18, dur: .25, gain: .035, f0: 3500, f1: 1800, q: .7 }); [7, 11, 14, 19].forEach((x, k) => this.glock(hz(x + 12), .3 + k * .11, .07)); }
  finale() { for (let k = 0; k < 10; k++) this.tone(hz(MAJ[k]), { t: k * .05, dur: 1.2, gain: .07, partials: [[1, 1], [2, .2]], type: 'triangle' }); }

  // ---- background music: a look-ahead scheduler that plays one bar at a time (melody on a music box,
  // oom-pah bass and soft chords, sleigh bells on the eighths, a light kick and a tap); loops through SONGS
  musLevel() { return this.ducked ? MUSIC_GAIN * DUCK : this.held ? MUSIC_GAIN * .4 : MUSIC_GAIN; }
  // a softer level while an envelope is on screen (people read the voucher aloud)
  hold(on) { this.held = on; if (this.mus && !this._muted && !this.ducked) this.mus.gain.setTargetAtTime(this.musLevel(), this.now(), .4); }
  startMusic() {
    if (this.music || !this.ctx) return;
    this.music = { song: 0, bar: 0, t: this.now() + .3 };
    this.mus.gain.setTargetAtTime(this._muted ? 0 : MUSIC_GAIN, this.now(), .8);
    this.musTimer = setInterval(() => this.pump(), 120);
  }
  pump() {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const m = this.music;
    if (m.t < this.now()) m.t = this.now() + .05;          // after a pause (tab hidden, suspended), pick up cleanly
    while (m.t < this.now() + .6) {
      const song = SONGS[m.song], bar = song.bars[m.bar], beat = 60 / song.bpm;
      const len = bar.notes.reduce((a, n) => a + n[1], 0);
      this.playBar(song, bar, m.t, beat, len);
      m.t += len * beat;
      if (++m.bar >= song.bars.length) { m.bar = 0; m.song = (m.song + 1) % SONGS.length; m.t += beat * 2; }
    }
  }
  playBar(song, bar, t0, beat, len) {
    const dest = this.mus, { root, tones } = chordTones(bar.chord);
    // melody: a music box an octave up
    let t = t0;
    for (const [n, d] of bar.notes) {
      if (n != null) this.tone(hz(n + 12), { at: t, dur: Math.min(1.4, d * beat * 1.6 + .25), gain: .2, partials: [[1, 1], [2, .22], [3, .06], [4.2, .04]], type: 'triangle', dest });
      t += d * beat;
    }
    const waltz = len === 3;
    for (let k = 0; k < len; k++) {
      const tb = t0 + k * beat;
      // bass: root on 1, fifth on 3 (or oom-pah-pah in 3/4)
      if (k === 0 || (!waltz && k === 2)) this.tone(hz(root - 24 + (k === 2 ? 7 : 0)), { at: tb, dur: beat * 1.4, gain: .3, partials: [[1, 1], [2, .35], [3, .1]], type: 'sine', dest });
      else tones.forEach(s => this.tone(hz(s - 12 + (s > 7 ? -12 : 0)), { at: tb, dur: beat * .55, gain: .045, partials: [[1, 1], [2, .15]], type: 'triangle', dest }));
      // light percussion: a soft kick on 1 (and 3), a muted tap on the backbeat
      if (k === 0 || (!waltz && k === 2)) this.tone(90, { at: tb, dur: .16, gain: .22, dest });
      if ((!waltz && (k === 1 || k === 3)) || (waltz && k > 0)) this.noise({ at: tb, dur: .06, gain: .07, f0: 1800, f1: 1200, q: 1.5, decay: true, dest });
      // sleigh bells on the eighths, stronger on the beat
      for (const h of [0, .5]) this.noise({ at: tb + h * beat, dur: .11, gain: (h ? .035 : .06) * song.bells, f0: 7000, f1: 9000, q: .6, type: 'highpass', decay: true, dest });
    }
  }
  // quieter for `sec` seconds (the reveal), then back up
  duck(sec) {
    if (!this.mus) return;
    clearTimeout(this.duckT); this.ducked = true;
    if (!this._muted) this.mus.gain.setTargetAtTime(MUSIC_GAIN * DUCK, this.now(), .15);
    this.duckT = setTimeout(() => { this.ducked = false; if (!this._muted) this.mus.gain.setTargetAtTime(this.musLevel(), this.now(), .7); }, sec * 1000);
  }
}
export const sound = new Sound();
