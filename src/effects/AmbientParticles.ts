import * as THREE from 'three';
import { BOARD_HALF } from '../config/GameConfig';

/**
 * AmbientParticles — a soft field of slowly drifting motes above the board for atmosphere. A
 * single THREE.Points object with additive, camera-facing dots that gently rise and wrap around.
 */
export class AmbientParticles {
  private readonly points: THREE.Points;
  private readonly positions: Float32Array;
  private readonly velocities: Float32Array;
  private readonly count: number;
  private readonly minY = 0.4;
  private readonly maxY = 4.2;

  constructor(scene: THREE.Scene, count = 90) {
    this.count = count;
    this.positions = new Float32Array(count * 3);
    this.velocities = new Float32Array(count * 3);

    const hx = BOARD_HALF.x + 1;
    const hz = BOARD_HALF.z + 1;
    for (let i = 0; i < count; i++) {
      this.positions[i * 3] = (Math.random() * 2 - 1) * hx;
      this.positions[i * 3 + 1] = this.minY + Math.random() * (this.maxY - this.minY);
      this.positions[i * 3 + 2] = (Math.random() * 2 - 1) * hz;
      this.velocities[i * 3] = (Math.random() * 2 - 1) * 0.06;
      this.velocities[i * 3 + 1] = 0.06 + Math.random() * 0.1;
      this.velocities[i * 3 + 2] = (Math.random() * 2 - 1) * 0.06;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));

    const mat = new THREE.PointsMaterial({
      color: 0xffe6b0,
      size: 0.11,
      map: this.makeDotTexture(),
      transparent: true,
      opacity: 0.6,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true,
    });

    this.points = new THREE.Points(geo, mat);
    this.points.name = 'AmbientMotes';
    this.points.frustumCulled = false;
    scene.add(this.points);
  }

  private makeDotTexture(): THREE.Texture {
    const c = document.createElement('canvas');
    c.width = 32;
    c.height = 32;
    const ctx = c.getContext('2d')!;
    const g = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 32, 32);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  update(dt: number, elapsed: number): void {
    const hx = BOARD_HALF.x + 1;
    const hz = BOARD_HALF.z + 1;
    for (let i = 0; i < this.count; i++) {
      const ix = i * 3;
      // Gentle drift with a little horizontal sway.
      this.positions[ix] += (this.velocities[ix] + Math.sin(elapsed * 0.5 + i) * 0.02) * dt;
      this.positions[ix + 1] += this.velocities[ix + 1] * dt;
      this.positions[ix + 2] += this.velocities[ix + 2] * dt;

      if (this.positions[ix + 1] > this.maxY) {
        this.positions[ix] = (Math.random() * 2 - 1) * hx;
        this.positions[ix + 1] = this.minY;
        this.positions[ix + 2] = (Math.random() * 2 - 1) * hz;
      }
    }
    (this.points.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
  }
}
