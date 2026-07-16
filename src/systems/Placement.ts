import * as THREE from 'three';
import { BOARD, COLORS } from '../config/GameConfig';
import type { BuildableDef } from '../config/Buildables';
import { AssetManager } from '../core/AssetManager';
import { Grid, TileType } from '../world/Grid';
import { EconomyManager } from './EconomyManager';

export interface PlacementOptions {
  dom: HTMLElement;
  camera: THREE.Camera;
  scene: THREE.Scene;
  grid: Grid;
  economy: EconomyManager;
  assets: AssetManager;
  onPlace: (def: BuildableDef, col: number, row: number) => void;
  onCancel: () => void;
  /** Touch only: fired when a second tap lands on an already-previewed but invalid tile. */
  onInvalidTap?: () => void;
}

/**
 * Placement — the tower/trap placement tool, usable during both the Build phase and (now) the
 * Wave phase. When a buildable is selected it shows a translucent hologram of it (plus a range/
 * footprint ring) that snaps to the tile under the cursor and turns green (buildable) or red
 * (blocked/unaffordable). A click on a valid tile places it; dragging pans the camera instead, and
 * right-click / Escape / the HUD's Cancel Build button all back out early. It shares the canvas
 * with the camera and crystal-picker without conflict because a moved pointer is never treated as
 * a click.
 *
 * A successful placement auto-cancels the selection (one tower per card pick) so the very next tap
 * goes back to normal picking (crystals, placed towers) instead of staying in build mode — this
 * matters most mid-wave, where dropped gold needs prompt clicking. Pick the card again to build
 * another of the same kind.
 *
 * Touch has no hover, so mouse and touch get different confirm flows sharing the same ghost/ring:
 * a mouse click places immediately (hover already showed exactly where). A touch tap shows the
 * ghost at that tile as a preview; a second tap on the SAME tile confirms it. This means a stray
 * tap never silently places a tower, and a tap elsewhere just re-previews without building.
 */
export class Placement {
  private readonly opts: PlacementOptions;
  private readonly raycaster = new THREE.Raycaster();
  private readonly ndc = new THREE.Vector2();
  private readonly plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -BOARD.grassTop);
  private readonly hit = new THREE.Vector3();

  private readonly group = new THREE.Group();
  private readonly holoMat: THREE.MeshStandardMaterial;
  private readonly ringMat: THREE.MeshBasicMaterial;
  private ghost: THREE.Object3D | null = null;
  private ring: THREE.Mesh | null = null;

  private def: BuildableDef | null = null;
  private tile: { col: number; row: number } | null = null;
  private valid = false;
  private active = false;
  /** Touch only: the tile a first tap already previewed — a second tap here confirms it. */
  private previewedTile: { col: number; row: number } | null = null;

  private downId = -1;
  private downX = 0;
  private downY = 0;
  private moved = false;
  // Kept in sync with Input.ts's threshold — see the comment there for why 6px was too tight.
  private static readonly DRAG_THRESHOLD = 12;

  private readonly onMove = (e: PointerEvent): void => this.handleMove(e);
  private readonly onDown = (e: PointerEvent): void => this.handleDown(e);
  private readonly onUp = (e: PointerEvent): void => this.handleUp(e);
  private readonly onContext = (e: Event): void => this.handleContext(e);
  private readonly onKey = (e: KeyboardEvent): void => this.handleKey(e);

  constructor(opts: PlacementOptions) {
    this.opts = opts;
    this.group.name = 'PlacementGhost';
    this.group.visible = false;
    opts.scene.add(this.group);

    this.holoMat = new THREE.MeshStandardMaterial({
      color: COLORS.holoValid,
      emissive: COLORS.holoValid,
      emissiveIntensity: 0.5,
      transparent: true,
      opacity: 0.5,
      roughness: 0.4,
      metalness: 0,
      depthWrite: false,
    });
    this.ringMat = new THREE.MeshBasicMaterial({
      color: COLORS.holoValid,
      transparent: true,
      opacity: 0.32,
      side: THREE.DoubleSide,
      depthWrite: false,
    });

    opts.dom.addEventListener('pointerdown', this.onDown);
    opts.dom.addEventListener('pointermove', this.onMove);
    window.addEventListener('pointerup', this.onUp);
    opts.dom.addEventListener('contextmenu', this.onContext);
    window.addEventListener('keydown', this.onKey);
  }

  get selectedId(): string | null {
    return this.def?.id ?? null;
  }

  /** Enter placement mode for a buildable, building its hologram + range ring. */
  select(def: BuildableDef): void {
    this.clearGhost();
    this.def = def;
    this.active = true;
    this.previewedTile = null;

    const ghost = this.opts.assets.instance(def.meshKey);
    ghost.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) {
        m.material = this.holoMat;
        m.castShadow = false;
        m.receiveShadow = false;
      }
    });
    this.ghost = ghost;
    this.group.add(ghost);

    const radius = def.kind === 'tower' && def.range ? def.range : 0.5;
    const ringGeo = new THREE.RingGeometry(Math.max(0.02, radius - 0.09), radius, 44);
    this.ring = new THREE.Mesh(ringGeo, this.ringMat);
    this.ring.rotation.x = -Math.PI / 2;
    this.ring.position.y = 0.03;
    this.group.add(this.ring);

    this.group.visible = false; // shown once the cursor is over the board
  }

  /** Exit placement mode and notify the caller (deselects the tray card). */
  cancel(): void {
    if (!this.active && !this.def) return;
    this.clearGhost();
    this.def = null;
    this.tile = null;
    this.previewedTile = null;
    this.active = false;
    this.group.visible = false;
    this.opts.onCancel();
  }

  update(_dt: number, elapsed: number): void {
    if (!this.active || !this.group.visible || !this.ghost) return;
    this.ghost.position.y = 0.06 + Math.sin(elapsed * 4) * 0.04; // gentle hover
    this.ringMat.opacity = 0.24 + Math.sin(elapsed * 4) * 0.1;
  }

  private clearGhost(): void {
    if (this.ghost) {
      this.group.remove(this.ghost);
      this.ghost = null;
    }
    if (this.ring) {
      this.group.remove(this.ring);
      this.ring.geometry.dispose();
      this.ring = null;
    }
  }

  private handleDown(e: PointerEvent): void {
    if (!this.active || this.downId !== -1) return;
    this.downId = e.pointerId;
    this.downX = e.clientX;
    this.downY = e.clientY;
    this.moved = false;
    // Touch has no hover, so show the ghost at the touch point immediately — otherwise a tap that
    // never moves would never position (or even reveal) the preview.
    this.updateGhostAt(e.clientX, e.clientY);
  }

  private handleMove(e: PointerEvent): void {
    if (!this.active || !this.def) return;
    // Mouse hover (no button held, downId === -1) always tracks the cursor. Once a pointer is
    // down, only THAT pointer drives the ghost — a second touch (camera pinch/twist) must not
    // yank the preview to itself.
    const isHover = this.downId === -1;
    const isActivePointer = e.pointerId === this.downId;
    if (!isHover && !isActivePointer) return;

    if (isActivePointer && Math.hypot(e.clientX - this.downX, e.clientY - this.downY) > Placement.DRAG_THRESHOLD) {
      this.moved = true;
    }
    this.updateGhostAt(e.clientX, e.clientY);
  }

  /** Raycast a screen point onto the board and move the ghost/ring there, revalidating. */
  private updateGhostAt(clientX: number, clientY: number): void {
    const rect = this.opts.dom.getBoundingClientRect();
    this.ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.ndc, this.opts.camera);

    const point = this.raycaster.ray.intersectPlane(this.plane, this.hit);
    const cell = point ? this.opts.grid.worldToTile(point.x, point.z) : null;
    if (!cell) {
      this.group.visible = false;
      this.tile = null;
      return;
    }

    this.tile = cell;
    const t = this.opts.grid.get(cell.col, cell.row);
    const y = t && t.type === TileType.Path ? BOARD.pathTop : BOARD.grassTop;
    const world = this.opts.grid.tileToWorld(cell.col, cell.row, y);
    this.group.position.set(world.x, world.y, world.z);
    this.group.visible = true;
    this.validate();
  }

  private handleUp(e: PointerEvent): void {
    if (!this.active || e.pointerId !== this.downId) return;
    const wasClick = !this.moved;
    const wasTouch = e.pointerType === 'touch';
    this.downId = -1;
    if (!wasClick || !this.def || !this.tile) return;

    if (wasTouch) {
      // Two-tap confirm: the first tap on a tile only previews it; a second tap on that SAME tile
      // places it (if valid) or nudges the player (if not). Tapping a different tile re-previews.
      const sameAsPreview = this.previewedTile && this.previewedTile.col === this.tile.col && this.previewedTile.row === this.tile.row;
      if (!sameAsPreview) {
        this.previewedTile = { col: this.tile.col, row: this.tile.row };
        return;
      }
      if (this.valid) {
        this.opts.onPlace(this.def, this.tile.col, this.tile.row);
        this.previewedTile = null;
        this.cancel(); // one build per card pick — back to normal tapping until reselected
      } else {
        this.opts.onInvalidTap?.();
      }
      return;
    }

    if (this.valid) {
      this.opts.onPlace(this.def, this.tile.col, this.tile.row);
      this.cancel(); // one build per card pick — back to normal clicking until reselected
    }
  }

  private handleContext(e: Event): void {
    if (!this.active) return;
    e.preventDefault();
    this.cancel();
  }

  private handleKey(e: KeyboardEvent): void {
    if (this.active && e.key === 'Escape') this.cancel();
  }

  private validate(): void {
    const def = this.def;
    const tile = this.tile ? this.opts.grid.get(this.tile.col, this.tile.row) : null;
    if (!def || !tile) {
      this.valid = false;
    } else {
      const wantPath = def.placeOn === 'path';
      const typeOk = wantPath ? tile.type === TileType.Path : tile.type === TileType.Grass;
      this.valid = typeOk && !tile.occupied && this.opts.economy.canAfford(def.cost);
    }
    const c = this.valid ? COLORS.holoValid : COLORS.holoInvalid;
    this.holoMat.color.setHex(c);
    this.holoMat.emissive.setHex(c);
    this.ringMat.color.setHex(c);
  }

  dispose(): void {
    this.opts.dom.removeEventListener('pointerdown', this.onDown);
    this.opts.dom.removeEventListener('pointermove', this.onMove);
    window.removeEventListener('pointerup', this.onUp);
    this.opts.dom.removeEventListener('contextmenu', this.onContext);
    window.removeEventListener('keydown', this.onKey);
    this.clearGhost();
  }
}
