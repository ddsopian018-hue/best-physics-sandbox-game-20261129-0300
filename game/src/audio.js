// audio.js — synthesized WebAudio sounds only. No audio files, no network.
// Every sound is built from oscillators and filtered noise at call time.

export class SoundFX {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this._noiseBuffer = null;
  }

  ensure() {
    if (!this.ctx) {
      try {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return false;
        this.ctx = new AC();
      } catch {
        return false;
      }
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
    return true;
  }

  _noise() {
    if (!this._noiseBuffer) {
      const len = this.ctx.sampleRate * 0.5;
      this._noiseBuffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = this._noiseBuffer.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    }
    return this._noiseBuffer;
  }

  _tone(freq, dur, type, vol, slideTo = null, delay = 0) {
    if (!this.ctx || this.muted) return;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo !== null) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
    gain.gain.setValueAtTime(vol, t0);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    osc.connect(gain).connect(this.ctx.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  _burst(dur, vol, filterFreq, delay = 0) {
    if (!this.ctx || this.muted) return;
    const t0 = this.ctx.currentTime + delay;
    const src = this.ctx.createBufferSource();
    src.buffer = this._noise();
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = filterFreq;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(vol, t0);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    src.connect(filter).connect(gain).connect(this.ctx.destination);
    src.start(t0);
    src.stop(t0 + dur + 0.02);
  }

  click() { this._tone(660, 0.06, 'square', 0.08); }
  place() { this._tone(320, 0.09, 'triangle', 0.14, 180); }
  thud(power = 1) {
    this._burst(0.12, Math.min(0.35, 0.12 * power), 300);
    this._tone(90, 0.12, 'sine', Math.min(0.3, 0.1 * power), 45);
  }
  snap() {
    this._burst(0.08, 0.25, 2400);
    this._tone(1400, 0.07, 'square', 0.1, 500);
  }
  creak() { this._tone(180, 0.22, 'sawtooth', 0.05, 90); }
  boom() {
    this._burst(0.7, 0.5, 220);
    this._tone(70, 0.6, 'sine', 0.4, 28);
    this._burst(0.25, 0.3, 3000);
  }
  pop() { this._tone(520, 0.08, 'sine', 0.16, 900); }
  launch() {
    this._tone(220, 0.35, 'sawtooth', 0.12, 880);
    this._burst(0.3, 0.15, 1200);
  }
  success() {
    this._tone(523, 0.14, 'triangle', 0.16);
    this._tone(659, 0.14, 'triangle', 0.16, null, 0.12);
    this._tone(784, 0.24, 'triangle', 0.18, null, 0.24);
  }
  fail() {
    this._tone(330, 0.2, 'sawtooth', 0.1, 220);
    this._tone(220, 0.3, 'sawtooth', 0.1, 150, 0.18);
  }
}
