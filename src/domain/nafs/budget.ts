/**
 * Keeps personalisation cheap. It measures its own cost and, when the device is struggling,
 * stops and lets the existing order stand for a while. Nothing runs in the background: work
 * happens only when a screen asks for an order. (Stopping under pressure is the idea of
 * Background Intelligence `bgi/resources.py`.)
 */
export const BUDGET = {
  /** One ranking may take this long before it counts as slow. */
  slowMs: 12,
  /** This many slow ones in a row pause the learned part. */
  strikes: 3,
  pauseMs: 60_000,
  samples: 40,
};

export interface Usage { runs: number; p50: number; p95: number; paused: boolean; pauses: number }

export class Governor {
  private costs: number[] = [];
  private strikes = 0;
  private until = 0;
  private runs = 0;
  private pauses = 0;
  private clock: () => number;
  constructor(clock: () => number = () => performance.now()) { this.clock = clock; }

  get open() { return this.clock() >= this.until; }

  measure<T>(work: () => T): T {
    const t = this.clock();
    try { return work(); } finally { this.note(this.clock() - t); }
  }
  private note(ms: number) {
    this.runs++;
    this.costs.push(ms);
    if (this.costs.length > BUDGET.samples) this.costs.shift();
    this.strikes = ms > BUDGET.slowMs ? this.strikes + 1 : 0;
    if (this.strikes >= BUDGET.strikes) {
      this.until = this.clock() + BUDGET.pauseMs;
      this.strikes = 0;
      this.pauses++;
    }
  }
  usage(): Usage {
    const s = [...this.costs].sort((a, b) => a - b);
    const q = (p: number) => (s.length ? s[Math.min(s.length - 1, Math.floor(p * s.length))] : 0);
    return { runs: this.runs, p50: q(0.5), p95: q(0.95), paused: !this.open, pauses: this.pauses };
  }
}

/** What the browser says about the device. Used on the device only, never stored or sent. */
export interface Device { memoryGb?: number; cores?: number; saveData?: boolean }
export const isLightDevice = (d: Device) => d.saveData === true || (d.memoryGb !== undefined && d.memoryGb <= 4) || (d.cores !== undefined && d.cores <= 2);
