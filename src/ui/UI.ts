import './styles.css';
import { Phase } from '../config/GameConfig';
import { IS_TOUCH } from '../core/Device';

export interface HudState {
  phase: Phase;
  round: number; // global, ever-increasing round counter
  gold: number;
  wood: number;
  ore: number;
  showWood: boolean; // reveal the wood chip once it's ever been produced/held
  showOre: boolean; // reveal the ore chip once it's ever been produced/held
  prepTimeLeft: number;
  prepDuration: number;
  coreHp: number;
  coreMax: number;
  waveRemaining: number;
  waveTotal: number;
}

export interface DifficultyChoice {
  id: string;
  name: string;
  blurb: string;
}

export interface UpgradeInfo {
  icon: string;
  name: string;
  level: number;
  maxLevel: number;
  stats: string;
  upgradeDesc: string | null;
  upgradeCost: number | null;
  sellValue: number;
  canAfford: boolean;
}

const PHASE_LABEL: Record<Phase, string> = {
  [Phase.Boot]: 'Loading',
  [Phase.Prep]: 'Preparation',
  [Phase.Build]: 'Build Phase',
  [Phase.Wave]: 'Wave',
  [Phase.Won]: 'Victory',
  [Phase.Lost]: 'Defeat',
};

/**
 * UI — the HTML/CSS HUD overlay, styled like a physical board-game interface (parchment panels,
 * carved-wood frames, gold accents). It's a thin view layer: `render(state, dt)` pushes the
 * current game state in every frame (and smoothly tweens the gold counter), while discrete moments
 * (phase banners, the context action button, toasts, floating gains) are triggered by explicit
 * method calls from the Game.
 *
 * The root is pointer-events:none so camera dragging works over empty screen space; only the
 * panels and buttons opt back into pointer events.
 */
export class UI {
  private readonly root: HTMLDivElement;
  private readonly goldEl: HTMLElement;
  private readonly woodEl: HTMLElement;
  private readonly oreEl: HTMLElement;
  private readonly woodChip: HTMLElement;
  private readonly oreChip: HTMLElement;
  private readonly roundEl: HTMLElement;
  private readonly phaseEl: HTMLElement;
  private readonly timerWrap: HTMLElement;
  private readonly timerFill: HTMLElement;
  private readonly timerText: HTMLElement;
  private readonly coreEl: HTMLElement;
  private readonly coreFill: HTMLElement;
  private readonly bannerEl: HTMLElement;
  private readonly bannerTitle: HTMLElement;
  private readonly bannerSub: HTMLElement;
  private readonly hintEl: HTMLElement;
  private readonly toastWrap: HTMLElement;
  private readonly actionBtn: HTMLButtonElement;
  private readonly floaters: HTMLElement;
  private readonly buildTray: HTMLElement;
  private readonly cancelBuildBtn: HTMLButtonElement;
  private readonly titleScreen: HTMLElement;
  private readonly difficultyRow: HTMLElement;
  private readonly soundBtn: HTMLButtonElement;
  private readonly cardTip: HTMLElement;
  private readonly upgradePanel: HTMLElement;
  private readonly upIcon: HTMLElement;
  private readonly upName: HTMLElement;
  private readonly upLevel: HTMLElement;
  private readonly upStats: HTMLElement;
  private readonly upDesc: HTMLElement;
  private readonly upUpgradeBtn: HTMLButtonElement;
  private readonly upSellBtn: HTMLButtonElement;

  private goldShown = 0;
  private actionHandler: (() => void) | null = null;
  private readonly cardEls = new Map<string, HTMLButtonElement>();
  private onBuildSelect: ((id: string) => void) | null = null;
  private onCancelBuild: (() => void) | null = null;
  private onSelectDifficulty: ((id: string) => void) | null = null;
  private onToggleSound: (() => void) | null = null;
  private onUpgrade: (() => void) | null = null;
  private onSell: (() => void) | null = null;
  private onCloseUpgrade: (() => void) | null = null;

  constructor(parent: HTMLElement = document.body) {
    this.root = document.createElement('div');
    this.root.id = 'hud';
    this.root.innerHTML = `
      <div class="orientation-hint">Rotate your device for the best view ↻</div>
      <div class="hud-top">
        <div class="panel gold-panel">
          <span class="res-chip">
            <span class="coin">◈</span>
            <span class="gold-value">0</span>
          </span>
          <span class="res-chip wood-chip" hidden>
            <span class="res-icon">🪵</span>
            <span class="wood-value">0</span>
          </span>
          <span class="res-chip ore-chip" hidden>
            <span class="res-icon">🪨</span>
            <span class="ore-value">0</span>
          </span>
          <span class="panel-label">resources</span>
        </div>
        <div class="panel status-panel">
          <div class="round">Round 1</div>
          <div class="phase">Preparation</div>
          <div class="timer" hidden>
            <div class="timer-track"><div class="timer-fill"></div></div>
            <div class="timer-text">30</div>
          </div>
        </div>
        <div class="panel core-panel">
          <span class="heart">❤</span>
          <div class="core-bar"><div class="core-fill"></div></div>
          <span class="core-text">20/20</span>
        </div>
      </div>

      <div class="banner" hidden>
        <div class="banner-title"></div>
        <div class="banner-sub"></div>
      </div>

      <div class="hint"></div>
      <button class="cancel-build" type="button" hidden>✕ Cancel Build</button>
      <div class="toast-wrap"></div>

      <div class="build-tray" hidden></div>

      <div class="upgrade-panel" hidden>
        <button class="up-close" type="button" aria-label="Close">×</button>
        <div class="up-head"><span class="up-icon"></span><span class="up-name"></span></div>
        <div class="up-level"></div>
        <div class="up-stats"></div>
        <div class="up-desc"></div>
        <div class="up-actions">
          <button class="up-upgrade" type="button"></button>
          <button class="up-sell" type="button"></button>
        </div>
      </div>

      <div class="actions">
        <button class="action" type="button" hidden></button>
      </div>

      <div class="floaters"></div>

      <button class="sound-toggle" type="button" title="Sound on/off">🔊</button>
      <div class="card-tip" hidden></div>

      <div class="title-screen">
        <div class="title-card">
          <div class="game-title">Tabletop Siege</div>
          <div class="game-sub">Gather gold, raise your defenses, and hold the keep. Every round forges a fresh, procedurally-built battlefield — no two playthroughs alike.</div>
          <div class="difficulty-label">Choose your trial</div>
          <div class="difficulty-row"></div>
          <div class="controls-hint">${
            IS_TOUCH
              ? 'One-finger drag pan &middot; Two-finger twist rotate &middot; Pinch zoom'
              : 'Left-drag pan &middot; Right-drag rotate &middot; Wheel zoom'
          }</div>
        </div>
      </div>
    `;
    parent.appendChild(this.root);

    const q = <T extends HTMLElement>(sel: string): T => this.root.querySelector(sel) as T;
    this.goldEl = q('.gold-value');
    this.woodEl = q('.wood-value');
    this.oreEl = q('.ore-value');
    this.woodChip = q('.wood-chip');
    this.oreChip = q('.ore-chip');
    this.roundEl = q('.round');
    this.phaseEl = q('.phase');
    this.timerWrap = q('.timer');
    this.timerFill = q('.timer-fill');
    this.timerText = q('.timer-text');
    this.coreEl = q('.core-text');
    this.coreFill = q('.core-fill');
    this.bannerEl = q('.banner');
    this.bannerTitle = q('.banner-title');
    this.bannerSub = q('.banner-sub');
    this.hintEl = q('.hint');
    this.toastWrap = q('.toast-wrap');
    this.actionBtn = q<HTMLButtonElement>('.action');
    this.floaters = q('.floaters');
    this.buildTray = q('.build-tray');
    this.cancelBuildBtn = q<HTMLButtonElement>('.cancel-build');
    this.titleScreen = q('.title-screen');
    this.difficultyRow = q('.difficulty-row');
    this.soundBtn = q<HTMLButtonElement>('.sound-toggle');
    this.cardTip = q('.card-tip');
    this.upgradePanel = q('.upgrade-panel');
    this.upIcon = q('.up-icon');
    this.upName = q('.up-name');
    this.upLevel = q('.up-level');
    this.upStats = q('.up-stats');
    this.upDesc = q('.up-desc');
    this.upUpgradeBtn = q<HTMLButtonElement>('.up-upgrade');
    this.upSellBtn = q<HTMLButtonElement>('.up-sell');

    this.actionBtn.addEventListener('click', () => this.actionHandler?.());
    this.cancelBuildBtn.addEventListener('click', () => this.onCancelBuild?.());
    this.soundBtn.addEventListener('click', () => this.onToggleSound?.());
    this.upUpgradeBtn.addEventListener('click', () => this.onUpgrade?.());
    this.upSellBtn.addEventListener('click', () => this.onSell?.());
    q<HTMLButtonElement>('.up-close').addEventListener('click', () => this.onCloseUpgrade?.());
  }

  render(state: HudState, dt: number): void {
    // Smoothly ease the displayed gold toward the real value.
    this.goldShown += (state.gold - this.goldShown) * Math.min(1, dt * 12);
    if (Math.abs(state.gold - this.goldShown) < 0.5) this.goldShown = state.gold;
    this.goldEl.textContent = String(Math.round(this.goldShown));

    this.woodChip.hidden = !state.showWood;
    this.oreChip.hidden = !state.showOre;
    if (state.showWood) this.woodEl.textContent = String(Math.floor(state.wood));
    if (state.showOre) this.oreEl.textContent = String(Math.floor(state.ore));

    this.roundEl.textContent = `Round ${state.round}`;
    this.phaseEl.textContent = PHASE_LABEL[state.phase];

    const showTimer = state.phase === Phase.Prep;
    const showWave = state.phase === Phase.Wave;
    this.timerWrap.hidden = !(showTimer || showWave);
    this.timerWrap.classList.toggle('wave', showWave);
    if (showTimer) {
      const pct = Math.max(0, Math.min(1, state.prepTimeLeft / state.prepDuration));
      this.timerFill.style.width = `${pct * 100}%`;
      this.timerText.textContent = String(Math.ceil(Math.max(0, state.prepTimeLeft)));
    } else if (showWave) {
      const pct = state.waveTotal > 0 ? Math.max(0, Math.min(1, state.waveRemaining / state.waveTotal)) : 0;
      this.timerFill.style.width = `${pct * 100}%`;
      this.timerText.textContent = String(state.waveRemaining);
    }

    const hpPct = Math.max(0, Math.min(1, state.coreHp / state.coreMax));
    this.coreFill.style.width = `${hpPct * 100}%`;
    this.coreEl.textContent = `${Math.ceil(Math.max(0, state.coreHp))}/${state.coreMax}`;
  }

  /** Show the context action button with a label and handler. */
  setAction(label: string, handler: () => void): void {
    this.actionHandler = handler;
    this.actionBtn.textContent = label;
    this.actionBtn.hidden = false;
  }

  hideAction(): void {
    this.actionHandler = null;
    this.actionBtn.hidden = true;
  }

  /** Populate and show the build tray; clicking a card selects it, hovering shows its stats. */
  showBuildTray(
    cards: Array<{ id: string; name: string; cost: number; icon: string; tooltip?: string }>,
    onSelect: (id: string) => void,
    onCancel: () => void,
  ): void {
    this.onBuildSelect = onSelect;
    this.onCancelBuild = onCancel;
    this.cardEls.clear();
    this.buildTray.innerHTML = '';
    for (const c of cards) {
      const el = document.createElement('button');
      el.type = 'button';
      el.className = 'card';
      el.dataset.id = c.id;
      el.dataset.cost = String(c.cost);
      el.innerHTML = `
        <span class="card-icon">${c.icon}</span>
        <span class="card-name">${c.name}</span>
        <span class="card-cost"><span class="coin">◈</span> ${c.cost}</span>
      `;
      el.addEventListener('click', () => this.onBuildSelect?.(c.id));
      if (c.tooltip) {
        el.addEventListener('pointerenter', () => this.showCardTip(el, c.tooltip!));
        el.addEventListener('pointerleave', () => this.hideCardTip());
      }
      this.buildTray.appendChild(el);
      this.cardEls.set(c.id, el);
    }
    this.buildTray.hidden = false;
  }

  private showCardTip(card: HTMLElement, html: string): void {
    this.cardTip.innerHTML = html;
    this.cardTip.hidden = false;
    const rect = card.getBoundingClientRect();
    this.cardTip.style.left = `${rect.left + rect.width / 2}px`;
    this.cardTip.style.bottom = `${window.innerHeight - rect.top + 10}px`;
  }

  private hideCardTip(): void {
    this.cardTip.hidden = true;
  }

  /**
   * The title / start screen. Renders one button per difficulty; clicking one is both the
   * difficulty choice and the user gesture that unlocks audio, so `onSelect` starts the game.
   */
  showTitle(difficulties: DifficultyChoice[], onSelect: (id: string) => void): void {
    this.onSelectDifficulty = onSelect;
    this.difficultyRow.innerHTML = '';
    for (const d of difficulties) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'diff-btn';
      btn.dataset.id = d.id;
      btn.innerHTML = `<span class="diff-name">${d.name}</span><span class="diff-blurb">${d.blurb}</span>`;
      btn.addEventListener('click', () => this.onSelectDifficulty?.(d.id));
      this.difficultyRow.appendChild(btn);
    }
    this.titleScreen.classList.remove('gone');
  }

  hideTitle(): void {
    this.titleScreen.classList.add('gone');
  }

  setSoundToggle(onToggle: () => void, muted: boolean): void {
    this.onToggleSound = onToggle;
    this.updateSoundIcon(muted);
  }

  updateSoundIcon(muted: boolean): void {
    this.soundBtn.textContent = muted ? '🔇' : '🔊';
  }

  /** Show the tower/trap upgrade + sell panel. */
  showUpgradePanel(
    info: UpgradeInfo,
    handlers: { onUpgrade: () => void; onSell: () => void; onClose: () => void },
  ): void {
    this.onUpgrade = handlers.onUpgrade;
    this.onSell = handlers.onSell;
    this.onCloseUpgrade = handlers.onClose;
    this.renderUpgrade(info);
    this.upgradePanel.hidden = false;
  }

  /** Refresh the panel (e.g. after an upgrade or as gold changes affordability). */
  updateUpgradePanel(info: UpgradeInfo): void {
    if (this.upgradePanel.hidden) return;
    this.renderUpgrade(info);
  }

  hideUpgradePanel(): void {
    this.upgradePanel.hidden = true;
    this.onUpgrade = null;
    this.onSell = null;
    this.onCloseUpgrade = null;
  }

  private renderUpgrade(info: UpgradeInfo): void {
    this.upIcon.textContent = info.icon;
    this.upName.textContent = info.name;
    this.upLevel.textContent = `Level ${info.level} / ${info.maxLevel}`;
    this.upStats.textContent = info.stats;
    if (info.upgradeCost == null) {
      this.upDesc.textContent = 'Fully upgraded';
      this.upUpgradeBtn.textContent = 'Max Level';
      this.upUpgradeBtn.disabled = true;
    } else {
      this.upDesc.textContent = info.upgradeDesc ? `Next: ${info.upgradeDesc}` : '';
      this.upUpgradeBtn.innerHTML = `Upgrade <span class="coin">◈</span>${info.upgradeCost}`;
      this.upUpgradeBtn.disabled = !info.canAfford;
    }
    this.upSellBtn.innerHTML = `Sell <span class="coin">◈</span>${info.sellValue}`;
  }

  /** Refresh affordability (greyed) and selection (highlighted) of the tray cards. */
  updateBuildTray(gold: number, selectedId: string | null): void {
    for (const [id, el] of this.cardEls) {
      el.classList.toggle('unaffordable', gold < Number(el.dataset.cost ?? '0'));
      el.classList.toggle('selected', id === selectedId);
    }
    // A fixed, always-in-place cancel button — the tray itself can scroll on small screens, so
    // re-tapping the (possibly scrolled-out-of-view) selected card isn't a reliable way to cancel.
    this.cancelBuildBtn.hidden = !selectedId;
  }

  hideBuildTray(): void {
    this.buildTray.hidden = true;
    this.buildTray.innerHTML = '';
    this.cardEls.clear();
    this.onBuildSelect = null;
    this.cancelBuildBtn.hidden = true;
    this.onCancelBuild = null;
  }

  /** A persistent one-line hint under the top bar (empty string hides it). */
  hint(text: string): void {
    this.hintEl.textContent = text;
    this.hintEl.classList.toggle('show', text.length > 0);
  }

  /** Big animated centre banner announcing a phase change. */
  banner(title: string, sub = ''): void {
    this.bannerTitle.textContent = title;
    this.bannerSub.textContent = sub;
    this.bannerEl.hidden = false;
    // Restart the CSS animation.
    this.bannerEl.classList.remove('play');
    void this.bannerEl.offsetWidth; // reflow
    this.bannerEl.classList.add('play');
  }

  /** A transient message toast. */
  toast(msg: string): void {
    const el = document.createElement('div');
    el.className = 'toast';
    el.textContent = msg;
    this.toastWrap.appendChild(el);
    el.addEventListener('animationend', () => el.remove());
  }

  /** A floating "+N" (optionally with a resource icon) that rises and fades at a screen position. */
  floatingGain(screenX: number, screenY: number, amount: number, icon = ''): void {
    const el = document.createElement('div');
    el.className = 'floater';
    el.textContent = icon ? `+${amount} ${icon}` : `+${amount}`;
    el.style.left = `${screenX}px`;
    el.style.top = `${screenY}px`;
    this.floaters.appendChild(el);
    el.addEventListener('animationend', () => el.remove());
  }

  destroy(): void {
    this.root.remove();
  }
}
