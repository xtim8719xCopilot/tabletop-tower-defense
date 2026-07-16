import * as THREE from 'three';
import { BOARD } from '../config/GameConfig';

export enum TileType {
  Grass = 'grass',
  Path = 'path',
}

export interface Tile {
  col: number;
  row: number;
  type: TileType;
  /** Occupied by a tower/trap/prop (blocks building). */
  occupied: boolean;
}

/**
 * Grid — the mathematical coordinate grid underlying the board. Owns tile classification and
 * occupancy, and converts between tile coordinates and world positions. The grid is centred on
 * the world origin so the board sits symmetrically under the camera.
 */
export class Grid {
  readonly cols = BOARD.cols;
  readonly rows = BOARD.rows;
  readonly tile = BOARD.tile;

  private readonly tiles: Tile[][];

  constructor() {
    this.tiles = [];
    for (let r = 0; r < this.rows; r++) {
      const row: Tile[] = [];
      for (let c = 0; c < this.cols; c++) {
        row.push({ col: c, row: r, type: TileType.Grass, occupied: false });
      }
      this.tiles.push(row);
    }
  }

  inBounds(col: number, row: number): boolean {
    return col >= 0 && col < this.cols && row >= 0 && row < this.rows;
  }

  get(col: number, row: number): Tile | null {
    return this.inBounds(col, row) ? this.tiles[row][col] : null;
  }

  setType(col: number, row: number, type: TileType): void {
    const t = this.get(col, row);
    if (t) t.type = type;
  }

  /** Restore every tile to unoccupied grass — used before re-classifying a regenerated map. */
  reset(): void {
    this.forEach((t) => {
      t.type = TileType.Grass;
      t.occupied = false;
    });
  }

  /** World-space centre of a tile. `y` is the surface height to place things at. */
  tileToWorld(col: number, row: number, y = 0): THREE.Vector3 {
    const x = (col - (this.cols - 1) / 2) * this.tile;
    const z = (row - (this.rows - 1) / 2) * this.tile;
    return new THREE.Vector3(x, y, z);
  }

  /** Nearest tile to a world (x, z), or null if outside the grid. */
  worldToTile(x: number, z: number): { col: number; row: number } | null {
    const col = Math.round(x / this.tile + (this.cols - 1) / 2);
    const row = Math.round(z / this.tile + (this.rows - 1) / 2);
    return this.inBounds(col, row) ? { col, row } : null;
  }

  forEach(cb: (tile: Tile) => void): void {
    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) cb(this.tiles[r][c]);
    }
  }
}
