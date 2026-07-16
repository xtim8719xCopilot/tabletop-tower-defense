import * as THREE from 'three';
import { AssetManager } from '../core/AssetManager';
import type { BuildableDef } from '../config/Buildables';
import type { Grid } from '../world/Grid';
import { Tower, type CombatContext } from '../entities/Tower';
import { Trap } from '../entities/Trap';
import type { Placeable } from '../entities/Placeable';
import type { MaterialsManager } from './MaterialsManager';

/**
 * TowerManager — owns every placed tower and trap. In M3 it instantiates them (procedural mesh or
 * GLB), parents them under one group, and drives their idle updates. M4 will add targeting, firing,
 * and trap triggering on top of the lists it maintains here.
 */
export class TowerManager {
  private readonly scene: THREE.Scene;
  private readonly assets: AssetManager;
  private readonly group = new THREE.Group();

  readonly towers: Tower[] = [];
  readonly traps: Trap[] = [];
  private readonly byObject = new Map<THREE.Object3D, Placeable>();

  constructor(scene: THREE.Scene, assets: AssetManager) {
    this.scene = scene;
    this.assets = assets;
    this.group.name = 'Structures';
    this.scene.add(this.group);
  }

  async prime(): Promise<void> {
    await this.assets.preload([
      'tower_archer',
      'tower_harvester',
      'tower_cannon',
      'tower_lumbermill',
      'tower_quarry',
      'trap_frost',
      'trap_spike',
    ]);
  }

  place(def: BuildableDef, col: number, row: number, worldPos: THREE.Vector3): Tower | Trap {
    const obj = this.assets.instance(def.meshKey);
    obj.position.copy(worldPos);
    this.group.add(obj);

    if (def.kind === 'tower') {
      const tower = new Tower(def, obj, col, row);
      this.towers.push(tower);
      this.byObject.set(obj, tower);
      return tower;
    }
    const trap = new Trap(def, obj, col, row);
    this.traps.push(trap);
    this.byObject.set(obj, trap);
    return trap;
  }

  /** Root objects for raycast selection of placed structures. */
  pickables(): THREE.Object3D[] {
    const out: THREE.Object3D[] = [];
    for (const t of this.towers) out.push(t.object);
    for (const tr of this.traps) out.push(tr.object);
    return out;
  }

  getByObject(obj: THREE.Object3D): Placeable | null {
    return this.byObject.get(obj) ?? null;
  }

  /** Remove a placed structure (sold). The caller frees its grid tile. */
  remove(p: Placeable): void {
    this.group.remove(p.object);
    const ti = this.towers.indexOf(p as Tower);
    if (ti >= 0) this.towers.splice(ti, 1);
    const pi = this.traps.indexOf(p as Trap);
    if (pi >= 0) this.traps.splice(pi, 1);
    this.byObject.delete(p.object);
  }

  update(dt: number, elapsed: number, materials: MaterialsManager): void {
    for (const t of this.towers) t.update(dt, elapsed, materials);
    for (const tr of this.traps) tr.update(dt, elapsed);
  }

  /** Combat pass — run only during a wave. Towers fire; traps trigger. */
  combat(dt: number, ctx: CombatContext): void {
    for (const t of this.towers) t.combat(dt, ctx);
    for (const tr of this.traps) tr.combat(dt, ctx);
  }

  /** Remove every placed structure and free its tile (new game). */
  clearAll(grid: Grid): void {
    for (const t of this.towers) {
      this.group.remove(t.object);
      const tile = grid.get(t.col, t.row);
      if (tile) tile.occupied = false;
    }
    for (const tr of this.traps) {
      this.group.remove(tr.object);
      const tile = grid.get(tr.col, tr.row);
      if (tile) tile.occupied = false;
    }
    this.towers.length = 0;
    this.traps.length = 0;
    this.byObject.clear();
  }
}
