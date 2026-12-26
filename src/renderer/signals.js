// Adapts decoded SmartSpectra Metrics into the few things the game uses,
// and provides a clearly labeled synthetic signal for demo mode.

const HAPPY = 5; // presage.smartspectra.ExpressionType.HAPPY

/** Pull trace points, rates and the latest smile confidence out of one Metrics packet. */
export function readMetrics(m) {
  const out = { trace: [], breathRate: [], pulseRate: [], hrv: [], prq: [], smile: null };
  if (!m) return out;
  const b = m.breathing || {};
  out.trace = (b.upperTrace || []).map((p) => ({ value: p.value, timestamp: Number(p.timestamp) }));
  out.breathRate = (b.rate || []).map((p) => ({ value: p.value, stable: p.stable, timestamp: Number(p.timestamp) }));
  const c = m.cardio || {};
  const pulse = m.pulse || {};
  const rates = (c.pulseRate && c.pulseRate.length ? c.pulseRate : pulse.rate) || [];
  out.pulseRate = rates.map((p) => ({ value: p.value, stable: p.stable, timestamp: Number(p.timestamp) }));
  out.hrv = (c.hrv || []).map((h) => ({ value: h.rmssd, stable: h.stable, timestamp: Number(h.timestamp) }));
  out.prq = (pulse.pulseRespirationQuotient || []).map((p) => ({ value: p.value, timestamp: Number(p.timestamp) }));
  const exprs = (m.face && m.face.expression) || [];
  for (const e of exprs) {
    for (const s of e.scores || []) {
      if (s.type === HAPPY && Number.isFinite(s.confidence)) out.smile = s.confidence;
    }
  }
  return out;
}

/**
 * Demo signal: a breathing-like wave that starts near 14 breaths a minute and
 * slowly settles toward the guide, plus a pulse that follows it. Used only with --demo,
 * and the game shows a "Demo signal" badge whenever it is on.
 */
export class DemoSignal {
  constructor(onPacket, { rateHz = 30, packetMs = 500 } = {}) {
    this.onPacket = onPacket;
    this.rateHz = rateHz;
    this.packetMs = packetMs;
    this.phase = 0;
    this.timer = null;
    this.startUs = 0;
    this.lastUs = 0;
  }
  start() {
    this.startUs = Date.now() * 1000;
    this.lastUs = this.startUs;
    this.timer = setInterval(() => this.tick(), this.packetMs);
  }
  stop() {
    clearInterval(this.timer);
    this.timer = null;
  }
  tick() {
    const nowUs = Date.now() * 1000;
    const stepUs = 1e6 / this.rateHz;
    const trace = [];
    for (let t = this.lastUs + stepUs; t <= nowUs; t += stepUs) {
      const elapsed = (t - this.startUs) / 1e6;
      const bpm = Math.max(6, 14 - elapsed / 12); // settles over about 1.5 minutes
      this.phase += (2 * Math.PI * bpm) / 60 / this.rateHz;
      const v = Math.sin(this.phase - Math.PI / 2) + 0.08 * (Math.random() - 0.5);
      trace.push({ value: v, timestamp: t });
      this.lastUs = t;
    }
    const elapsed = (nowUs - this.startUs) / 1e6;
    const bpm = Math.max(6, 14 - elapsed / 12);
    // Pulse: a resting level that settles, a heart-breath swing that grows as
    // breathing slows (about 2 s behind the breath), and one stressful spell.
    const settle = 78 - Math.min(8, elapsed / 15);
    const swing = Math.min(5, Math.max(0.5, (14 - bpm) * 0.7));
    const stress = elapsed > 95 && elapsed < 125 ? 16 * Math.sin(((elapsed - 95) / 30) * Math.PI) : 0;
    const lagPhase = this.phase - ((2 * Math.PI * bpm) / 60) * 2;
    const hr = settle + swing * Math.sin(lagPhase - Math.PI / 2) + stress + (Math.random() - 0.5) * 0.6;
    this.onPacket({
      trace,
      breathRate: elapsed > 8 ? [{ value: bpm + (Math.random() - 0.5) * 0.4, stable: true, timestamp: nowUs }] : [],
      pulseRate: elapsed > 4 ? [{ value: hr, stable: elapsed > 10, timestamp: nowUs }] : [],
      hrv: [],
      prq: [],
      smile: Math.random() < 0.02 ? 85 : 5,
    });
  }
}
