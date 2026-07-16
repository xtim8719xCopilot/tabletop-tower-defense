import * as THREE from 'three';
import type { EnemyDef } from '../config/Enemies';
import { COMBAT } from '../config/GameConfig';
import { HealthBar } from './HealthBar';

const FLASH_TIME = 0.16;
const WHITE = new THREE.Color(1, 1, 1);

interface MatRec {
  mat: THREE.MeshStandardMaterial;
  baseEmissive: THREE.Color;
  baseIntensity: number;
}

/**
 * Enemy — follows the path waypoints from the spawn portal to the core, turning smoothly to face
 * travel, hovering if it flies. It owns per-instance materials (so a hit-flash doesn't bleed onto
 * other enemies) and a health bar that only appears once it has taken damage.
 */
export class Enemy {
  readonly object: THREE.Object3D;
  readonly def: EnemyDef;
  hp: number;
  readonly maxHp: number;
  dead = false;
  reachedCore = false;

  private readonly waypoints: THREE.Vector3[];
  private wpIndex = 1;
  private readonly groundY: number;
  private readonly headOffset: number;
  private readonly rotor: THREE.Object3D | null;
  private readonly healthBar: HealthBar;
  private readonly mats: MatRec[] = [];

  private facing = 0;
  private time = 0;
  private flashT = 0;
  private slowT = 0;
  private slowMul = 1;
  private readonly speedMul: number;

  constructor(
    def: EnemyDef,
    object: THREE.Object3D,
    waypoints: THREE.Vector3[],
    scene: THREE.Scene,
    hpMul = 1,
    speedMul = 1,
  ) {
    this.def = def;
    this.object = object;
    this.waypoints = waypoints;
    this.hp = def.hp * hpMul;
    this.speedMul = speedMul;
    this.maxHp = this.hp;
    this.groundY = waypoints[0].y;
    const scale = def.scale ?? 1;
    object.scale.setScalar(scale);
    const big = def.id === 'golem' || def.id === 'warlord' || def.id === 'juggernaut';
    const baseHead = def.flying
      ? COMBAT.droneHover + 0.6
      : big
        ? 1.75
        : def.id === 'brute'
          ? 1.35
          : def.id === 'sprite'
            ? 0.6
            : 1.05;
    this.headOffset = baseHead * scale;
    this.rotor = object.getObjectByName('Rotor') ?? null;

    // Per-instance materials for independent hit-flash.
    object.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      m.material = Array.isArray(m.material) ? m.material.map((mm) => mm.clone()) : m.material.clone();
      const list = Array.isArray(m.material) ? m.material : [m.material];
      for (const mat of list) {
        const sm = mat as THREE.MeshStandardMaterial;
        if (sm.isMeshStandardMaterial) {
          this.mats.push({ mat: sm, baseEmissive: sm.emissive.clone(), baseIntensity: sm.emissiveIntensity });
        }
      }
    });

    // A tint recolours a shared mesh into a distinct variant (e.g. the steel Juggernaut reuses the
    // golem). Multiply keeps the mesh's own shading variation; emissive glows are left untouched.
    if (def.tint !== undefined) {
      const tint = new THREE.Color(def.tint);
      for (const r of this.mats) r.mat.color.multiply(tint);
    }

    // Start at the spawn point, facing down the first segment.
    object.position.copy(waypoints[0]);
    const d = new THREE.Vector3().subVectors(waypoints[1], waypoints[0]);
    this.facing = Math.atan2(d.x, d.z);
    object.rotation.y = this.facing;

    this.healthBar = new HealthBar(scene);
  }

  get position(): THREE.Vector3 {
    return this.object.position;
  }

  damage(amount: number): void {
    if (this.dead) return;
    this.hp -= amount;
    this.flashT = FLASH_TIME;
    if (this.hp <= 0) {
      this.hp = 0;
      this.dead = true;
    }
  }

  applySlow(multiplier: number, duration: number): void {
    // Take the strongest slow currently active.
    this.slowMul = Math.min(this.slowMul === 1 ? multiplier : Math.min(this.slowMul, multiplier), multiplier);
    this.slowT = Math.max(this.slowT, duration);
  }

  update(dt: number, camera: THREE.Camera): void {
    this.time += dt;

    // Slow decay.
    if (this.slowT > 0) {
      this.slowT -= dt;
      if (this.slowT <= 0) this.slowMul = 1;
    }

    this.advance(dt);
    this.updateFlash(dt);

    if (this.rotor) this.rotor.rotation.y += dt * 22;

    // Health bar: only once damaged.
    if (this.hp < this.maxHp && !this.dead) {
      this.healthBar.show(true);
      this.healthBar.setRatio(this.hp / this.maxHp);
      this.healthBar.setPosition(
        new THREE.Vector3(this.object.position.x, this.object.position.y + this.headOffset, this.object.position.z),
      );
      this.healthBar.face(camera);
    } else {
      this.healthBar.show(false);
    }
  }

  private advance(dt: number): void {
    if (this.reachedCore || this.dead) return;
    const target = this.waypoints[this.wpIndex];
    const pos = this.object.position;
    const dx = target.x - pos.x;
    const dz = target.z - pos.z;
    const dist = Math.hypot(dx, dz);
    const step = this.def.speed * this.slowMul * this.speedMul * dt;

    if (dist <= step || dist < 1e-4) {
      pos.x = target.x;
      pos.z = target.z;
      this.wpIndex += 1;
      if (this.wpIndex >= this.waypoints.length) {
        this.reachedCore = true;
      }
    } else {
      pos.x += (dx / dist) * step;
      pos.z += (dz / dist) * step;
      // Smoothly turn to face travel direction.
      const desired = Math.atan2(dx, dz);
      this.facing = this.lerpAngle(this.facing, desired, Math.min(1, dt * 8));
      this.object.rotation.y = this.facing;
    }

    // Vertical placement: hover for flyers, else sit on the path.
    pos.y = this.def.flying ? this.groundY + COMBAT.droneHover + Math.sin(this.time * 3) * 0.06 : this.groundY;
  }

  private updateFlash(dt: number): void {
    if (this.flashT <= 0) return;
    this.flashT -= dt;
    const k = Math.max(0, this.flashT / FLASH_TIME);
    for (const r of this.mats) {
      r.mat.emissive.copy(r.baseEmissive).lerp(WHITE, k);
      r.mat.emissiveIntensity = r.baseIntensity + k * 2;
    }
    if (this.flashT <= 0) {
      for (const r of this.mats) {
        r.mat.emissive.copy(r.baseEmissive);
        r.mat.emissiveIntensity = r.baseIntensity;
      }
    }
  }

  private lerpAngle(a: number, b: number, t: number): number {
    let diff = b - a;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    return a + diff * t;
  }

  dispose(scene: THREE.Scene): void {
    scene.remove(this.object);
    this.healthBar.dispose();
    for (const r of this.mats) r.mat.dispose();
  }
}
