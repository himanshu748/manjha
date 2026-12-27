// Sound cues, so the game can be played with eyes closed or by ear alone.
// A rising tone means breathe in, a falling tone means breathe out.
export class Cues {
  constructor() {
    this.ctx = null;
  }

  stop() {
    if (this.ctx) this.ctx.close().catch(() => {});
    this.ctx = null;
  }

  resume() {
    try {
      if (!this.ctx) this.ctx = new AudioContext();
      if (this.ctx.state === 'suspended') this.ctx.resume();
    } catch {
      this.ctx = null;
    }
  }

  _tone(from, to, seconds, gain = 0.06, type = 'sine') {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(from, t);
    osc.frequency.linearRampToValueAtTime(to, t + seconds);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + Math.min(0.6, seconds / 3));
    g.gain.exponentialRampToValueAtTime(0.0001, t + seconds);
    osc.connect(g).connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + seconds + 0.05);
  }

  breath(inhale, seconds) {
    if (inhale) this._tone(220, 330, seconds * 0.95, 0.035);
    else this._tone(330, 196, seconds * 0.95, 0.035);
  }

  chime(freq = 880) {
    this._tone(freq, freq, 0.35, 0.05, 'triangle');
  }

  win() {
    this._tone(523, 523, 0.18, 0.06, 'triangle');
    setTimeout(() => this._tone(659, 659, 0.18, 0.06, 'triangle'), 150);
    setTimeout(() => this._tone(784, 784, 0.4, 0.06, 'triangle'), 300);
  }

  lose() {
    this._tone(330, 147, 0.7, 0.05, 'sawtooth');
  }
}
