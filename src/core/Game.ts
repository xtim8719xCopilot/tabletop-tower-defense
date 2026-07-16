import * as THREE from 'three';
import { Renderer } from './Renderer';
import { CameraRig } from './Camera';
import { AssetManager } from './AssetManager';
import { Loop } from './Loop';
import { Input } from './Input';
import { Map as GameMap } from '../world/Map';
import { TileType } from '../world/Grid';
import { EconomyManager } from '../systems/EconomyManager';
import { MaterialsManager, type MaterialType } from '../systems/MaterialsManager';
import { CrystalSpawner } from '../systems/CrystalSpawner';
import { UI, type HudState, type UpgradeInfo } from '../ui/UI';
import { TowerManager } from '../systems/TowerManager';
import { Placement } from '../systems/Placement';
import { WaveManager } from '../systems/WaveManager';
import { ProjectileSystem } from '../systems/ProjectileSystem';
import { Effects } from '../effects/Effects';
import { AmbientParticles } from '../effects/AmbientParticles';
import { AudioManager } from './AudioManager';
import { BUILDABLES, BUILDABLE_MAP, type BuildableDef } from '../config/Buildables';
import { waveFor, hpScale } from '../config/Waves';
import { DIFFICULTIES, difficultyById, DEFAULT_DIFFICULTY, type DifficultyDef } from '../config/Difficulty';
import { IS_TOUCH } from './Device';
import type { Enemy } from '../entities/Enemy';
import type { CombatContext } from '../entities/Tower';
import type { Placeable } from '../entities/Placeable';
import { Phase, PREP, CORE, BOARD } from '../config/GameConfig';

const AMMO_ICON: Record<'wood' | 'ore', string> = { wood: '🪵', ore: '🪨' };

/** Build a tray-card tooltip (HTML) describing a buildable's role and stats. */
function describeBuildable(def: BuildableDef): string {
  const parts: string[] = [`<b>${def.name}</b>`, def.blurb];
  if (def.kind === 'tower') {
    if (def.harvestRate) {
      const icon = def.resource === 'wood' || def.resource === 'ore' ? AMMO_ICON[def.resource] : '◈';
      parts.push(`<span class="tip-stat">+${def.harvestRate} ${icon}/sec</span>`);
    }
    if (def.range) {
      const stats = [`⚔ ${def.damage} dmg`, `◎ ${def.range.toFixed(1)} range`, `${def.fireRate}/s`];
      if (def.ammoType) stats.push(`${AMMO_ICON[def.ammoType]} ${def.startAmmo}/${def.maxAmmo} ammo`);
      parts.push(`<span class="tip-stat">${stats.join(' · ')}</span>`);
    }
  } else if (def.id === 'frost') {
    parts.push(`<span class="tip-stat">slow ${Math.round((1 - (def.slow ?? 0)) * 100)}% for ${def.slowDuration}s</span>`);
  } else {
    parts.push(`<span class="tip-stat">⚔ ${def.damage} dmg burst</span>`);
  }
  return parts.join('<br>');
}

/** Route a resource-producing/consuming amount to the right pool (gold vs. a MaterialsManager type). */
function isMaterial(resource: 'gold' | 'wood' | 'ore' | undefined): resource is MaterialType {
  return resource === 'wood' || resource === 'ore';
}

/**
 * Game — the root orchestrator and phase state machine.
 *
 * Flow (a "round" cycles through these): PREP → BUILD → WAVE → PREP(next round). In M2 the
 * Preparation phase is fully playable — crystals spawn, the player clicks them to bank gold — while
 * Build and Wave are labelled placeholders that the following milestones fill in. Every phase is
 * announced with a banner and drives a single context action button.
 *
 * All per-frame work lives in tick(dt); the RAF loop and the manual advance() both call it, so the
 * game can be simulated even when requestAnimationFrame is paused (off-screen preview tab).
 */
export class Game {
  private readonly container: HTMLElement;
  private readonly renderer: Renderer;
  private readonly cameraRig: CameraRig;
  private readonly assets: AssetManager;
  private readonly map: GameMap;
  private readonly economy: EconomyManager;
  private readonly materials: MaterialsManager;
  private readonly spawner: CrystalSpawner;
  private readonly towerManager: TowerManager;
  private readonly effects: Effects;
  private readonly ambient: AmbientParticles;
  private readonly projectiles: ProjectileSystem;
  private readonly waveManager: WaveManager;
  private readonly audio: AudioManager;
  private readonly ui: UI;
  private readonly loop: Loop;
  private readonly outlineTargets: THREE.Object3D[] = [];
  private input: Input | null = null;
  private placement: Placement | null = null;
  private selectedBuildable: string | null = null;
  private selectedStructure: Placeable | null = null;
  private readonly selectionRing: THREE.Mesh;

  private phase: Phase = Phase.Boot;
  private round = 1; // global, ever-increasing round counter — drives endless HP scaling
  private prepTimeLeft = 0;
  private coreHp: number = CORE.maxHp;
  private coreMax: number = CORE.maxHp;
  private difficulty: DifficultyDef = difficultyById(DEFAULT_DIFFICULTY);
  private time = 0;
  private gameStarted = false;

  private readonly scratch = new THREE.Vector3();
  private readonly onResize = (): void => this.handleResize();
  private resizeObserver: ResizeObserver | null = null;

  constructor(container: HTMLElement) {
    this.container = container;
    this.renderer = new Renderer(container);
    this.cameraRig = new CameraRig(this.renderer.domElement, this.renderer.aspect);
    this.assets = new AssetManager();
    this.map = new GameMap(this.renderer.scene, this.assets);
    this.economy = new EconomyManager();
    this.materials = new MaterialsManager();
    this.spawner = new CrystalSpawner(this.renderer.scene, this.assets, this.map.grid);
    this.towerManager = new TowerManager(this.renderer.scene, this.assets);
    this.effects = new Effects(this.renderer.scene);
    this.ambient = new AmbientParticles(this.renderer.scene);
    this.projectiles = new ProjectileSystem(this.renderer.scene, this.assets, this.effects);
    this.waveManager = new WaveManager(this.renderer.scene, this.assets);
    this.audio = new AudioManager();
    this.ui = new UI();
    this.loop = new Loop();

    const ringGeo = new THREE.RingGeometry(0.9, 1.0, 48);
    ringGeo.rotateX(-Math.PI / 2);
    this.selectionRing = new THREE.Mesh(
      ringGeo,
      new THREE.MeshBasicMaterial({ color: 0xffe07a, transparent: true, opacity: 0.5, side: THREE.DoubleSide, depthWrite: false }),
    );
    this.selectionRing.visible = false;
    this.renderer.scene.add(this.selectionRing);
  }

  get currentPhase(): Phase {
    return this.phase;
  }

  async start(): Promise<void> {
    await this.map.build();
    await this.spawner.prime();
    await this.towerManager.prime();
    await this.waveManager.prime();
    await this.projectiles.prime();
    this.waveManager.setWaypoints(this.map.path.worldWaypoints(this.map.grid, BOARD.pathTop));
    this.cameraRig.frame();

    // Click-to-collect picking (coexists with the camera's drag handling).
    this.input = new Input(
      this.renderer.domElement,
      this.cameraRig.camera,
      () => this.pickables(),
      (obj, point) => this.handlePick(obj, point),
      () => this.deselectStructure(),
    );

    // Build-phase hologram placement.
    this.placement = new Placement({
      dom: this.renderer.domElement,
      camera: this.cameraRig.camera,
      scene: this.renderer.scene,
      grid: this.map.grid,
      economy: this.economy,
      assets: this.assets,
      onPlace: (def, col, row) => this.placeBuildable(def, col, row),
      onCancel: () => {
        this.selectedBuildable = null;
      },
      onInvalidTap: () => this.ui.toast("Can't build there"),
    });

    window.addEventListener('resize', this.onResize);
    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);
    this.handleResize();

    this.loop.add((dt) => {
      this.tick(dt);
      this.renderer.render(this.cameraRig.camera);
    });
    this.loop.start();

    this.hideBoot();
    this.ui.setSoundToggle(() => {
      const muted = this.audio.toggleMute();
      this.ui.updateSoundIcon(muted);
      this.audio.play('click');
    }, this.audio.isMuted);
    // Show the title screen; picking a difficulty is the gesture that unlocks audio and starts play.
    this.ui.showTitle(
      DIFFICULTIES.map((d) => ({ id: d.id, name: d.name, blurb: d.blurb })),
      (id) => this.startGame(id),
    );
  }

  private startGame(difficultyId: string = DEFAULT_DIFFICULTY): void {
    if (this.gameStarted) return;
    this.gameStarted = true;
    this.difficulty = difficultyById(difficultyId);
    this.coreMax = this.difficulty.coreHp;
    this.coreHp = this.difficulty.coreHp;
    this.economy.reset(this.difficulty.startingGold);
    void this.audio.resume();
    this.ui.hideTitle();
    this.enterPrep();
  }

  /** One simulation + view step. Shared by the RAF loop and manual advance(). */
  private tick(dt: number): void {
    this.time += dt;
    this.cameraRig.update(dt);
    this.updatePhase(dt);
    // Passive gold/wood/ore production pauses during the player-paced Build phase — otherwise
    // taking your time deciding what to build would farm free resources indefinitely. Prep's own
    // click-to-collect crystals and Wave's real-time economy are unaffected.
    if (this.phase !== Phase.Build) {
      this.economy.update(dt);
      this.materials.update(dt);
    }
    this.map.update(this.time);
    this.spawner.update(dt, this.time);
    this.towerManager.update(dt, this.time, this.materials);
    if (this.phase === Phase.Wave) this.updateWave(dt);
    this.projectiles.update(dt, this.waveManager.enemies);
    this.effects.update(dt);
    this.ambient.update(dt, this.time);
    this.placement?.update(dt, this.time);
    this.updateOutlineTargets();
    this.ui.render(this.hudState(), dt);
    if (this.phase === Phase.Build || this.phase === Phase.Wave) this.ui.updateBuildTray(this.economy.gold, this.selectedBuildable);
    if (this.selectedStructure) this.ui.updateUpgradePanel(this.infoFor(this.selectedStructure));
  }

  private updateWave(dt: number): void {
    const ctx: CombatContext = {
      enemies: this.waveManager.enemies,
      projectiles: this.projectiles,
      effects: this.effects,
      audio: this.audio,
    };
    this.waveManager.update(dt, this.cameraRig.camera, {
      onReachCore: (e) => this.onReachCore(e),
      onKilled: (e) => this.onEnemyKilled(e),
    });
    this.towerManager.combat(dt, ctx);

    if (this.coreHp <= 0) {
      this.enterLost();
      return;
    }
    if (this.waveManager.isComplete()) this.endWave();
  }

  private onReachCore(e: Enemy): void {
    this.coreHp = Math.max(0, this.coreHp - e.def.coreDamage);
    this.effects.burst(e.position, 0xff5a5a, 10, { speed: 2.6, life: 0.5 });
    this.audio.play('coreHit');
  }

  private onEnemyKilled(e: Enemy): void {
    this.effects.burst(e.position, 0xf2e6c8, 12, { speed: 2.8, life: 0.5, size: 0.24 });
    // Gold from kills is auto-collected — no tap required, so it can't pile up unclaimed while
    // you're busy defending.
    const reward = Math.max(1, Math.round(e.def.reward * this.difficulty.rewardMul));
    this.economy.add(reward);
    this.audio.play('death', { pan: this.panFor(e.position) });
    this.ui.floatingGain(this.projectX(e.position), this.projectY(e.position), reward, '◈');
  }

  /** Stereo pan (-1..1) for a world position, from its horizontal screen placement. */
  private panFor(worldPoint: THREE.Vector3): number {
    const ndc = this.scratch.copy(worldPoint).project(this.cameraRig.camera).x;
    return Math.max(-1, Math.min(1, ndc));
  }

  /** The units (towers, traps, enemies) get a toon outline; tiles and props don't. */
  private updateOutlineTargets(): void {
    this.outlineTargets.length = 0;
    for (const t of this.towerManager.towers) this.outlineTargets.push(t.object);
    for (const tr of this.towerManager.traps) this.outlineTargets.push(tr.object);
    for (const e of this.waveManager.enemies) this.outlineTargets.push(e.object);
    this.renderer.setOutlineTargets(this.outlineTargets);
  }

  private updatePhase(dt: number): void {
    if (this.phase === Phase.Prep) {
      this.prepTimeLeft -= dt;
      if (this.prepTimeLeft <= 0) {
        this.prepTimeLeft = 0;
        this.endPrep();
      }
    }
  }

  private hudState(): HudState {
    return {
      phase: this.phase,
      round: this.round,
      gold: this.economy.gold,
      wood: this.materials.get('wood'),
      ore: this.materials.get('ore'),
      showWood: this.materials.get('wood') > 0 || this.materials.getRate('wood') > 0,
      showOre: this.materials.get('ore') > 0 || this.materials.getRate('ore') > 0,
      prepTimeLeft: this.prepTimeLeft,
      prepDuration: PREP.duration,
      coreHp: this.coreHp,
      coreMax: this.coreMax,
      waveRemaining: this.waveManager.remaining,
      waveTotal: this.waveManager.total,
    };
  }

  // --- Phase transitions ------------------------------------------------------

  private enterPrep(): void {
    this.phase = Phase.Prep;
    this.prepTimeLeft = PREP.duration;
    // Building carries over from Build through Wave now (see startWave()); Prep itself stays
    // collect-only, so close out any tray/placement state left open from the previous round.
    this.ui.hideBuildTray();
    this.placement?.cancel();
    this.spawner.start();
    this.audio.setRoundTheme(this.round);
    this.audio.play('prep');
    this.ui.banner('Preparation', `Round ${this.round}`);
    this.ui.hint(IS_TOUCH ? 'Tap the glowing pickups for gold, wood & ore' : 'Click the glowing pickups for gold, wood & ore');
    this.ui.setAction('Start Building', () => {
      this.audio.play('click');
      this.endPrep();
    });
  }

  private endPrep(): void {
    if (this.phase !== Phase.Prep) return;
    this.spawner.stop();
    this.spawner.clear();
    this.enterBuild();
  }

  private enterBuild(): void {
    this.phase = Phase.Build;
    this.selectedBuildable = null;
    this.audio.play('buildPhase');
    this.ui.banner('Build Phase', 'Fortify your defenses');
    this.ui.hint(
      IS_TOUCH
        ? 'Pick a card, tap a tile to preview, tap again to build — pick again for the next one'
        : 'Pick a card, then click a highlighted tile to build — pick again for the next one',
    );
    this.ui.setAction('Start Wave', () => {
      this.audio.play('click');
      this.startWave();
    });
    this.ui.showBuildTray(
      BUILDABLES.map((b) => ({ id: b.id, name: b.name, cost: b.cost, icon: b.icon, tooltip: describeBuildable(b) })),
      (id) => this.onSelectBuildable(id),
      () => this.cancelBuild(),
    );
  }

  private startWave(): void {
    if (this.phase !== Phase.Build) return;
    // The build tray and any in-progress placement stay open — building continues into the wave.
    this.enterWave();
  }

  /** Deselect the currently-chosen buildable card, cancelling any in-progress placement preview. */
  private cancelBuild(): void {
    if (!this.selectedBuildable) return;
    this.placement?.cancel();
    this.selectedBuildable = null;
  }

  private onSelectBuildable(id: string): void {
    if ((this.phase !== Phase.Build && this.phase !== Phase.Wave) || !this.placement) return;
    this.deselectStructure();
    if (this.selectedBuildable === id) {
      this.cancelBuild();
      return;
    }
    const def = BUILDABLE_MAP[id];
    if (!def) return;
    this.audio.play('click');
    this.selectedBuildable = id;
    this.placement.select(def);
    if (!this.economy.canAfford(def.cost)) this.ui.toast('Not enough gold');
  }

  private placeBuildable(def: BuildableDef, col: number, row: number): void {
    if (!this.economy.trySpend(def.cost)) return;
    const tile = this.map.grid.get(col, row);
    if (tile) tile.occupied = true;
    const y = def.placeOn === 'path' ? BOARD.pathTop : BOARD.grassTop;
    const pos = this.map.grid.tileToWorld(col, row, y);
    this.towerManager.place(def, col, row, pos);
    if (def.harvestRate) {
      if (isMaterial(def.resource)) this.materials.addPassiveRate(def.resource, def.harvestRate);
      else this.economy.addPassiveRate(def.harvestRate);
    }
    this.audio.play('build');
    this.ui.toast(`${def.name} placed`);
  }

  private enterWave(): void {
    this.phase = Phase.Wave;
    // HP scaling keys off the true, ever-increasing global round — never resets, so the game keeps
    // escalating endlessly even though the battlefield itself changes every round.
    const hpMul = hpScale(this.round) * this.difficulty.enemyHpMul;
    this.waveManager.start(waveFor(this.round), hpMul, this.difficulty.enemySpeedMul);
    this.audio.play('waveStart');
    this.ui.banner(`Wave ${this.round}`, 'Defend the keep');
    this.ui.hint('Defend the keep — you can still build');
    this.ui.hideAction();
  }

  private endWave(): void {
    if (this.phase !== Phase.Wave) return;
    this.projectiles.clear();
    this.spawner.clear();
    this.round += 1;
    // A brand-new procedural battlefield every round — no two playthroughs alike.
    this.advanceToNewMap();
    this.enterPrep();
  }

  /**
   * Forge a fresh procedurally-generated battlefield. Towers can't carry over (the road is
   * different), so they're cleared and their passive income reset — but the player keeps their
   * gold and the global round keeps climbing, so difficulty rises round after round. Endless.
   */
  private advanceToNewMap(): void {
    this.deselectStructure();
    this.towerManager.clearAll(this.map.grid);
    this.economy.setPassiveRate(0);
    this.materials.resetRates();
    this.map.rebuild(1337 + this.round * 7919);
    this.waveManager.setWaypoints(this.map.path.worldWaypoints(this.map.grid, BOARD.pathTop));
    this.cameraRig.frame();
    this.audio.play('win');
    this.ui.toast('⚔ New battlefield forged!');
  }

  private enterLost(): void {
    this.phase = Phase.Lost;
    this.waveManager.clear();
    this.projectiles.clear();
    this.spawner.clear();
    this.audio.play('lose');
    this.ui.hideBuildTray();
    this.ui.banner('Defeat', 'The keep has fallen');
    this.ui.hint('');
    this.ui.setAction('Try Again', () => {
      this.audio.play('click');
      this.restart();
    });
  }

  private restart(): void {
    this.waveManager.clear();
    this.projectiles.clear();
    this.spawner.clear();
    this.towerManager.clearAll(this.map.grid);
    this.map.resetToStart();
    this.waveManager.setWaypoints(this.map.path.worldWaypoints(this.map.grid, BOARD.pathTop));
    this.cameraRig.frame();
    this.economy.reset(this.difficulty.startingGold);
    this.materials.reset();
    this.placement?.cancel();
    this.deselectStructure();
    this.selectedBuildable = null;
    this.round = 1;
    this.coreHp = this.coreMax;
    this.enterPrep();
  }

  // --- Input ------------------------------------------------------------------

  /** What a click can hit: placed structures anytime; Prep's gold/wood/ore pickups during Prep
   *  only (kills now auto-collect their gold, so nothing drops to click during Wave). A selected
   *  buildable card owns input instead (Placement handles the tap), so nothing else is pickable. */
  private pickables(): THREE.Object3D[] {
    if (this.selectedBuildable) return [];
    if (this.phase === Phase.Build || this.phase === Phase.Wave) return this.towerManager.pickables();
    if (this.phase === Phase.Prep) return [...this.spawner.pickables(), ...this.towerManager.pickables()];
    return [];
  }

  private handlePick(obj: THREE.Object3D, point: THREE.Vector3): void {
    const structure = this.towerManager.getByObject(obj);
    if (structure) {
      this.selectStructure(structure);
      return;
    }
    if (this.phase !== Phase.Prep) return;
    const picked = this.spawner.collectByRoot(obj);
    if (picked === null) return;
    if (picked.type === 'gold') this.economy.add(picked.value);
    else this.materials.add(picked.type, picked.value);
    this.audio.play('pickup', { pan: this.panFor(point) });
    const icon = picked.type === 'gold' ? '◈' : AMMO_ICON[picked.type];
    this.ui.floatingGain(this.projectX(point), this.projectY(point), picked.value, icon);
  }

  // --- Tower selection, upgrades & selling ------------------------------------

  private selectStructure(s: Placeable): void {
    this.selectedStructure = s;
    this.audio.play('click');
    this.positionSelectionRing(s);
    this.selectionRing.visible = true;
    this.ui.showUpgradePanel(this.infoFor(s), {
      onUpgrade: () => this.upgradeSelected(),
      onSell: () => this.sellSelected(),
      onClose: () => this.deselectStructure(),
    });
  }

  private deselectStructure(): void {
    if (!this.selectedStructure) return;
    this.selectedStructure = null;
    this.selectionRing.visible = false;
    this.ui.hideUpgradePanel();
  }

  private infoFor(s: Placeable): UpgradeInfo {
    const cost = s.upgradeCost;
    return {
      icon: s.def.icon,
      name: s.def.name,
      level: s.level,
      maxLevel: s.maxLevel,
      stats: s.statsText(),
      upgradeDesc: s.upgradeDesc,
      upgradeCost: cost,
      sellValue: s.sellValue,
      canAfford: cost != null && this.economy.canAfford(cost),
    };
  }

  private upgradeSelected(): void {
    const s = this.selectedStructure;
    if (!s) return;
    const cost = s.upgradeCost;
    if (cost == null) return;
    if (!this.economy.trySpend(cost)) {
      this.ui.toast('Not enough gold');
      return;
    }
    const harvestDelta = s.upgrade();
    if (harvestDelta) {
      if (isMaterial(s.def.resource)) this.materials.addPassiveRate(s.def.resource, harvestDelta);
      else this.economy.addPassiveRate(harvestDelta);
    }
    this.audio.play('build');
    this.effects.burst(
      new THREE.Vector3(s.object.position.x, s.object.position.y + 0.8, s.object.position.z),
      0xffe07a,
      12,
      { speed: 2.4, life: 0.5, size: 0.2 },
    );
    this.positionSelectionRing(s);
    this.ui.updateUpgradePanel(this.infoFor(s));
  }

  private sellSelected(): void {
    const s = this.selectedStructure;
    if (!s) return;
    this.economy.add(s.sellValue);
    if (s.passiveContribution) {
      if (isMaterial(s.def.resource)) this.materials.addPassiveRate(s.def.resource, -s.passiveContribution);
      else this.economy.addPassiveRate(-s.passiveContribution);
    }
    const tile = this.map.grid.get(s.col, s.row);
    if (tile) tile.occupied = false;
    this.effects.burst(
      new THREE.Vector3(s.object.position.x, s.object.position.y + 0.4, s.object.position.z),
      0xf2e6c8,
      10,
      { speed: 2.4, life: 0.45 },
    );
    this.audio.play('click');
    this.ui.toast(`Sold for ◈${s.sellValue}`);
    this.towerManager.remove(s);
    this.deselectStructure();
  }

  private positionSelectionRing(s: Placeable): void {
    this.selectionRing.position.set(s.object.position.x, BOARD.grassTop + 0.05, s.object.position.z);
    this.selectionRing.scale.setScalar(s.selectionRadius);
  }

  private projectX(worldPoint: THREE.Vector3): number {
    this.scratch.copy(worldPoint).project(this.cameraRig.camera);
    return (this.scratch.x * 0.5 + 0.5) * this.container.clientWidth;
  }

  private projectY(worldPoint: THREE.Vector3): number {
    this.scratch.copy(worldPoint).project(this.cameraRig.camera);
    return (-this.scratch.y * 0.5 + 0.5) * this.container.clientHeight;
  }

  private handleResize(): void {
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    if (w === 0 || h === 0) return;
    this.renderer.resize();
    this.cameraRig.setAspect(this.renderer.aspect);
  }

  private hideBoot(): void {
    const boot = document.getElementById('boot');
    if (boot) boot.classList.add('hidden');
  }

  /** Tear down listeners, the loop, and the HUD. */
  dispose(): void {
    this.loop.stop();
    this.input?.dispose();
    this.placement?.dispose();
    this.audio.dispose();
    this.cameraRig.dispose();
    this.resizeObserver?.disconnect();
    window.removeEventListener('resize', this.onResize);
    this.ui.destroy();
  }

  // --- Debug / verification hooks --------------------------------------------

  /** Render a single frame without advancing the simulation. */
  renderNow(): void {
    this.map.update(this.time);
    this.renderer.render(this.cameraRig.camera);
  }

  /** Advance the whole simulation by dt and render — used to verify when RAF is paused. */
  advance(dt: number): void {
    this.tick(dt);
    this.renderer.render(this.cameraRig.camera);
  }

  getCameraState(): ReturnType<CameraRig['getState']> {
    return this.cameraRig.getState();
  }

  /** Minimal state snapshot for automated checks. */
  debugSnapshot(): {
    phase: Phase;
    round: number;
    gold: number;
    wood: number;
    ore: number;
    woodRate: number;
    oreRate: number;
    prepTimeLeft: number;
    crystals: number;
    towers: number;
    traps: number;
    rate: number;
    enemies: number;
    coreHp: number;
    waveRemaining: number;
  } {
    return {
      phase: this.phase,
      round: this.round,
      gold: Math.round(this.economy.gold),
      wood: Math.round(this.materials.get('wood') * 10) / 10,
      ore: Math.round(this.materials.get('ore') * 10) / 10,
      woodRate: this.materials.getRate('wood'),
      oreRate: this.materials.getRate('ore'),
      prepTimeLeft: this.prepTimeLeft,
      crystals: this.spawner.count,
      towers: this.towerManager.towers.length,
      traps: this.towerManager.traps.length,
      rate: this.economy.rate,
      enemies: this.waveManager.enemies.length,
      coreHp: this.coreHp,
      waveRemaining: this.waveManager.remaining,
    };
  }

  /** Place a buildable on a specific tile if valid (verification helper). */
  debugPlaceAt(id: string, col: number, row: number): boolean {
    const def = BUILDABLE_MAP[id];
    if (!def) return false;
    const tile = this.map.grid.get(col, row);
    if (!tile) return false;
    const typeOk = def.placeOn === 'path' ? tile.type === TileType.Path : tile.type === TileType.Grass;
    if (!typeOk || tile.occupied || !this.economy.canAfford(def.cost)) return false;
    this.placeBuildable(def, col, row);
    return true;
  }

  /** Start the game past the title screen at a chosen difficulty (verification helper). */
  debugStartGame(difficultyId: string = DEFAULT_DIFFICULTY): void {
    this.startGame(difficultyId);
  }

  /** Campaign metadata (verification helper). */
  debugMeta(): { effHpScale: Record<string, number>; difficulty: string } {
    const eff = (round: number): number => Number(hpScale(round).toFixed(2));
    return {
      // Effective enemy-HP scale at a few sample rounds — should climb continuously, never reset.
      effHpScale: { r1: eff(1), r10: eff(10), r20: eff(20), r30: eff(30) },
      difficulty: this.difficulty.id,
    };
  }

  /** The live enemy-HP scaling breakdown for the current round (verification helper). */
  debugScaling(): { round: number; roundHp: number; diffMul: number; effective: number } {
    const roundHp = hpScale(this.round);
    const diffMul = this.difficulty.enemyHpMul;
    return {
      round: this.round,
      roundHp: Number(roundHp.toFixed(2)),
      diffMul,
      effective: Number((roundHp * diffMul).toFixed(2)),
    };
  }

  /** Current round + path geometry (verification helper). */
  debugMapInfo(): {
    round: number;
    pathCells: number;
    pathTiles: number;
    spawn: { col: number; row: number };
    core: { col: number; row: number };
    towers: number;
    gold: number;
    coreHp: number;
    coreMax: number;
    difficulty: string;
  } {
    let pathTiles = 0;
    this.map.grid.forEach((t) => {
      if (t.type === TileType.Path) pathTiles++;
    });
    return {
      round: this.round,
      pathCells: this.map.path.cells.length,
      pathTiles,
      spawn: { col: this.map.path.spawn.col, row: this.map.path.spawn.row },
      core: { col: this.map.path.core.col, row: this.map.path.core.row },
      towers: this.towerManager.towers.length,
      gold: Math.round(this.economy.gold),
      coreHp: this.coreHp,
      coreMax: this.coreMax,
      difficulty: this.difficulty.id,
    };
  }

  /** Force a fresh procedural battlefield now and report/verify the new layout (verification helper). */
  debugRegenMap(seed = 42): {
    pathCells: number;
    contiguous: boolean;
    spawn: { col: number; row: number };
    core: { col: number; row: number };
  } {
    this.deselectStructure();
    this.towerManager.clearAll(this.map.grid);
    this.economy.setPassiveRate(0);
    this.materials.resetRates();
    this.map.rebuild(seed);
    this.waveManager.setWaypoints(this.map.path.worldWaypoints(this.map.grid, BOARD.pathTop));
    this.cameraRig.frame();
    const cells = this.map.path.cells;
    let contiguous = true;
    for (let i = 1; i < cells.length; i++) {
      const d = Math.abs(cells[i].col - cells[i - 1].col) + Math.abs(cells[i].row - cells[i - 1].row);
      if (d !== 1) {
        contiguous = false;
        break;
      }
    }
    return {
      pathCells: cells.length,
      contiguous,
      spawn: { col: this.map.path.spawn.col, row: this.map.path.spawn.row },
      core: { col: this.map.path.core.col, row: this.map.path.core.row },
    };
  }

  /** Composition of the wave for a given global round (verification helper). */
  debugWaveComposition(round: number): Array<{ enemy: string; count: number }> {
    return waveFor(round).groups.map((g) => ({ enemy: g.enemy, count: g.count }));
  }

  /** Jump the global round counter (keeps the current board; verification helper). */
  debugSetRound(round: number): number {
    this.round = Math.max(1, Math.floor(round));
    return this.round;
  }

  /** Run the real end-of-wave transition now (verifies the endless/new-map flow). */
  debugForceEndWave(): void {
    if (this.phase !== Phase.Wave) this.enterWave();
    this.waveManager.clear();
    this.endWave();
  }

  /** Select the first placed tower to open its upgrade panel (verification helper). */
  debugSelectFirstTower(): boolean {
    const t = this.towerManager.towers[0];
    if (!t) return false;
    this.selectStructure(t);
    return true;
  }

  /** Ammo magazine state of every placed tower, by build id (verification helper). */
  debugTowerAmmo(): Array<{ id: string; ammo: number; maxAmmo: number; ammoType: 'wood' | 'ore' | null }> {
    return this.towerManager.towers.map((t) => ({ id: t.def.id, ...t.ammoState }));
  }

  /** Force the wave to begin now (verification helper). */
  debugStartWave(): void {
    if (this.phase === Phase.Build) {
      this.startWave();
    } else if (this.phase !== Phase.Wave) {
      this.enterBuild();
      this.startWave();
    }
  }

  /** Grant gold (verification helper). */
  debugAddGold(n: number): number {
    this.economy.add(n);
    return this.economy.gold;
  }

  /** Place a buildable on the first valid tile (for verification without screen clicks). */
  debugBuild(id: string): { placed: boolean; gold: number; towers: number; traps: number; rate: number } {
    const def = BUILDABLE_MAP[id];
    let placed = false;
    if (def && this.economy.canAfford(def.cost)) {
      const wantPath = def.placeOn === 'path';
      const candidates: Array<{ col: number; row: number }> = [];
      this.map.grid.forEach((t) => {
        const typeOk = wantPath ? t.type === TileType.Path : t.type === TileType.Grass;
        if (typeOk && !t.occupied) candidates.push({ col: t.col, row: t.row });
      });
      if (candidates.length > 0) {
        const target = candidates[0];
        this.placeBuildable(def, target.col, target.row);
        placed = true;
      }
    }
    return {
      placed,
      gold: this.economy.gold,
      towers: this.towerManager.towers.length,
      traps: this.towerManager.traps.length,
      rate: this.economy.rate,
    };
  }

  /** Simulate a click-collect of the first available pickup (for verification). */
  debugCollectFirstCrystal(): { type: 'gold' | 'wood' | 'ore'; value: number } | null {
    const roots = this.spawner.pickables();
    if (roots.length === 0) return null;
    const picked = this.spawner.collectByRoot(roots[0]);
    if (picked) {
      if (picked.type === 'gold') this.economy.add(picked.value);
      else this.materials.add(picked.type, picked.value);
    }
    return picked;
  }

  /** Screen-space position of the first crystal, so a real click can be simulated in tests. */
  debugFirstCrystalScreen(): { x: number; y: number } | null {
    const roots = this.spawner.pickables();
    if (roots.length === 0) return null;
    const wp = new THREE.Vector3();
    roots[0].getWorldPosition(wp);
    return { x: this.projectX(wp), y: this.projectY(wp) };
  }

  /** Read the HUD's rendered gold/phase text — verifies the view layer, not just state. */
  debugHudText(): { gold: string; phase: string } {
    const gold = document.querySelector('#hud .gold-value')?.textContent ?? '';
    const phase = document.querySelector('#hud .phase')?.textContent ?? '';
    return { gold, phase };
  }
}
