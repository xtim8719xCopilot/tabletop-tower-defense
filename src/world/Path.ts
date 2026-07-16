import * as THREE from 'three';
import { BOARD } from '../config/GameConfig';
import type { Grid } from './Grid';

export interface Cell {
  col: number;
  row: number;
}

/**
 * Path — the road enemies follow from the spawn portal to the core keep. Cells are an ordered,
 * contiguous list of tile coordinates; consecutive anchors always share a row or column so the
 * connecting run is purely orthogonal. Enemy waypoints are the world-space centres of these cells.
 *
 * The first battlefield uses a hand-tuned serpentine (reset()). Every regenerated map calls
 * regenerate(rng) to lay a fresh randomized switchback — different lane rows, turn columns, and
 * number of switchbacks each time — so no two maps play the same, while staying a clean,
 * non-self-intersecting snake from the left edge to the right side of the board.
 */
export class Path {
  cells: Cell[] = [];
  spawn: Cell = { col: 0, row: 0 };
  core: Cell = { col: 0, row: 0 };

  private readonly cols: number;
  private readonly rows: number;

  constructor(cols = BOARD.cols, rows = BOARD.rows) {
    this.cols = cols;
    this.rows = rows;
    this.reset();
  }

  /** Restore the authored serpentine (the intro battlefield / a fresh game). */
  reset(): void {
    this.setCells(Path.buildSerpentine(this.cols, this.rows));
  }

  /** Lay a new randomized switchback path for a procedurally generated battlefield. */
  regenerate(rng: () => number): void {
    this.setCells(Path.buildRandomSerpentine(this.cols, this.rows, rng));
  }

  /** World-space centres of each path cell, at the given surface height. */
  worldWaypoints(grid: Grid, y: number): THREE.Vector3[] {
    return this.cells.map((c) => grid.tileToWorld(c.col, c.row, y));
  }

  private setCells(cells: Cell[]): void {
    this.cells = cells;
    this.spawn = cells[0];
    this.core = cells[cells.length - 1];
  }

  /** Connect an ordered list of orthogonally-aligned anchors into a contiguous cell run. */
  private static connect(anchors: Cell[]): Cell[] {
    const cells: Cell[] = [];
    const push = (c: Cell): void => {
      const last = cells[cells.length - 1];
      if (!last || last.col !== c.col || last.row !== c.row) cells.push(c);
    };
    for (let i = 0; i < anchors.length - 1; i++) {
      const a = anchors[i];
      const b = anchors[i + 1];
      const dc = Math.sign(b.col - a.col);
      const dr = Math.sign(b.row - a.row);
      let c = a.col;
      let r = a.row;
      push({ col: c, row: r });
      while (c !== b.col || r !== b.row) {
        c += dc;
        r += dr;
        push({ col: c, row: r });
      }
    }
    return cells;
  }

  private static buildSerpentine(cols: number, _rows: number): Cell[] {
    // Anchors chosen to snake down the board; each pair shares a row or column.
    const maxCol = cols - 1;
    const anchors: Cell[] = [
      { col: 0, row: 2 },
      { col: maxCol - 2, row: 2 },
      { col: maxCol - 2, row: 4 },
      { col: 2, row: 4 },
      { col: 2, row: 6 },
      { col: maxCol - 2, row: 6 },
      { col: maxCol - 2, row: 7 },
    ];
    return Path.connect(anchors);
  }

  /**
   * A randomized version of the serpentine. Enters on the left edge, runs across to a right turn
   * column, drops to the next lane, runs back to a left turn column, and so on for a random number
   * of lanes, ending at the core on the right side. Lanes are distinct, ascending rows and turns
   * only happen at the two extreme columns, so verticals never overlap and the path can't cross
   * itself.
   */
  private static buildRandomSerpentine(cols: number, rows: number, rng: () => number): Cell[] {
    const maxCol = cols - 1;
    const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));
    const pick = (a: number, b: number): number => a + Math.floor(rng() * (b - a + 1));

    // 3 or 4 horizontal lanes spread down the board. Placed by distributing the board's spare
    // vertical rows ("slack") randomly between the lanes while guaranteeing a strictly ascending
    // order with a >=2 row gap — so the switchbacks never touch and the snake can't cross itself.
    const laneCount = rows >= 9 && rng() < 0.5 ? 4 : 3;
    const gap = 2;
    const minRow = 1;
    const maxRow = rows - 2;
    let slack = Math.max(0, maxRow - minRow - gap * (laneCount - 1));

    const lanes: number[] = [];
    const off0 = Math.floor(rng() * (slack + 1));
    slack -= off0;
    let r = minRow + off0;
    lanes.push(r);
    for (let k = 1; k < laneCount; k++) {
      const extra = Math.floor(rng() * (slack + 1));
      slack -= extra;
      r = Math.min(maxRow, r + gap + extra);
      lanes.push(r);
    }

    const left = pick(1, 2);
    const right = maxCol - pick(2, 3);
    // Always drop at least one row into the core so the final approach is vertical — the keep is
    // drawn with a fixed door facing the incoming (−Z) road.
    const coreRow = clamp(lanes[lanes.length - 1] + pick(1, 2), 1, rows - 1);

    const anchors: Cell[] = [{ col: 0, row: lanes[0] }]; // spawn on the left edge
    for (let k = 0; k < laneCount; k++) {
      const turnCol = k % 2 === 0 ? right : left;
      anchors.push({ col: turnCol, row: lanes[k] }); // run across this lane
      const nextRow = k < laneCount - 1 ? lanes[k + 1] : coreRow;
      anchors.push({ col: turnCol, row: nextRow }); // drop to the next lane (or the core)
    }
    return Path.connect(anchors);
  }
}
