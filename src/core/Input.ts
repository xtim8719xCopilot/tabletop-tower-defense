import * as THREE from 'three';

/**
 * Input — turns pointer clicks into world picks. It coexists with the CameraRig (which also
 * listens on the canvas): a press that moves beyond a small threshold is treated as a camera
 * drag and ignored here; a press that stays put is a click and triggers a raycast against the
 * caller-supplied pickable objects. `onPick` receives the top-level pickable that was hit and the
 * world-space hit point.
 */
export class Input {
  private readonly dom: HTMLElement;
  private readonly camera: THREE.Camera;
  private readonly getPickables: () => THREE.Object3D[];
  private readonly onPick: (object: THREE.Object3D, point: THREE.Vector3) => void;
  private readonly onEmpty: (() => void) | undefined;

  private readonly raycaster = new THREE.Raycaster();
  private readonly ndc = new THREE.Vector2();

  private downId = -1;
  private downX = 0;
  private downY = 0;
  private moved = false;
  // 6px was too tight for touch — a finger's contact point naturally shifts a few pixels during a
  // tap, which got misclassified as a drag and silently dropped the pick (no raycast attempted at
  // all), showing up as "sometimes tapping the crystal just doesn't work".
  private static readonly DRAG_THRESHOLD = 12; // px

  private readonly onDown = (e: PointerEvent): void => this.handleDown(e);
  private readonly onMove = (e: PointerEvent): void => this.handleMove(e);
  private readonly onUp = (e: PointerEvent): void => this.handleUp(e);

  constructor(
    dom: HTMLElement,
    camera: THREE.Camera,
    getPickables: () => THREE.Object3D[],
    onPick: (object: THREE.Object3D, point: THREE.Vector3) => void,
    onEmpty?: () => void,
  ) {
    this.dom = dom;
    this.camera = camera;
    this.getPickables = getPickables;
    this.onPick = onPick;
    this.onEmpty = onEmpty;

    dom.addEventListener('pointerdown', this.onDown);
    dom.addEventListener('pointermove', this.onMove);
    window.addEventListener('pointerup', this.onUp);
  }

  private handleDown(e: PointerEvent): void {
    if (this.downId !== -1) return; // track only the primary pointer
    this.downId = e.pointerId;
    this.downX = e.clientX;
    this.downY = e.clientY;
    this.moved = false;
  }

  private handleMove(e: PointerEvent): void {
    if (e.pointerId !== this.downId) return;
    if (Math.hypot(e.clientX - this.downX, e.clientY - this.downY) > Input.DRAG_THRESHOLD) {
      this.moved = true;
    }
  }

  private handleUp(e: PointerEvent): void {
    if (e.pointerId !== this.downId) return;
    const wasClick = !this.moved;
    this.downId = -1;
    if (wasClick) this.pick(e.clientX, e.clientY);
  }

  private pick(clientX: number, clientY: number): void {
    const rect = this.dom.getBoundingClientRect();
    this.ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.ndc, this.camera);

    const pickables = this.getPickables();
    const hits = pickables.length > 0 ? this.raycaster.intersectObjects(pickables, true) : [];
    if (hits.length === 0) {
      this.onEmpty?.();
      return;
    }

    const set = new Set(pickables);
    let node: THREE.Object3D | null = hits[0].object;
    while (node && !set.has(node)) node = node.parent;
    if (node) this.onPick(node, hits[0].point);
    else this.onEmpty?.();
  }

  dispose(): void {
    this.dom.removeEventListener('pointerdown', this.onDown);
    this.dom.removeEventListener('pointermove', this.onMove);
    window.removeEventListener('pointerup', this.onUp);
  }
}
