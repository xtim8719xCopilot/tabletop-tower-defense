export type MaterialType = 'wood' | 'ore';

/**
 * MaterialsManager — the shared wood/ore stockpiles. Lumber Mills and Ore Quarries add passive
 * production here (mirroring EconomyManager's gold rate); Archer/Cannon towers draw from it to
 * top up their own local ammo magazines (see Tower.ts). Unlike gold, materials are never spent to
 * build — they only exist to feed tower magazines.
 */
export class MaterialsManager {
  private stock: Record<MaterialType, number> = { wood: 0, ore: 0 };
  private rate: Record<MaterialType, number> = { wood: 0, ore: 0 };

  get(type: MaterialType): number {
    return this.stock[type];
  }

  getRate(type: MaterialType): number {
    return this.rate[type];
  }

  add(type: MaterialType, amount: number): void {
    this.stock[type] = Math.max(0, this.stock[type] + amount);
  }

  addPassiveRate(type: MaterialType, delta: number): void {
    this.rate[type] = Math.max(0, this.rate[type] + delta);
  }

  /** Zero every production rate (collectors cleared) without touching the banked stockpile. */
  resetRates(): void {
    this.rate.wood = 0;
    this.rate.ore = 0;
  }

  /** Draw up to `amount` from the stockpile; returns what was actually available (may be less). */
  spendUpTo(type: MaterialType, amount: number): number {
    const got = Math.min(this.stock[type], amount);
    this.stock[type] -= got;
    return got;
  }

  update(dt: number): void {
    if (this.rate.wood > 0) this.stock.wood += this.rate.wood * dt;
    if (this.rate.ore > 0) this.stock.ore += this.rate.ore * dt;
  }

  /** Reset to a fresh game state (banked stock included). */
  reset(): void {
    this.stock = { wood: 0, ore: 0 };
    this.rate = { wood: 0, ore: 0 };
  }
}
