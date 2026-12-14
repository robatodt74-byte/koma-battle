import type { GameEvent, PlayerId, WorldState } from '../contracts';

export interface AudioLikeContext {
  readonly state: string;
  readonly currentTime: number;
  readonly sampleRate: number;
  readonly destination: AudioNode;
  resume(): Promise<void>;
  suspend(): Promise<void>;
  close(): Promise<void>;
  createOscillator(): OscillatorNode;
  createGain(): GainNode;
  createBiquadFilter(): BiquadFilterNode;
  createBuffer(
    numberOfChannels: number,
    length: number,
    sampleRate: number,
  ): AudioBuffer;
  createBufferSource(): AudioBufferSourceNode;
}

export interface AudioControllerOptions {
  createContext?: () => AudioLikeContext | null;
  now?: () => number;
}

function defaultCreateContext(): AudioLikeContext | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    AudioContext?: new () => AudioLikeContext;
    webkitAudioContext?: new () => AudioLikeContext;
  };
  const Ctor = w.AudioContext ?? w.webkitAudioContext;
  if (!Ctor) return null;
  try {
    return new Ctor();
  } catch {
    return null;
  }
}

export class AudioController {
  private soundEnabled: boolean;
  private paused = false;
  private destroyed = false;
  private ctx: AudioLikeContext | null = null;
  private readonly createContext: () => AudioLikeContext | null;
  private readonly now: () => number;

  private humOscA: OscillatorNode | null = null;
  private humOscB: OscillatorNode | null = null;
  private humFilter: BiquadFilterNode | null = null;
  private humGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private lastHitAt = -1;
  private lastWallAt = -1;

  constructor(soundEnabled: boolean, options: AudioControllerOptions = {}) {
    this.soundEnabled = soundEnabled;
    this.createContext = options.createContext ?? defaultCreateContext;
    this.now = options.now ?? (() => Date.now());
  }

  get hasContext(): boolean {
    return this.ctx !== null;
  }

  get isSoundEnabled(): boolean {
    return this.soundEnabled;
  }

  private ensureContext(): AudioLikeContext | null {
    if (this.destroyed || !this.soundEnabled) return null;
    if (!this.ctx) {
      this.ctx = this.createContext();
      if (this.ctx) {
        this.setupSpinHum(this.ctx);
      }
    }
    return this.ctx;
  }

  private setupSpinHum(ctx: AudioLikeContext): void {
    try {
      const oscA = ctx.createOscillator();
      const oscB = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();

      oscA.type = 'triangle';
      oscB.type = 'sawtooth';
      oscA.frequency.value = 120;
      oscB.frequency.value = 122.4;

      filter.type = 'lowpass';
      filter.frequency.value = 340;
      filter.Q.value = 1.2;

      gain.gain.value = 0;

      oscA.connect(filter);
      oscB.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);

      oscA.start();
      oscB.start();

      this.humOscA = oscA;
      this.humOscB = oscB;
      this.humFilter = filter;
      this.humGain = gain;
    } catch {
      // Ignore WebAudio node initialization failures.
    }
  }

  private getNoiseBuffer(ctx: AudioLikeContext): AudioBuffer | null {
    if (this.noiseBuffer) return this.noiseBuffer;
    try {
      const length = Math.max(1, Math.floor(ctx.sampleRate * 0.45));
      const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buffer;
      return buffer;
    } catch {
      return null;
    }
  }

  private getActiveCtx(): AudioLikeContext | null {
    if (this.destroyed || !this.soundEnabled || this.paused || !this.ctx) {
      return null;
    }
    if (this.ctx.state !== 'running') {
      return null;
    }
    return this.ctx;
  }

  private silenceHumImmediate(): void {
    if (!this.ctx || !this.humGain) return;
    try {
      this.humGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.015);
    } catch {
      // Ignore audio param errors during teardown.
    }
  }

  unlock(): void {
    if (this.destroyed || !this.soundEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (!this.paused && ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
  }

  setSoundEnabled(enabled: boolean): void {
    this.soundEnabled = enabled;
    if (!enabled) {
      this.silenceHumImmediate();
      this.ctx?.suspend().catch(() => {});
    } else if (!this.paused && !this.destroyed && this.ctx) {
      this.ctx.resume().catch(() => {});
    }
  }

  pause(): void {
    this.paused = true;
    this.silenceHumImmediate();
    this.ctx?.suspend().catch(() => {});
  }

  resume(): void {
    this.paused = false;
    if (this.soundEnabled && !this.destroyed && this.ctx) {
      this.ctx.resume().catch(() => {});
    }
  }

  updateSpinHum(state: Readonly<WorldState>): void {
    if (
      !this.ctx ||
      !this.humGain ||
      !this.humOscA ||
      !this.humOscB ||
      !this.humFilter
    ) {
      return;
    }

    if (
      this.destroyed ||
      !this.soundEnabled ||
      this.paused ||
      this.ctx.state !== 'running' ||
      state.phase === 'launch'
    ) {
      this.silenceHumImmediate();
      return;
    }

    let maxRatio = 0;
    for (const top of state.tops) {
      if (top.out || top.maxSpin <= 0) continue;
      const ratio = Math.max(0, Math.min(1, top.spin / top.maxSpin));
      if (ratio > maxRatio) maxRatio = ratio;
    }

    const t = this.ctx.currentTime;
    if (maxRatio <= 0.01) {
      this.humGain.gain.setTargetAtTime(0, t, 0.04);
      return;
    }

    const baseFreq = 78 + maxRatio * 138;
    const cutoff = 230 + maxRatio * 680;
    const targetGain = 0.012 + maxRatio * 0.036;

    this.humOscA.frequency.setTargetAtTime(baseFreq, t, 0.05);
    this.humOscB.frequency.setTargetAtTime(baseFreq * 1.018, t, 0.05);
    this.humFilter.frequency.setTargetAtTime(cutoff, t, 0.05);
    this.humGain.gain.setTargetAtTime(targetGain, t, 0.05);
  }

  playCountdownTick(step: 3 | 2 | 1): void {
    const ctx = this.getActiveCtx();
    if (!ctx) return;

    const t = ctx.currentTime;
    const freq = step === 1 ? 587.33 : 440;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, t);

    gain.gain.setValueAtTime(0.001, t);
    gain.gain.exponentialRampToValueAtTime(0.11, t + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.11);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.12);
  }

  playLaunchChord(): void {
    const ctx = this.getActiveCtx();
    if (!ctx) return;

    const t = ctx.currentTime;
    const notes = [440, 554.37, 659.25];
    for (let i = 0; i < notes.length; i++) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const start = t + i * 0.028;

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(notes[i], start);
      osc.frequency.exponentialRampToValueAtTime(notes[i] * 1.03, start + 0.22);

      gain.gain.setValueAtTime(0.001, start);
      gain.gain.exponentialRampToValueAtTime(0.08, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.26);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.28);
    }
  }

  playHit(strength: number): void {
    const ctx = this.getActiveCtx();
    if (!ctx) return;

    const ts = this.now();
    if (this.lastHitAt >= 0 && ts - this.lastHitAt < 28) return;
    this.lastHitAt = ts;

    const s = Math.max(0, Math.min(1, strength));
    const t = ctx.currentTime;

    // Metallic FM chime
    const carrierFreq = 480 + s * 520;
    const carrier = ctx.createOscillator();
    const mod = ctx.createOscillator();
    const modGain = ctx.createGain();
    const env = ctx.createGain();

    carrier.type = 'sine';
    carrier.frequency.setValueAtTime(carrierFreq, t);
    carrier.frequency.exponentialRampToValueAtTime(
      carrierFreq * 0.72,
      t + 0.16,
    );

    mod.type = 'sine';
    mod.frequency.setValueAtTime(carrierFreq * Math.SQRT2, t);
    modGain.gain.setValueAtTime(160 + s * 460, t);
    modGain.gain.exponentialRampToValueAtTime(12, t + 0.12);

    const peak = 0.055 + s * 0.13;
    env.gain.setValueAtTime(0.001, t);
    env.gain.exponentialRampToValueAtTime(peak, t + 0.008);
    env.gain.exponentialRampToValueAtTime(0.001, t + 0.17);

    mod.connect(modGain);
    modGain.connect(carrier.frequency);
    carrier.connect(env);
    env.connect(ctx.destination);

    mod.start(t);
    carrier.start(t);
    mod.stop(t + 0.18);
    carrier.stop(t + 0.18);

    // Short filtered noise snap
    const noiseBuf = this.getNoiseBuffer(ctx);
    if (noiseBuf) {
      const noise = ctx.createBufferSource();
      const filter = ctx.createBiquadFilter();
      const nGain = ctx.createGain();

      noise.buffer = noiseBuf;
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1800 + s * 1600, t);
      filter.Q.value = 1.6;

      nGain.gain.setValueAtTime(0.001, t);
      nGain.gain.exponentialRampToValueAtTime(0.05 + s * 0.1, t + 0.005);
      nGain.gain.exponentialRampToValueAtTime(0.001, t + 0.055);

      noise.connect(filter);
      filter.connect(nGain);
      nGain.connect(ctx.destination);

      noise.start(t);
      noise.stop(t + 0.06);
    }
  }

  playWall(strength: number): void {
    const ctx = this.getActiveCtx();
    if (!ctx) return;

    const ts = this.now();
    if (this.lastWallAt >= 0 && ts - this.lastWallAt < 32) return;
    this.lastWallAt = ts;

    const s = Math.max(0, Math.min(1, strength));
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(150 + s * 55, t);
    osc.frequency.exponentialRampToValueAtTime(52, t + 0.09);

    gain.gain.setValueAtTime(0.001, t);
    gain.gain.exponentialRampToValueAtTime(0.05 + s * 0.11, t + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.1);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.11);
  }

  playRingOut(): void {
    const ctx = this.getActiveCtx();
    if (!ctx) return;

    const t = ctx.currentTime;

    // Low boom
    const boom = ctx.createOscillator();
    const boomGain = ctx.createGain();
    boom.type = 'sine';
    boom.frequency.setValueAtTime(120, t);
    boom.frequency.exponentialRampToValueAtTime(34, t + 0.34);

    boomGain.gain.setValueAtTime(0.001, t);
    boomGain.gain.exponentialRampToValueAtTime(0.2, t + 0.015);
    boomGain.gain.exponentialRampToValueAtTime(0.001, t + 0.36);

    boom.connect(boomGain);
    boomGain.connect(ctx.destination);
    boom.start(t);
    boom.stop(t + 0.38);

    // Descending whoosh
    const noiseBuf = this.getNoiseBuffer(ctx);
    if (noiseBuf) {
      const noise = ctx.createBufferSource();
      const filter = ctx.createBiquadFilter();
      const nGain = ctx.createGain();

      noise.buffer = noiseBuf;
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(1500, t);
      filter.frequency.exponentialRampToValueAtTime(180, t + 0.38);

      nGain.gain.setValueAtTime(0.001, t);
      nGain.gain.exponentialRampToValueAtTime(0.14, t + 0.03);
      nGain.gain.exponentialRampToValueAtTime(0.001, t + 0.4);

      noise.connect(filter);
      filter.connect(nGain);
      nGain.connect(ctx.destination);
      noise.start(t);
      noise.stop(t + 0.42);
    }
  }

  playVictory(winner: PlayerId | null): void {
    const ctx = this.getActiveCtx();
    if (!ctx) return;

    const t = ctx.currentTime;
    const notes =
      winner !== null ? [523.25, 659.25, 783.99, 1046.5] : [392.0, 329.63];

    for (let i = 0; i < notes.length; i++) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const start = t + i * 0.075;
      const dur = i === notes.length - 1 ? 0.34 : 0.16;

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(notes[i], start);

      gain.gain.setValueAtTime(0.001, start);
      gain.gain.exponentialRampToValueAtTime(0.095, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, start + dur);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + dur + 0.02);
    }
  }

  handleEvents(events: readonly GameEvent[]): void {
    for (const ev of events) {
      switch (ev.type) {
        case 'hit':
          this.playHit(ev.strength);
          break;
        case 'wall':
          this.playWall(ev.strength);
          break;
        case 'ringOut':
          this.playRingOut();
          break;
        case 'finish':
          this.playVictory(ev.result.winner);
          break;
      }
    }
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.silenceHumImmediate();

    try {
      this.humOscA?.stop();
    } catch {
      // Ignore already stopped oscillators.
    }
    try {
      this.humOscB?.stop();
    } catch {
      // Ignore already stopped oscillators.
    }

    this.humOscA = null;
    this.humOscB = null;
    this.humFilter = null;
    this.humGain = null;
    this.noiseBuffer = null;

    const ctx = this.ctx;
    this.ctx = null;
    ctx?.close().catch(() => {});
  }
}
