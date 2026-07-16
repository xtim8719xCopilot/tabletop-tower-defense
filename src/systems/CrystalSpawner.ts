import * as THREE from 'three';
import { BOARD, ECONOMY, PREP } from '../config/GameConfig';
import { AssetManager } from '../core/AssetManager';
import { Grid, TileType } from '../world/Grid';
import { Resource, type ResourceType } from '../entities/Resource';

const tileKey = (col: number, row: number): string => `${col},${row}`;

const MESH_KEY: Record<ResourceType, string> = {
  gold: 'res_gold_crystal',
  wood: 'res_wood_bundle',
  ore: 'res_ore_chunk',
};
const CRYSTAL_VALUE: Record<ResourceType, number> = {
  gold: ECONOMY.crystalValue,
  wood: ECONOMY.woodCrystalValue,
  ore: ECONOMY.oreCrystalValue,
};

/** Pick a resource type using PREP.resourceWeights (gold/wood/ore odds, summing to 1). */
function pickResourceType(): ResourceType {
  const { gold, wood } = PREP.resourceWeights;
  const r = Math.random();
  if (r < gold) return 'gold';
  if (r < gold + wood) return 'wood';
  return 'ore';
}

/**
 * CrystalSpawner — during the Preparation phase, pops collectible gold/wood/ore pickups onto free
 * grass tiles at a steady cadence (capped), and manages their lifecycle. It exposes the pickups'
 * root objects for raycast picking and resolves a picked object back to its Resource for collection.
 */
export class CrystalSpawner {
  private readonly scene: THREE.Scene;
  private readonly assets: AssetManager;
  private readonly grid: Grid;
  private readonly group = new THREE.Group();

  private readonly active: Resource[] = [];
  private readonly roots: THREE.Object3D[] = [];
  private readonly byRoot = new Map<THREE.Object3D, Resource>();
  private readonly occupied = new Set<string>();

  private timer = 0;
  private enabled = false;

  constructor(scene: THREE.Scene, assets: AssetManager, grid: Grid) {
    this.scene = scene;
    this.assets = assets;
    this.grid = grid;
    this.group.name = 'Crystals';
    this.scene.add(this.group);
  }

  async prime(): Promise<void> {
    await this.assets.preload(['res_gold_crystal', 'res_wood_bundle', 'res_ore_chunk']);
  }

  get count(): number {
    return this.active.length;
  }

  /** Objects to raycast against for picking. */
  pickables(): THREE.Object3D[] {
    return this.roots;
  }

  start(): void {
    this.enabled = true;
    this.timer = 0;
    for (let i = 0; i < PREP.initialCrystals; i++) this.trySpawn();
  }

  stop(): void {
    this.enabled = false;
  }

  /** Remove every crystal immediately (e.g. when leaving the Prep phase). */
  clear(): void {
    for (const r of this.active) this.group.remove(r.object);
    this.active.length = 0;
    this.roots.length = 0;
    this.byRoot.clear();
    this.occupied.clear();
  }

  update(dt: number, elapsed: number): void {
    for (const r of this.active) r.update(dt, elapsed);

    if (this.enabled) {
      this.timer += dt;
      if (this.timer >= PREP.spawnInterval && this.active.length < PREP.maxCrystals) {
        this.timer = 0;
        this.trySpawn();
      }
    }
  }

  /** Resolve a raycast-hit object to its pickup and start collecting it. Returns its type + value. */
  collectByRoot(root: THREE.Object3D): { type: ResourceType; value: number } | null {
    const r = this.byRoot.get(root);
    if (!r || r.collecting) return null;

    // Remove from the pickable set immediately so it can't be double-collected.
    this.byRoot.delete(root);
    const ri = this.roots.indexOf(root);
    if (ri >= 0) this.roots.splice(ri, 1);
    this.occupied.delete(tileKey(r.col, r.row));

    r.collect(() => this.remove(r));
    return { type: r.type, value: r.value };
  }

  private remove(r: Resource): void {
    this.group.remove(r.object);
    const ai = this.active.indexOf(r);
    if (ai >= 0) this.active.splice(ai, 1);
    // roots/byRoot/occupied already cleared in collectByRoot for collected crystals; be safe.
    const rr = this.roots.indexOf(r.object);
    if (rr >= 0) this.roots.splice(rr, 1);
    this.byRoot.delete(r.object);
    this.occupied.delete(tileKey(r.col, r.row));
  }

  private trySpawn(): void {
    const cell = this.pickFreeGrassTile();
    if (!cell) return;
    const type = pickResourceType();
    const obj = this.assets.instance(MESH_KEY[type]);
    const pos = this.grid.tileToWorld(cell.col, cell.row, BOARD.grassTop + 0.02);
    obj.position.copy(pos);
    obj.scale.setScalar(0.001);
    this.group.add(obj);

    const r = new Resource(obj, cell.col, cell.row, CRYSTAL_VALUE[type], pos.y, type);
    this.active.push(r);
    this.roots.push(obj);
    this.byRoot.set(obj, r);
    this.occupied.add(tileKey(cell.col, cell.row));
  }

  private pickFreeGrassTile(): { col: number; row: number } | null {
    const candidates: Array<{ col: number; row: number }> = [];
    this.grid.forEach((t) => {
      if (t.type === TileType.Grass && !t.occupied && !this.occupied.has(tileKey(t.col, t.row))) {
        candidates.push({ col: t.col, row: t.row });
      }
    });
    if (candidates.length === 0) return null;
    return candidates[Math.floor(Math.random() * candidates.length)];
  }
}
