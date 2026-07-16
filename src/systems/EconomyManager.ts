import { ECONOMY } from '../config/GameConfig';

/**
 * EconomyManager — the single gold pool. Gold is both build currency and (from M4) cannon ammo.
 * Harvester towers will raise the passive rate. Gold is tracked as a float so passive income
 * accrues smoothly; the UI displays the floored value.
 */
export class EconomyManager {
  private _gold: number;
  private _rate = 0; // passive gold per second

  constructor(startingGold: number = ECONOMY.startingGold) {
    this._gold = startingGold;
  }

  get gold(): number {
    return this._gold;
  }

  get rate(): number {
    return this._rate;
  }

  add(amount: number): void {
    this._gold = Math.max(0, this._gold + amount);
  }

  canAfford(cost: number): boolean {
    return this._gold >= cost;
  }

  /** Spend if affordable; returns whether the transaction succeeded. */
  trySpend(cost: number): boolean {
    if (this._gold < cost) return false;
    this._gold -= cost;
    return true;
  }

  setPassiveRate(rate: number): void {
    this._rate = Math.max(0, rate);
  }

  addPassiveRate(delta: number): void {
    this._rate = Math.max(0, this._rate + delta);
  }

  update(dt: number): void {
    if (this._rate > 0) this._gold += this._rate * dt;
  }

  /** Reset to a fresh game state. */
  reset(startingGold: number = ECONOMY.startingGold): void {
    this._gold = startingGold;
    this._rate = 0;
  }
}
