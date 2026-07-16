import * as THREE from 'three';

const easeOutBack = (t: number): number => {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
};

type State = 'in' | 'idle' | 'out';
export type ResourceType = 'gold' | 'wood' | 'ore';

/**
 * Resource — a collectible crystal/bundle/chunk (gold, wood, or ore). Pops into existence with an
 * elastic scale, idles with a gentle bob and spin, and on collection pops upward and shrinks away.
 * Collection uses transform only (no opacity), so the shared material can stay shared across
 * instances.
 */
export class Resource {
  readonly object: THREE.Object3D;
  readonly col: number;
  readonly row: number;
  readonly value: number;
  readonly type: ResourceType;

  private state: State = 'in';
  private inT = 0;
  private outT = 0;
  private readonly baseY: number;
  private readonly phase: number;
  private onDone: (() => void) | null = null;

  constructor(object: THREE.Object3D, col: number, row: number, value: number, baseY: number, type: ResourceType = 'gold') {
    this.object = object;
    this.col = col;
    this.row = row;
    this.value = value;
    this.baseY = baseY;
    this.type = type;
    this.phase = Math.random() * Math.PI * 2;
    this.object.scale.setScalar(0.001);
    this.object.position.y = baseY;
  }

  get collecting(): boolean {
    return this.state === 'out';
  }

  /** Begin the collection animation; `onDone` fires when it finishes (for removal). */
  collect(onDone: () => void): void {
    if (this.state === 'out') return;
    this.state = 'out';
    this.outT = 0;
    this.onDone = onDone;
  }

  update(dt: number, elapsed: number): void {
    switch (this.state) {
      case 'in': {
        this.inT = Math.min(this.inT + dt / 0.32, 1);
        this.object.scale.setScalar(Math.max(0.001, easeOutBack(this.inT)));
        this.object.rotation.y = elapsed * 0.8 + this.phase;
        if (this.inT >= 1) this.state = 'idle';
        break;
      }
      case 'idle': {
        this.object.position.y = this.baseY + Math.sin(elapsed * 2 + this.phase) * 0.06;
        this.object.rotation.y = elapsed * 0.8 + this.phase;
        break;
      }
      case 'out': {
        this.outT = Math.min(this.outT + dt / 0.34, 1);
        // Pop up to 1.5x, then shrink to nothing while rising.
        const s = this.outT < 0.35 ? 1 + (this.outT / 0.35) * 0.5 : 1.5 * (1 - (this.outT - 0.35) / 0.65);
        this.object.scale.setScalar(Math.max(0, s));
        this.object.position.y = this.baseY + this.outT * 0.9;
        this.object.rotation.y += dt * 12;
        if (this.outT >= 1 && this.onDone) {
          const cb = this.onDone;
          this.onDone = null;
          cb();
        }
        break;
      }
    }
  }
}
