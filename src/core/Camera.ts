import * as THREE from 'three';
import { BOARD, BOARD_HALF, CAMERA } from '../config/GameConfig';

/**
 * CameraRig — a bespoke orbit/pan/zoom camera tuned for a tabletop feel.
 *
 * Every motion is expressed as a "goal" that the live value eases toward with
 * frame-rate-independent exponential damping, so the camera feels heavy and physical rather
 * than snapping. Panning grabs the table 1:1 under the cursor and is clamped to the board;
 * zoom (wheel or pinch) is clamped to a comfortable range; orbit pitch is clamped to keep the
 * pleasing isometric lean.
 *
 *   Left-drag  = pan        Right-drag = orbit        Wheel / pinch = zoom
 *
 * Touch has no right-drag, so a two-finger gesture doubles up: the change in finger separation
 * drives zoom (as before) and the change in the angle between the two fingers drives orbit — pinch
 * to zoom, twist to rotate, simultaneously, like a map app. A single finger still pans.
 */
export class CameraRig {
  readonly camera: THREE.PerspectiveCamera;

  private readonly dom: HTMLElement;

  // Live spherical state (around `target`) and the goals they ease toward.
  private readonly target = new THREE.Vector3(0, BOARD.grassTop, 0);
  private readonly targetGoal = new THREE.Vector3(0, BOARD.grassTop, 0);
  private radius: number = CAMERA.startRadius;
  private radiusGoal: number = CAMERA.startRadius;
  private phi: number = CAMERA.startPhi;
  private phiGoal: number = CAMERA.startPhi;
  private theta: number = CAMERA.startTheta;
  private thetaGoal: number = CAMERA.startTheta;

  // Pan clamp bounds (world units) derived from the board footprint.
  private readonly bound = {
    x: BOARD_HALF.x + CAMERA.panMargin,
    z: BOARD_HALF.z + CAMERA.panMargin,
  };

  // Pointer / gesture bookkeeping.
  private readonly pointers = new Map<number, { x: number; y: number }>();
  private dragMode: 'none' | 'pan' | 'orbit' = 'none';
  private lastX = 0;
  private lastY = 0;
  private pinchStartDist = 0;
  private pinchStartRadius = 0;
  private pinchStartAngle = 0;
  private pinchStartTheta = 0;

  // Bound handler refs (so we can remove them on dispose).
  private readonly onDown = (e: PointerEvent) => this.handleDown(e);
  private readonly onMove = (e: PointerEvent) => this.handleMove(e);
  private readonly onUp = (e: PointerEvent) => this.handleUp(e);
  private readonly onWheel = (e: WheelEvent) => this.handleWheel(e);
  private readonly onContext = (e: Event) => e.preventDefault();

  constructor(dom: HTMLElement, aspect: number) {
    this.dom = dom;
    this.camera = new THREE.PerspectiveCamera(CAMERA.fov, aspect, CAMERA.near, CAMERA.far);

    dom.addEventListener('pointerdown', this.onDown);
    dom.addEventListener('pointermove', this.onMove);
    window.addEventListener('pointerup', this.onUp);
    window.addEventListener('pointercancel', this.onUp);
    dom.addEventListener('wheel', this.onWheel, { passive: false });
    dom.addEventListener('contextmenu', this.onContext);

    this.apply();
  }

  /** Snap goals to current state and place the camera — call once after setup. */
  frame(): void {
    this.targetGoal.copy(this.target);
    this.radiusGoal = this.radius;
    this.phiGoal = this.phi;
    this.thetaGoal = this.theta;
    this.apply();
  }

  setAspect(aspect: number): void {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  update(dt: number): void {
    // Exponential damping: fraction of the remaining gap closed this frame.
    const fp = 1 - Math.exp(-CAMERA.panDamping * dt);
    const fo = 1 - Math.exp(-CAMERA.orbitDamping * dt);
    const fz = 1 - Math.exp(-CAMERA.zoomDamping * dt);

    this.target.lerp(this.targetGoal, fp);
    this.theta += (this.thetaGoal - this.theta) * fo;
    this.phi += (this.phiGoal - this.phi) * fo;
    this.radius += (this.radiusGoal - this.radius) * fz;

    this.apply();
  }

  /** Recompute the camera position from the spherical state around the target. */
  private apply(): void {
    const sinPhi = Math.sin(this.phi);
    const x = this.radius * sinPhi * Math.sin(this.theta);
    const y = this.radius * Math.cos(this.phi);
    const z = this.radius * sinPhi * Math.cos(this.theta);
    this.camera.position.set(this.target.x + x, this.target.y + y, this.target.z + z);
    this.camera.up.set(0, 1, 0);
    this.camera.lookAt(this.target);
  }

  // --- Input handlers ---------------------------------------------------------

  private handleDown(e: PointerEvent): void {
    try {
      (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
    } catch {
      /* pointer id may not be capturable (e.g. synthetic events) — ignore */
    }
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (this.pointers.size === 1) {
      // Left button (0) pans; right (2) / middle (1) orbit.
      this.dragMode = e.button === 0 ? 'pan' : 'orbit';
      this.lastX = e.clientX;
      this.lastY = e.clientY;
    } else if (this.pointers.size === 2) {
      // Two fingers → pinch zoom + twist rotate.
      this.dragMode = 'none';
      this.pinchStartDist = this.pointerDistance();
      this.pinchStartRadius = this.radiusGoal;
      this.pinchStartAngle = this.pointerAngle();
      this.pinchStartTheta = this.thetaGoal;
    }
  }

  private handleMove(e: PointerEvent): void {
    const p = this.pointers.get(e.pointerId);
    if (!p) return;
    p.x = e.clientX;
    p.y = e.clientY;

    if (this.pointers.size >= 2) {
      const dist = this.pointerDistance();
      if (this.pinchStartDist > 0 && dist > 0) {
        this.radiusGoal = THREE.MathUtils.clamp(
          (this.pinchStartRadius * this.pinchStartDist) / dist,
          CAMERA.minRadius,
          CAMERA.maxRadius,
        );
      }
      // Twist direction matches the fingers' rotation (was inverted — flipped the sign here).
      const angle = this.pointerAngle();
      this.thetaGoal = this.pinchStartTheta + (angle - this.pinchStartAngle);
      return;
    }

    const dx = e.clientX - this.lastX;
    const dy = e.clientY - this.lastY;
    this.lastX = e.clientX;
    this.lastY = e.clientY;

    // Vertical drag is inverted for pan (drag up moves the view up, not down) — orbit keeps its
    // own natural sense (drag up tilts the view down), so only pan's dy is flipped here.
    if (this.dragMode === 'pan') this.pan(dx, -dy);
    else if (this.dragMode === 'orbit') this.orbit(dx, dy);
  }

  private handleUp(e: PointerEvent): void {
    this.pointers.delete(e.pointerId);
    if (this.pointers.size === 0) this.dragMode = 'none';
    // If dropping from two pointers to one, resume single-pointer tracking cleanly.
    if (this.pointers.size === 1) {
      const only = this.pointers.values().next().value!;
      this.lastX = only.x;
      this.lastY = only.y;
      this.dragMode = 'pan';
    }
  }

  private handleWheel(e: WheelEvent): void {
    e.preventDefault();
    this.radiusGoal = THREE.MathUtils.clamp(
      this.radiusGoal * Math.exp(e.deltaY * CAMERA.zoomSpeed),
      CAMERA.minRadius,
      CAMERA.maxRadius,
    );
  }

  // --- Motion primitives ------------------------------------------------------

  /** Grab-and-drag pan across the table plane, mapped ~1:1 to cursor movement. */
  private pan(dx: number, dy: number): void {
    const height = this.dom.clientHeight || 1;
    const worldPerPixel = (2 * Math.tan((this.camera.fov * Math.PI) / 360) * this.radius) / height;

    // Screen axes projected onto the ground plane for the current azimuth.
    const sinT = Math.sin(this.theta);
    const cosT = Math.cos(this.theta);
    // right = (cosT, 0, -sinT); forward-into-scene = (-sinT, 0, -cosT)
    this.targetGoal.x -= (cosT * dx - sinT * dy) * worldPerPixel;
    this.targetGoal.z -= (-sinT * dx - cosT * dy) * worldPerPixel;

    this.targetGoal.x = THREE.MathUtils.clamp(this.targetGoal.x, -this.bound.x, this.bound.x);
    this.targetGoal.z = THREE.MathUtils.clamp(this.targetGoal.z, -this.bound.z, this.bound.z);
  }

  private orbit(dx: number, dy: number): void {
    this.thetaGoal -= dx * CAMERA.orbitSpeed;
    this.phiGoal = THREE.MathUtils.clamp(
      this.phiGoal - dy * CAMERA.orbitSpeed,
      CAMERA.minPhi,
      CAMERA.maxPhi,
    );
  }

  /** Read-only snapshot of the rig's state (used for debugging / a future minimap). */
  getState(): {
    radius: number;
    radiusGoal: number;
    phi: number;
    theta: number;
    target: THREE.Vector3;
    position: THREE.Vector3;
  } {
    return {
      radius: this.radius,
      radiusGoal: this.radiusGoal,
      phi: this.phi,
      theta: this.theta,
      target: this.target.clone(),
      position: this.camera.position.clone(),
    };
  }

  private pointerDistance(): number {
    const it = this.pointers.values();
    const a = it.next().value;
    const b = it.next().value;
    if (!a || !b) return 0;
    return Math.hypot(a.x - b.x, a.y - b.y);
  }

  /** Screen-space angle (radians) of the line between the two active pointers. */
  private pointerAngle(): number {
    const it = this.pointers.values();
    const a = it.next().value;
    const b = it.next().value;
    if (!a || !b) return 0;
    return Math.atan2(b.y - a.y, b.x - a.x);
  }

  dispose(): void {
    this.dom.removeEventListener('pointerdown', this.onDown);
    this.dom.removeEventListener('pointermove', this.onMove);
    window.removeEventListener('pointerup', this.onUp);
    window.removeEventListener('pointercancel', this.onUp);
    this.dom.removeEventListener('wheel', this.onWheel);
    this.dom.removeEventListener('contextmenu', this.onContext);
    this.pointers.clear();
  }
}
