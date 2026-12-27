// Pure duel rules. No camera, rendering, randomness or wall clock in the scoring path.
import { pechWinner } from './breath.js';
export const DURATION = 3;
export const rivals = [
  { name: 'Rookie', hue: 194, strategy: 'Match the ring for a steady cut.' },
  { name: 'Trickster', hue: 280, strategy: 'Ignore the fake dive. Stay inside the ring.' },
  { name: 'Rooftop King', hue: 220, strategy: 'Build sync before the final pull.' },
];
export const percent = (x) => Math.round(100 * x);
const clamp = (n) => Math.min(1, Math.max(0, n));
export function opponent(index) {
  const type = index % rivals.length;
  return {
    ...rivals[type],
    type,
    tier: Math.floor(index / 3),
    ph: index * 2,
    yv: 0.49,
    x: 0,
    fall: 0,
    strength: 0,
    state: 'flying',
    fought: false,
    dive: 0,
  };
}
export function startFight(rival, now) {
  rival.state = 'pech';
  rival.fought = true;
  return { rival, started: now, frames: [], counter: 0, guard: 0, elapsed: 0 };
}
export function stepFight(fight, now, { base, accuracy, sync, lift, pulse }) {
  const r = fight.rival;
  const delta = now - fight.started;
  const t = delta > DURATION - 1e-8 ? DURATION : Math.max(0, delta);
  const dt = Math.max(0, t - fight.elapsed);
  // Trickster bluffs early, then changes direction. Guard only the ring, never chase the feint.
  const feint = Math.max(0, Math.min(t, 2) - Math.max(fight.elapsed, 0.5));
  if (r.type === 1) fight.guard += (feint * accuracy) / 1.5;
  // Rebuild up to 16 points during the final 1.2 seconds, even from behind.
  const late = Math.min(dt, Math.max(0, t - 1.8));
  fight.counter = clamp(fight.counter + ((accuracy - 0.5) * 2 * late) / 1.2);
  fight.elapsed = t;
  const p = t / DURATION;
  r.dive = [0, Math.sin(p * 3 * Math.PI), p][r.type];
  const pressure = [0.36 + 0.04 * p, 0.59 + 0.09 * r.dive - 0.12 * fight.guard, 0.4 + 0.27 * p * p][r.type];
  r.strength = clamp(pressure + Math.min(0.12, r.tier * 0.04));
  const strength = clamp(base + 0.16 * fight.counter);
  const frame = {
    t,
    accuracy,
    sync,
    lift,
    pulse,
    base,
    strength,
    rival: r.strength,
    dive: r.dive,
    guard: r.type === 1 ? 0.12 * fight.guard : 0,
    margin: percent(strength) - percent(r.strength),
  };
  const last = fight.frames.at(-1);
  if (!last || t - last.t >= 0.049 || t === DURATION) fight.frames.push(frame);
  if (t < DURATION) return { frame, left: DURATION - t };
  const won = pechWinner(strength, r.strength) === 'you';
  const result = {
    name: r.name,
    type: r.type,
    frames: fight.frames,
    won,
    final: frame,
    comeback: won && fight.frames.some((f) => f.margin < 0 && f.t >= 1.5),
  };
  r.state = won ? 'cut' : 'flying';
  r.cutY = r.y;
  return { frame, left: 0, result };
}
export function verdict(result) {
  const f = result.final;
  const bonus = percent(f.strength) - percent(f.base);
  const margin =
    f.margin === 0 ? 'Tie goes to you' : (result.won ? 'Won' : 'Lost') + ' by ' + Math.abs(f.margin) + ' pts';
  return margin + ' · ' + percent(f.base) + ' base + ' + bonus + ' finish vs ' + percent(f.rival);
}
export function hintFor(r, sync) {
  return r.type === 2 && sync == null ? 'Breath only. Stay in the ring for the final pull.' : r.strategy;
}

// Flight time advances only while steering is available. Rival arrival never depends on frame rate or canvas width.
export class Tournament {
  constructor(scene, first = 5, interval = 14) {
    this.scene = scene;
    this.next = first;
    this.interval = interval;
    this.history = [];
    this.fight = null;
    scene.rivals = [];
    scene.lost = scene.burstAt = scene.snap = null;
    scene.kiteY = null;
    scene.storm = 0;
    scene.lanterns = [];
    scene.nextLanternT = 0;
  }
  restart(now) {
    if (this.fight) this.fight = startFight(this.fight.rival, now);
  }
  step(t, inputs, end = 150) {
    const scene = this.scene;
    const until = this.next - t;
    if (!this.r && until <= 5 && this.next + DURATION <= end) {
      this.r = opponent(this.history.length);
      scene.rivals = [this.r];
    }
    const r = this.r;
    if (!r) return { strength: inputs.base };
    if (until > 1e-8) {
      r.approach = true;
      r.x = scene.w * (0.535 + (0.43 * until) / 5);
      r.yv = 0.54 + 0.19 * Math.sin(until * (r.type === 1 ? 2.5 : 0.88));
      r.strength = [0.36, 0.59, 0.4][r.type] + 0.04 * r.tier;
      return { strength: inputs.base, approach: r, until };
    }
    const started = !this.fight;
    if (started) {
      r.approach = false;
      this.fight = startFight(r, this.next);
    }
    const { frame, left, result } = stepFight(this.fight, t, inputs);
    if (result) {
      this.history.push(result);
      this.next = t + this.interval - DURATION;
      this.fight = this.r = null;
      const x = result.won ? r.x : scene.kiteXFrac * scene.w;
      const y = (result.won ? r.y : scene.kiteY) ?? scene.h * 0.5;
      if (!scene.reducedMotion) {
        scene.snap = { x, y, t: 0, won: result.won };
        if (result.won) scene.burst(x, y, '#ffd23f', 52);
        else scene.loseKite(x, y);
      } else if (result.won) scene.rivals = [];
    }
    return { strength: frame.strength, rival: r, started, left, result, frame };
  }
}
