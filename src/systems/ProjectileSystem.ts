import * as THREE from 'three';
import { COMBAT } from '../config/GameConfig';
import { AssetManager } from '../core/AssetManager';
import { Effects } from '../effects/Effects';
import type { Enemy } from '../entities/Enemy';

const FORWARD = new THREE.Vector3(0, 0, 1);
const AIM_HEIGHT = 0.4; // aim at the enemy's body, not its feet

interface Projectile {
  object: THREE.Object3D;
  meshKey: string;
  active: boolean;
  target: Enemy | null;
  targetPos: THREE.Vector3;
  speed: number;
  damage: number;
  splash: number;
  impactColor: number;
}

/**
 * ProjectileSystem — pooled projectiles that home toward their target enemy (or its last known
 * position if it dies mid-flight), orient to their flight direction, and on impact apply damage
 * (plus splash for the cannon) and spawn an impact effect. Meshes are pooled per key.
 */
export class ProjectileSystem {
  private readonly scene: THREE.Scene;
  private readonly assets: AssetManager;
  private readonly effects: Effects;

  private readonly active: Projectile[] = [];
  private readonly freeByKey = new Map<string, THREE.Object3D[]>();

  constructor(scene: THREE.Scene, assets: AssetManager, effects: Effects) {
    this.scene = scene;
    this.assets = assets;
    this.effects = effects;
  }

  async prime(): Promise<void> {
    await this.assets.preload(['proj_arrow', 'proj_cannonball', 'proj_ice_shard']);
  }

  spawn(meshKey: string, from: THREE.Vector3, target: Enemy, damage: number, splash = 0, impactColor = 0xffd98a): void {
    const object = this.acquire(meshKey);
    object.position.copy(from);
    object.visible = true;
    this.active.push({
      object,
      meshKey,
      active: true,
      target,
      targetPos: new THREE.Vector3().copy(target.position).setY(target.position.y + AIM_HEIGHT),
      speed: COMBAT.projectileSpeed[meshKey] ?? 9,
      damage,
      splash,
      impactColor,
    });
  }

  update(dt: number, enemies: Enemy[]): void {
    for (let i = this.active.length - 1; i >= 0; i--) {
      const p = this.active[i];

      if (p.target && !p.target.dead) {
        p.targetPos.copy(p.target.position).setY(p.target.position.y + AIM_HEIGHT);
      } else {
        p.target = null; // fly on to the last known point and fizzle
      }

      const pos = p.object.position;
      const dir = new THREE.Vector3().subVectors(p.targetPos, pos);
      const dist = dir.length();
      const step = p.speed * dt;

      if (dist <= Math.max(COMBAT.hitRadius, step)) {
        this.impact(p, enemies);
        this.release(p);
        this.active.splice(i, 1);
        continue;
      }

      dir.multiplyScalar(1 / dist);
      pos.addScaledVector(dir, step);
      p.object.quaternion.setFromUnitVectors(FORWARD, dir);
    }
  }

  private impact(p: Projectile, enemies: Enemy[]): void {
    this.effects.burst(p.object.position, p.impactColor, 7, { speed: 2.4, life: 0.4, size: 0.2 });

    if (p.splash > 0) {
      for (const e of enemies) {
        if (e.dead) continue;
        if (e.position.distanceTo(p.object.position) <= p.splash) e.damage(p.damage);
      }
    } else if (p.target && !p.target.dead) {
      p.target.damage(p.damage);
    }
  }

  private acquire(meshKey: string): THREE.Object3D {
    const pool = this.freeByKey.get(meshKey);
    const reused = pool?.pop();
    if (reused) return reused;
    const obj = this.assets.instance(meshKey);
    this.scene.add(obj);
    return obj;
  }

  private release(p: Projectile): void {
    p.object.visible = false;
    let pool = this.freeByKey.get(p.meshKey);
    if (!pool) {
      pool = [];
      this.freeByKey.set(p.meshKey, pool);
    }
    pool.push(p.object);
  }

  /** Deactivate and hide all in-flight projectiles (e.g. wave ended). */
  clear(): void {
    for (const p of this.active) this.release(p);
    this.active.length = 0;
  }
}
