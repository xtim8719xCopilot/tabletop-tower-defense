import * as THREE from 'three';

interface Particle {
  sprite: THREE.Sprite;
  vel: THREE.Vector3;
  age: number;
  life: number;
  size0: number;
  size1: number;
  gravity: number;
}

/**
 * Effects — a small pooled system of additive billboard sprites for muzzle flashes, projectile
 * impacts, and enemy death poofs. Sprites always face the camera, so no manual billboarding is
 * needed. The pool is fixed-size and recycled to keep allocation and draw counts bounded.
 */
export class Effects {
  private readonly scene: THREE.Scene;
  private readonly pool: Particle[] = [];
  private readonly texture: THREE.Texture;
  private cursor = 0;

  constructor(scene: THREE.Scene, poolSize = 140) {
    this.scene = scene;
    this.texture = this.makeDotTexture();
    for (let i = 0; i < poolSize; i++) {
      const mat = new THREE.SpriteMaterial({
        map: this.texture,
        color: 0xffffff,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const sprite = new THREE.Sprite(mat);
      sprite.visible = false;
      this.scene.add(sprite);
      this.pool.push({ sprite, vel: new THREE.Vector3(), age: 0, life: 1, size0: 0.2, size1: 0.05, gravity: 0 });
    }
  }

  private makeDotTexture(): THREE.Texture {
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 64;
    const ctx = c.getContext('2d')!;
    const grd = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    grd.addColorStop(0, 'rgba(255,255,255,1)');
    grd.addColorStop(0.4, 'rgba(255,255,255,0.7)');
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = grd;
    ctx.fillRect(0, 0, 64, 64);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private next(): Particle {
    // Reuse the least-recently-touched slot.
    const p = this.pool[this.cursor];
    this.cursor = (this.cursor + 1) % this.pool.length;
    return p;
  }

  /** A burst of particles flying outward (impacts, deaths). */
  burst(
    pos: THREE.Vector3,
    color: number,
    count = 8,
    opts: { speed?: number; life?: number; size?: number; gravity?: number } = {},
  ): void {
    const speed = opts.speed ?? 2.2;
    const life = opts.life ?? 0.5;
    const size = opts.size ?? 0.22;
    const gravity = opts.gravity ?? 3;
    for (let i = 0; i < count; i++) {
      const p = this.next();
      p.sprite.position.copy(pos);
      const dir = new THREE.Vector3(Math.random() * 2 - 1, Math.random() * 1.4, Math.random() * 2 - 1).normalize();
      p.vel.copy(dir).multiplyScalar(speed * (0.5 + Math.random()));
      p.age = 0;
      p.life = life * (0.7 + Math.random() * 0.6);
      p.size0 = size * (0.8 + Math.random() * 0.5);
      p.size1 = p.size0 * 0.1;
      p.gravity = gravity;
      const m = p.sprite.material as THREE.SpriteMaterial;
      m.color.setHex(color);
      m.opacity = 1;
      p.sprite.scale.setScalar(p.size0);
      p.sprite.visible = true;
    }
  }

  /** A single quick expanding flash (muzzle, small hit). */
  flash(pos: THREE.Vector3, color: number, size = 0.6, life = 0.16): void {
    const p = this.next();
    p.sprite.position.copy(pos);
    p.vel.set(0, 0, 0);
    p.age = 0;
    p.life = life;
    p.size0 = size * 0.4;
    p.size1 = size;
    p.gravity = 0;
    const m = p.sprite.material as THREE.SpriteMaterial;
    m.color.setHex(color);
    m.opacity = 1;
    p.sprite.scale.setScalar(p.size0);
    p.sprite.visible = true;
  }

  update(dt: number): void {
    for (const p of this.pool) {
      if (!p.sprite.visible) continue;
      p.age += dt;
      const t = p.age / p.life;
      if (t >= 1) {
        p.sprite.visible = false;
        (p.sprite.material as THREE.SpriteMaterial).opacity = 0;
        continue;
      }
      p.vel.y -= p.gravity * dt;
      p.sprite.position.addScaledVector(p.vel, dt);
      const size = p.size0 + (p.size1 - p.size0) * t;
      p.sprite.scale.setScalar(size);
      (p.sprite.material as THREE.SpriteMaterial).opacity = 1 - t;
    }
  }
}
