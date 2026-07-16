import * as THREE from 'three';

/**
 * HealthBar — a small billboarded bar shown above a damaged enemy. It lives in world space (so it
 * tracks the enemy), always faces the camera, and renders on top of geometry. The fill is pivoted
 * at its left edge so it drains from right to left, and shifts green → yellow → red.
 */
export class HealthBar {
  private readonly group = new THREE.Group();
  private readonly fill: THREE.Mesh;
  private readonly fillMat: THREE.MeshBasicMaterial;
  private readonly scene: THREE.Scene;
  private static readonly W = 0.7;
  private static readonly H = 0.1;

  constructor(scene: THREE.Scene) {
    this.scene = scene;

    const bgMat = new THREE.MeshBasicMaterial({ color: 0x1c140c, transparent: true, opacity: 0.85, depthTest: false });
    const bg = new THREE.Mesh(new THREE.PlaneGeometry(HealthBar.W + 0.06, HealthBar.H + 0.06), bgMat);
    bg.renderOrder = 20;
    this.group.add(bg);

    this.fillMat = new THREE.MeshBasicMaterial({ color: 0x63d64a, depthTest: false });
    const fillGeo = new THREE.PlaneGeometry(HealthBar.W, HealthBar.H);
    fillGeo.translate(HealthBar.W / 2, 0, 0.001); // pivot at the left edge
    this.fill = new THREE.Mesh(fillGeo, this.fillMat);
    this.fill.position.x = -HealthBar.W / 2;
    this.fill.renderOrder = 21;
    this.group.add(this.fill);

    this.group.visible = false;
    this.scene.add(this.group);
  }

  setPosition(v: THREE.Vector3): void {
    this.group.position.copy(v);
  }

  setRatio(ratio: number): void {
    const r = Math.max(0, Math.min(1, ratio));
    this.fill.scale.x = r;
    const color = r > 0.5 ? 0x63d64a : r > 0.25 ? 0xe6c341 : 0xe0424d;
    this.fillMat.color.setHex(color);
  }

  face(camera: THREE.Camera): void {
    this.group.quaternion.copy(camera.quaternion);
  }

  show(visible: boolean): void {
    this.group.visible = visible;
  }

  dispose(): void {
    this.scene.remove(this.group);
    this.group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) {
        m.geometry.dispose();
        (m.material as THREE.Material).dispose();
      }
    });
  }
}
