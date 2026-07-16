import * as THREE from 'three';
import { AssetManager } from '../core/AssetManager';
import { ENEMIES } from '../config/Enemies';
import type { WaveDef } from '../config/Waves';
import { Enemy } from '../entities/Enemy';

interface SpawnGroup {
  meshKey: string;
  enemyId: string;
  remaining: number;
  interval: number;
  timer: number;
  delay: number;
}

export interface WaveCallbacks {
  onReachCore: (enemy: Enemy) => void;
  onKilled: (enemy: Enemy) => void;
}

/**
 * WaveManager — spawns a wave's enemies on schedule, owns the live enemy list, advances each
 * enemy, and reports the two ways an enemy leaves play: reaching the core (damages it) or dying
 * (drops its reward). A wave is complete once every scheduled enemy has spawned and none remain.
 */
export class WaveManager {
  readonly enemies: Enemy[] = [];

  private readonly scene: THREE.Scene;
  private readonly assets: AssetManager;
  private waypoints: THREE.Vector3[] = [];
  private groups: SpawnGroup[] = [];
  private active = false;
  private _total = 0;
  private hpMul = 1;
  private speedMul = 1;

  constructor(scene: THREE.Scene, assets: AssetManager) {
    this.scene = scene;
    this.assets = assets;
  }

  async prime(): Promise<void> {
    // Preload every distinct enemy mesh referenced by the roster (variants share meshes).
    const keys = [...new Set(Object.values(ENEMIES).map((e) => e.meshKey))];
    await this.assets.preload(keys);
  }

  setWaypoints(waypoints: THREE.Vector3[]): void {
    this.waypoints = waypoints;
  }

  start(wave: WaveDef, hpMul = 1, speedMul = 1): void {
    this.groups = wave.groups.map((grp) => ({
      meshKey: ENEMIES[grp.enemy].meshKey,
      enemyId: grp.enemy,
      remaining: grp.count,
      interval: grp.interval,
      timer: 0,
      delay: grp.delay,
    }));
    this._total = wave.groups.reduce((sum, g) => sum + g.count, 0);
    this.hpMul = hpMul;
    this.speedMul = speedMul;
    this.active = true;
  }

  get spawnsDone(): boolean {
    return this.groups.every((g) => g.remaining <= 0);
  }

  /** Total enemies this wave will spawn. */
  get total(): number {
    return this._total;
  }

  /** Enemies still to spawn plus those currently alive. */
  get remaining(): number {
    const toSpawn = this.groups.reduce((sum, g) => sum + Math.max(0, g.remaining), 0);
    return toSpawn + this.enemies.length;
  }

  isComplete(): boolean {
    return this.active && this.spawnsDone && this.enemies.length === 0;
  }

  update(dt: number, camera: THREE.Camera, cb: WaveCallbacks): void {
    if (this.active) this.updateSpawns(dt);

    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      e.update(dt, camera);

      if (e.dead) {
        cb.onKilled(e);
        e.dispose(this.scene);
        this.enemies.splice(i, 1);
      } else if (e.reachedCore) {
        cb.onReachCore(e);
        e.dispose(this.scene);
        this.enemies.splice(i, 1);
      }
    }
  }

  private updateSpawns(dt: number): void {
    for (const g of this.groups) {
      if (g.remaining <= 0) continue;
      if (g.delay > 0) {
        g.delay -= dt;
        continue;
      }
      g.timer -= dt;
      if (g.timer <= 0) {
        this.spawnOne(g);
        g.remaining -= 1;
        g.timer = g.interval;
      }
    }
  }

  private spawnOne(g: SpawnGroup): void {
    const def = ENEMIES[g.enemyId];
    const obj = this.assets.instance(g.meshKey);
    this.scene.add(obj);
    const enemy = new Enemy(def, obj, this.waypoints, this.scene, this.hpMul, this.speedMul);
    this.enemies.push(enemy);
  }

  /** Remove all enemies immediately (wave abort / new game). */
  clear(): void {
    for (const e of this.enemies) e.dispose(this.scene);
    this.enemies.length = 0;
    this.groups = [];
    this.active = false;
  }
}
