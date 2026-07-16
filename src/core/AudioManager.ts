/**
 * AudioManager — a centralized Web Audio setup. Every sound effect is synthesized at runtime
 * (oscillators + filtered noise + envelopes), so the game is fully audible with zero asset files;
 * a gentle generative music bed loops underneath. Real royalty-free files dropped into
 * public/assets/audio/ can be wired in later, but nothing is required.
 *
 * Browsers block audio until a user gesture, so nothing sounds until resume() is called from the
 * title screen's Play button. play() is a no-op before that (and while muted), so it is safe to
 * call from anywhere.
 */

interface ToneOptions {
  type?: OscillatorType;
  dur?: number;
  gain?: number;
  attack?: number;
  slideTo?: number;
  pan?: number;
  delay?: number;
}

interface NoiseOptions {
  filter?: BiquadFilterType;
  freq?: number;
  gain?: number;
  dur?: number;
  pan?: number;
  delay?: number;
}

export class AudioManager {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private started = false;
  private muted = false;
  private musicTimer: ReturnType<typeof setInterval> | null = null;
  private musicStep = 0;
  private themeIndex = 0;

  // Backgrounding (tab switch, phone lock, closing the browser) must stop sound immediately —
  // otherwise the generative music keeps ticking and audibly plays under a hidden/closed tab.
  private readonly onVisibility = (): void => {
    if (!this.ctx) return;
    if (document.hidden) void this.ctx.suspend();
    else if (this.started && !this.muted) void this.ctx.resume();
  };
  private readonly onPageHide = (): void => this.dispose();

  constructor() {
    document.addEventListener('visibilitychange', this.onVisibility);
    window.addEventListener('pagehide', this.onPageHide);
  }

  /** Lazily build the audio graph. */
  private ensure(): AudioContext {
    if (this.ctx) return this.ctx;
    const Ctor: typeof AudioContext =
      window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctor();
    this.ctx = ctx;

    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.9;
    this.master.connect(ctx.destination);

    this.sfxBus = ctx.createGain();
    this.sfxBus.gain.value = 0.9;
    this.sfxBus.connect(this.master);

    this.musicBus = ctx.createGain();
    this.musicBus.gain.value = 0.32;
    this.musicBus.connect(this.master);

    // One second of white noise, reused by every noisy effect.
    const buf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    this.noiseBuffer = buf;

    return ctx;
  }

  /** Call from a user gesture (Play button) to unlock audio and start the music. */
  async resume(): Promise<void> {
    const ctx = this.ensure();
    try {
      await ctx.resume();
    } catch {
      /* ignore */
    }
    if (!this.started) {
      this.started = true;
      this.startMusic();
    }
  }

  get isMuted(): boolean {
    return this.muted;
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.9;
    return this.muted;
  }

  // --- SFX --------------------------------------------------------------------

  play(name: string, opts: { pan?: number } = {}): void {
    if (!this.started || this.muted) return;
    const pan = opts.pan ?? 0;
    switch (name) {
      case 'pickup':
        this.tone(660, { type: 'sine', dur: 0.12, gain: 0.22, slideTo: 990, pan });
        this.tone(1180, { type: 'sine', dur: 0.1, gain: 0.12, delay: 0.06, pan });
        break;
      case 'build':
      case 'place':
        this.tone(190, { type: 'sine', dur: 0.18, gain: 0.3, slideTo: 90 });
        this.noise({ dur: 0.12, filter: 'lowpass', freq: 900, gain: 0.22 });
        this.tone(520, { type: 'triangle', dur: 0.14, gain: 0.12, delay: 0.02 });
        break;
      case 'archer':
        this.noise({ dur: 0.13, filter: 'highpass', freq: 1400, gain: 0.16, pan });
        this.tone(560, { type: 'triangle', dur: 0.12, gain: 0.14, slideTo: 300, pan });
        break;
      case 'cannon':
        this.noise({ dur: 0.3, filter: 'lowpass', freq: 480, gain: 0.4, pan });
        this.tone(95, { type: 'sine', dur: 0.26, gain: 0.4, slideTo: 48, pan });
        break;
      case 'ice':
      case 'frost':
        this.tone(1250, { type: 'sine', dur: 0.18, gain: 0.15, slideTo: 1650, pan });
        this.noise({ dur: 0.16, filter: 'highpass', freq: 3200, gain: 0.1, pan });
        break;
      case 'spike':
        this.noise({ dur: 0.12, filter: 'highpass', freq: 2200, gain: 0.2, pan });
        this.tone(240, { type: 'square', dur: 0.1, gain: 0.12, slideTo: 140, pan });
        break;
      case 'death':
        this.tone(300, { type: 'sawtooth', dur: 0.22, gain: 0.2, slideTo: 70, pan });
        this.noise({ dur: 0.2, filter: 'lowpass', freq: 1100, gain: 0.12, pan });
        break;
      case 'coreHit':
        this.tone(130, { type: 'square', dur: 0.3, gain: 0.34, slideTo: 60 });
        this.noise({ dur: 0.22, filter: 'lowpass', freq: 380, gain: 0.2 });
        break;
      case 'waveStart':
        this.tone(220, { type: 'sawtooth', dur: 0.5, gain: 0.2, slideTo: 330 });
        this.tone(330, { type: 'sawtooth', dur: 0.5, gain: 0.14, delay: 0.02 });
        break;
      case 'prep':
        this.tone(880, { type: 'sine', dur: 0.3, gain: 0.18 });
        this.tone(1320, { type: 'sine', dur: 0.3, gain: 0.1, delay: 0.05 });
        break;
      case 'buildPhase':
        this.tone(587, { type: 'sine', dur: 0.28, gain: 0.16 });
        this.tone(880, { type: 'sine', dur: 0.28, gain: 0.1, delay: 0.05 });
        break;
      case 'win':
        [523, 659, 784, 1047].forEach((f, i) => this.tone(f, { type: 'triangle', dur: 0.3, gain: 0.2, delay: i * 0.13 }));
        break;
      case 'lose':
        [392, 349, 311, 262].forEach((f, i) => this.tone(f, { type: 'sawtooth', dur: 0.4, gain: 0.18, delay: i * 0.16 }));
        break;
      case 'click':
        this.tone(760, { type: 'square', dur: 0.04, gain: 0.09 });
        break;
      default:
        break;
    }
  }

  private tone(freq: number, o: ToneOptions): void {
    const ctx = this.ctx;
    const sfx = this.sfxBus;
    if (!ctx || !sfx) return;
    const t0 = ctx.currentTime + (o.delay ?? 0);
    const dur = o.dur ?? 0.15;
    const gain = o.gain ?? 0.25;
    const attack = o.attack ?? 0.005;

    const osc = ctx.createOscillator();
    osc.type = o.type ?? 'sine';
    osc.frequency.setValueAtTime(freq, t0);
    if (o.slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(1, o.slideTo), t0 + dur);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(gain, t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

    const pan = ctx.createStereoPanner();
    pan.pan.value = o.pan ?? 0;

    osc.connect(g).connect(pan).connect(sfx);
    osc.start(t0);
    osc.stop(t0 + dur + 0.03);
  }

  private noise(o: NoiseOptions): void {
    const ctx = this.ctx;
    const sfx = this.sfxBus;
    if (!ctx || !sfx || !this.noiseBuffer) return;
    const t0 = ctx.currentTime + (o.delay ?? 0);
    const dur = o.dur ?? 0.15;
    const gain = o.gain ?? 0.2;

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = o.filter ?? 'lowpass';
    filter.frequency.value = o.freq ?? 1000;

    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

    const pan = ctx.createStereoPanner();
    pan.pan.value = o.pan ?? 0;

    src.connect(filter).connect(g).connect(pan).connect(sfx);
    src.start(t0);
    src.stop(t0 + dur + 0.03);
  }

  // --- Generative music bed ---------------------------------------------------
  //
  // Chiptune-style themes in the spirit of classic 8-bit adventure-game soundtracks (bold pulse-wave
  // lead over a triangle-wave bass — the NES APU's signature voicing) — original compositions built
  // from plain triads/pentatonic runs, not transcriptions of any real game's music. A new theme
  // rotates in every round (see setRoundTheme) so an endless run doesn't loop the same 16 notes
  // forever.

  private readonly THEMES: Array<{ name: string; melody: number[]; bass: number[]; stepMs: number }> = [
    {
      // Overworld March — a bright, ascending pentatonic run.
      name: 'Overworld March',
      melody: [523.25, 0, 587.33, 659.25, 0, 783.99, 659.25, 587.33, 523.25, 0, 440.0, 523.25, 0, 659.25, 587.33, 0],
      bass: [130.81, 146.83, 164.81, 130.81], // C3 D3 E3 C3
      stepMs: 300,
    },
    {
      // Village Waltz — a gentler, lilting folk melody (I–V–vi–IV).
      name: 'Village Waltz',
      melody: [392.0, 0, 493.88, 587.33, 0, 493.88, 392.0, 0, 329.63, 0, 392.0, 523.25, 0, 493.88, 392.0, 0],
      bass: [130.81, 196.0, 220.0, 174.61], // C3 G3 A3 F3
      stepMs: 340,
    },
    {
      // Dungeon Pulse — minor-key, driving arpeggios with no rests.
      name: 'Dungeon Pulse',
      melody: [440.0, 523.25, 659.25, 440.0, 392.0, 493.88, 587.33, 392.0, 349.23, 440.0, 523.25, 349.23, 329.63, 392.0, 493.88, 329.63],
      bass: [220.0, 196.0, 174.61, 164.81], // A3 G3 F3 E3
      stepMs: 220,
    },
    {
      // Fanfare Sprint — a bright triadic bugle-call with an octave leap.
      name: 'Fanfare Sprint',
      melody: [523.25, 659.25, 783.99, 1046.5, 783.99, 659.25, 523.25, 392.0, 523.25, 659.25, 783.99, 1046.5, 493.88, 587.33, 783.99, 0],
      bass: [130.81, 130.81, 196.0, 196.0], // C3 C3 G3 G3
      stepMs: 240,
    },
  ];

  /** Pick the round's theme (cycling through THEMES) and restart the pattern cleanly. */
  setRoundTheme(round: number): void {
    this.themeIndex = (Math.max(1, Math.floor(round)) - 1) % this.THEMES.length;
    this.musicStep = 0;
    if (this.started) this.startMusic(); // re-arm the timer at the new theme's tempo
  }

  private startMusic(): void {
    if (this.musicTimer) clearInterval(this.musicTimer);
    this.musicTimer = setInterval(() => this.musicTick(), this.THEMES[this.themeIndex].stepMs);
  }

  private musicTick(): void {
    const ctx = this.ctx;
    const bus = this.musicBus;
    if (!ctx || !bus || this.muted) return;

    const { melody, bass } = this.THEMES[this.themeIndex];
    const step = this.musicStep % melody.length;
    const bar = Math.floor(this.musicStep / 4) % bass.length;

    const note = melody[step];
    if (note > 0) this.musicNote(ctx, bus, note, 0.5, 'square', 0.1); // pulse-wave lead
    if (step % 4 === 0) this.musicNote(ctx, bus, bass[bar], 1.4, 'triangle', 0.2); // triangle-wave bass

    this.musicStep++;
  }

  private musicNote(ctx: AudioContext, bus: GainNode, freq: number, dur: number, type: OscillatorType, gain: number): void {
    const t0 = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(gain, t0 + 0.04);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g).connect(bus);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  dispose(): void {
    document.removeEventListener('visibilitychange', this.onVisibility);
    window.removeEventListener('pagehide', this.onPageHide);
    if (this.musicTimer) clearInterval(this.musicTimer);
    this.musicTimer = null;
    this.ctx?.close();
    this.ctx = null;
    this.started = false;
  }
}
