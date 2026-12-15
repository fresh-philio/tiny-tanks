// Fully synthesized sound effects (Web Audio). No audio files.
export class Sfx {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.muted = false;
    this.noiseBuf = null;
    this.lastClick = 0;
    this.lastPling = 0;
    this.pitchIdx = 0;
  }

  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.7;
      const comp = this.ctx.createDynamicsCompressor();
      this.master.connect(comp);
      comp.connect(this.ctx.destination);
      const len = this.ctx.sampleRate * 0.6;
      this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
  }

  setMuted(m) {
    this.muted = m;
    if (this.master) this.master.gain.value = m ? 0 : 0.7;
  }

  get ok() {
    return this.ctx && !this.muted && this.ctx.state === 'running';
  }

  noise(dur, type, freq, q, gain, when = 0, freqEnd = null) {
    const c = this.ctx;
    const t = c.currentTime + when;
    const src = c.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = c.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(freq, t);
    if (freqEnd) f.frequency.exponentialRampToValueAtTime(freqEnd, t + dur);
    f.Q.value = q;
    const g = c.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(this.master);
    src.start(t, Math.random() * 0.3);
    src.stop(t + dur + 0.02);
  }

  tone(type, f0, f1, dur, gain, when = 0) {
    const c = this.ctx;
    const t = c.currentTime + when;
    const o = c.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  click(isPlayer) {
    if (!this.ok) return;
    const now = this.ctx.currentTime;
    if (now - this.lastClick < 0.03) return;
    this.lastClick = now;
    const base = isPlayer ? 1500 : 1100;
    this.noise(0.03, 'bandpass', base + Math.random() * 300, 5, isPlayer ? 0.22 : 0.1);
    this.tone('square', 220 + Math.random() * 30, 150, 0.025, isPlayer ? 0.05 : 0.025);
  }

  shot(isPlayer, heavy = false) {
    if (!this.ok) return;
    const v = isPlayer ? 1 : 0.7;
    if (heavy) {
      this.tone('sawtooth', 120, 30, 0.35, 0.5);
      this.noise(0.3, 'lowpass', 1500, 0.7, 0.6, 0, 200);
    }
    this.tone('sawtooth', 190, 45, 0.22, 0.42 * v);
    this.tone('square', 95, 35, 0.2, 0.3 * v);
    this.noise(0.2, 'lowpass', 2600, 0.7, 0.55 * v, 0, 300);
  }

  // soft, dull "thump" when a bullet bounces off a wall (quiet on purpose)
  pling(final = false) {
    if (!this.ok) return;
    const now = this.ctx.currentTime;
    if (now - this.lastPling < 0.05) return;
    this.lastPling = now;
    const f = (final ? 95 : 125) + Math.random() * 12;
    this.tone('sine', f, f * 0.55, 0.085, final ? 0.09 : 0.12);
    this.noise(0.05, 'lowpass', 380, 0.6, final ? 0.05 : 0.07);
  }

  hit(dmg) {
    if (!this.ok) return;
    this.tone('triangle', 260, 90, 0.18, 0.4);
    this.noise(0.14 + dmg * 0.04, 'bandpass', 900, 1.2, 0.4);
  }

  blockBreak(stone) {
    if (!this.ok) return;
    this.noise(0.3, 'bandpass', stone ? 700 : 1100, 0.9, 0.55);
    this.tone('triangle', stone ? 120 : 170, 60, 0.18, 0.3);
    for (let i = 0; i < 4; i++) this.noise(0.04, 'bandpass', 1600 + Math.random() * 1600, 4, 0.2, 0.06 + i * 0.05);
  }

  boom() {
    if (!this.ok) return;
    this.tone('sawtooth', 130, 30, 0.6, 0.5);
    this.noise(0.6, 'lowpass', 1800, 0.7, 0.7, 0, 120);
  }

  clash() {
    if (!this.ok) return;
    this.noise(0.08, 'highpass', 3000, 1, 0.25);
    this.tone('sine', 1100, 700, 0.12, 0.15);
  }

  win() {
    if (!this.ok) return;
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      this.tone('triangle', f, f, 0.32, 0.22, i * 0.11);
      this.tone('sine', f * 2, f * 2, 0.2, 0.07, i * 0.11);
    });
  }

  lose() {
    if (!this.ok) return;
    [392, 330, 262, 196].forEach((f, i) => this.tone('triangle', f, f * 0.96, 0.34, 0.24, i * 0.17));
  }

  ui() {
    if (!this.ok) return;
    this.tone('sine', 880, 1180, 0.07, 0.12);
  }

  handle(ev, world) {
    switch (ev.type) {
      case 'click':
        this.click(ev.team !== 'enemy');
        break;
      case 'shot':
        this.shot(ev.team !== 'enemy', ev.heavy);
        break;
      case 'pling':
        this.pling(ev.final);
        break;
      case 'hit':
        this.hit(ev.dmg);
        break;
      case 'kill':
        this.boom();
        break;
      case 'blockBreak':
        this.blockBreak(ev.kind === 3);
        break;
      case 'blockDamage':
        this.hit(1);
        break;
      case 'clash':
        this.clash();
        break;
      case 'won':
      case 'p1win':
      case 'p2win':
        this.win();
        break;
      case 'lost':
        this.lose();
        break;
      case 'draw':
        this.clash();
        break;
      default:
    }
  }
}
