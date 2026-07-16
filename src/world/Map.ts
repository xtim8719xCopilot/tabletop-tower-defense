import * as THREE from 'three';
import { BOARD } from '../config/GameConfig';
import { AssetManager } from '../core/AssetManager';
import { Grid, TileType } from './Grid';
import { Path } from './Path';

/** Deterministic PRNG so the decorative layout is stable across reloads. */
function mulberry32(seed: number): () => number {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Map — assembles the tabletop board: the carved wooden frame, the tile grid (grass + a
 * serpentine stone path), decorative border pieces, the spawn portal and core keep, and
 * scattered props and resource crystals. Everything is sourced through AssetManager so real GLBs
 * replace the procedural stand-ins automatically. `update()` animates the living decorative bits.
 */
export class Map {
  readonly group = new THREE.Group();
  readonly grid = new Grid();
  readonly path = new Path();

  private readonly scene: THREE.Scene;
  private readonly assets: AssetManager;
  private rng: () => number = mulberry32(1337);

  private portalGlow: THREE.Object3D | null = null;

  private static readonly KEYS = [
    'env_board_frame',
    'tile_grass',
    'tile_path',
    'env_spawn_portal',
    'env_core_keep',
    'prop_tree',
    'prop_rock',
    'prop_mushroom',
    'prop_banner',
    'deco_border_corner',
    'deco_border_edge',
  ];

  constructor(scene: THREE.Scene, assets: AssetManager) {
    this.scene = scene;
    this.assets = assets;
    this.group.name = 'Board';
  }

  async build(): Promise<void> {
    await this.assets.preload(Map.KEYS);
    this.classifyPath();
    this.assemble();
    this.scene.add(this.group);
  }

  /**
   * Regenerate the whole board with a fresh randomized path — a new procedural battlefield. All
   * assets are already cached from build(), so this is synchronous. The Grid and Path instances are
   * reused (mutated in place), so systems holding references to them stay valid; callers must
   * refresh anything derived from the layout (enemy waypoints, camera framing) afterwards.
   */
  rebuild(seed: number): void {
    this.teardown();
    this.rng = mulberry32(seed);
    this.grid.reset();
    this.path.regenerate(this.rng);
    this.classifyPath();
    this.assemble();
  }

  /** Restore the authored intro battlefield (used when starting a fresh game). */
  resetToStart(): void {
    this.teardown();
    this.rng = mulberry32(1337);
    this.grid.reset();
    this.path.reset();
    this.classifyPath();
    this.assemble();
  }

  private teardown(): void {
    // Detach all board meshes. Instances share cached geometry/materials with the AssetManager
    // templates, so they must NOT be disposed here — clearing lets the clones be GC'd while the
    // shared resources are reused by the next assemble().
    this.group.clear();
    this.portalGlow = null;
  }

  private classifyPath(): void {
    for (const c of this.path.cells) this.grid.setType(c.col, c.row, TileType.Path);
  }

  private assemble(): void {
    this.buildFrame();
    this.buildTiles();
    this.buildBorders();
    this.buildStructures();
    this.scatterProps(14);
  }

  update(elapsed: number): void {
    if (this.portalGlow) {
      this.portalGlow.rotation.z = elapsed * 1.4;
      const mat = (this.portalGlow as THREE.Mesh).material as THREE.MeshBasicMaterial;
      if (mat) mat.opacity = 0.6 + Math.sin(elapsed * 3) * 0.2;
    }
  }

  // --- Builders ---------------------------------------------------------------

  private buildFrame(): void {
    const frame = this.assets.instance('env_board_frame');
    frame.position.set(0, 0, 0);
    this.group.add(frame);
  }

  private buildTiles(): void {
    this.grid.forEach((tile) => {
      const isPath = tile.type === TileType.Path;
      const inst = this.assets.instance(isPath ? 'tile_path' : 'tile_grass');
      const y = isPath ? BOARD.pathTop : BOARD.grassTop;
      const p = this.grid.tileToWorld(tile.col, tile.row, y);
      inst.position.copy(p);
      // Path tiles snap to quarter turns (tidy road); grass rotates freely (organic).
      inst.rotation.y = isPath
        ? Math.floor(this.rng() * 4) * (Math.PI / 2)
        : this.rng() * Math.PI * 2;
      const s = 0.98 + this.rng() * 0.04;
      inst.scale.setScalar(s);
      this.group.add(inst);
    });
  }

  private buildBorders(): void {
    const outerHalfX = (BOARD.cols * BOARD.tile + 0.3) / 2 + BOARD.frameMargin * BOARD.tile;
    const outerHalfZ = (BOARD.rows * BOARD.tile + 0.3) / 2 + BOARD.frameMargin * BOARD.tile;
    const y = 0.34;

    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const post = this.assets.instance('deco_border_corner');
        post.position.set(sx * (outerHalfX - 0.4), y, sz * (outerHalfZ - 0.4));
        this.group.add(post);
      }
    }

    // One molding centred on each side.
    const front = this.assets.instance('deco_border_edge');
    front.position.set(0, y, outerHalfZ - 0.32);
    this.group.add(front);
    const back = this.assets.instance('deco_border_edge');
    back.position.set(0, y, -(outerHalfZ - 0.32));
    this.group.add(back);
    const left = this.assets.instance('deco_border_edge');
    left.position.set(-(outerHalfX - 0.32), y, 0);
    left.rotation.y = Math.PI / 2;
    this.group.add(left);
    const right = this.assets.instance('deco_border_edge');
    right.position.set(outerHalfX - 0.32, y, 0);
    right.rotation.y = Math.PI / 2;
    this.group.add(right);
  }

  private buildStructures(): void {
    // Spawn portal at the path's first cell; its ring opening faces +X (down the road).
    const portal = this.assets.instance('env_spawn_portal');
    const sp = this.grid.tileToWorld(this.path.spawn.col, this.path.spawn.row, BOARD.pathTop);
    portal.position.copy(sp);
    this.group.add(portal);
    this.portalGlow = portal.getObjectByName('PortalGlow') ?? null;
    this.grid.get(this.path.spawn.col, this.path.spawn.row)!.occupied = true;

    // Core keep at the path's end; rotate so its door faces the incoming road (−Z).
    const keep = this.assets.instance('env_core_keep');
    const cp = this.grid.tileToWorld(this.path.core.col, this.path.core.row, BOARD.pathTop);
    keep.position.copy(cp);
    keep.rotation.y = Math.PI;
    this.group.add(keep);
    this.grid.get(this.path.core.col, this.path.core.row)!.occupied = true;
  }

  private grassCandidates(): Array<{ col: number; row: number }> {
    const out: Array<{ col: number; row: number }> = [];
    this.grid.forEach((t) => {
      if (t.type === TileType.Grass && !t.occupied) out.push({ col: t.col, row: t.row });
    });
    // Fisher–Yates shuffle with the seeded RNG.
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(this.rng() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  }

  private scatterProps(count: number): void {
    const props = ['prop_tree', 'prop_rock', 'prop_mushroom', 'prop_banner'];
    const cells = this.grassCandidates();
    for (let i = 0; i < Math.min(count, cells.length); i++) {
      const cell = cells[i];
      const key = props[Math.floor(this.rng() * props.length)];
      const inst = this.assets.instance(key);
      const p = this.grid.tileToWorld(cell.col, cell.row, BOARD.grassTop);
      // Slight in-tile offset + rotation + scale so scatter feels natural.
      inst.position.set(p.x + (this.rng() - 0.5) * 0.3, p.y, p.z + (this.rng() - 0.5) * 0.3);
      inst.rotation.y = this.rng() * Math.PI * 2;
      inst.scale.setScalar(0.85 + this.rng() * 0.4);
      this.group.add(inst);
      this.grid.get(cell.col, cell.row)!.occupied = true;
    }
  }
}
