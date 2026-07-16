import * as THREE from 'three';

/**
 * Loop — a single requestAnimationFrame driver. Callbacks receive a clamped delta time
 * (seconds) so a stall (e.g. tab backgrounded) never produces a huge time step that
 * teleports entities. Update callbacks run in registration order, before render callbacks.
 */
export class Loop {
  private readonly clock = new THREE.Clock();
  private readonly updates: Array<(dt: number, elapsed: number) => void> = [];
  private rafId = 0;
  private running = false;

  /** Register a per-frame callback. Returns an unsubscribe function. */
  add(cb: (dt: number, elapsed: number) => void): () => void {
    this.updates.push(cb);
    return () => {
      const i = this.updates.indexOf(cb);
      if (i >= 0) this.updates.splice(i, 1);
    };
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.clock.start();
    const tick = (): void => {
      if (!this.running) return;
      const dt = Math.min(this.clock.getDelta(), 0.05);
      const elapsed = this.clock.elapsedTime;
      for (const cb of this.updates) cb(dt, elapsed);
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  stop(): void {
    this.running = false;
    cancelAnimationFrame(this.rafId);
    this.clock.stop();
  }
}
