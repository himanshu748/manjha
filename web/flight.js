import { guideHeight, closeness, stringStrength } from '../src/renderer/breath.js';

// Score on a fixed timeline even when several samples fall between paints.
// Only the eight seconds of play are simulated (at most 480 steps per flight).
const HZ = 60;
export const FLIGHT_SECONDS = 8;
export const REVIEW_AT = FLIGHT_SECONDS + 1.65;

export class PracticeFlight {
  constructor(tournament, index, rhythm, startMs, ghost) {
    this.tournament = tournament;
    this.index = index;
    this.rhythm = rhythm;
    this.startMs = startMs;
    this.tick = 0;
    this.held = true;
    this.lift = this.peak = 0.12;
    this.match = 0;
    this.path = ghost ? [this.lift] : null;
  }

  setHeld(held, ms) {
    // Settle the previous input first. A release between slow frames must
    // never turn the entire preceding interval into a descent.
    this.advance(ms);
    this.held = held;
  }

  visibility(hidden, ms) {
    if (hidden && this.hiddenAt == null) {
      this.setHeld(false, ms);
      this.hiddenAt = ms;
    } else if (!hidden && this.hiddenAt != null) {
      this.startMs += ms - this.hiddenAt;
      this.hiddenAt = null;
    }
  }

  advance(ms) {
    const elapsed = Math.max(0, ((this.hiddenAt ?? ms) - this.startMs) / 1000);
    const ticks = Math.floor(Math.min(FLIGHT_SECONDS, elapsed) * HZ + 1e-7);
    while (this.tick < ticks) {
      this.tick++;
      this.step(this.tick / HZ);
    }
    return elapsed;
  }

  step(t) {
    const { inhale, exhale } = this.rhythm;
    const velocity = this.held ? 0.76 / inhale : -0.76 / exhale;
    this.lift = Math.max(0.12, Math.min(0.88, this.lift + velocity / HZ));
    const goal = guideHeight(t, this.rhythm);
    const accuracy = closeness(this.lift, goal);
    this.match += accuracy;
    this.peak = Math.max(this.peak, this.lift);
    const match = this.match / this.tick;
    // A stationary kite near the bottom shouldn't earn a simulated heartbeat.
    const excursion = Math.min(1, (this.peak - 0.12) / 0.5);
    const sync = excursion * match * [0.46, 0.6, 0.73][this.index];
    const rise = [3, 7, 5][this.index] + 2 * Math.sin(t * 0.92);
    const pulse = 72 + rise;
    const base = excursion * stringStrength({ coherence: sync, rhythm: match, arousalBpm: rise });
    const duel = this.tournament.step(t, { base, accuracy, sync, lift: this.lift, pulse }, FLIGHT_SECONDS);
    if (this.path && this.tick % (HZ / 10) === 0) this.path.push(this.lift);
    this.frame = { t, goal, accuracy, sync, rise, pulse, duel };
  }
}
