import { DuelBgmEngine, type BgmMood } from './bgmEngine';
import type { BattleIntensity, PieceType, Side } from './types';

function makeDriveCurve(amount: number): Float32Array<ArrayBuffer> {
  const samples = 1024;
  const curve = new Float32Array(new ArrayBuffer(samples * 4));
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / samples - 1;
    curve[i] = ((3 + amount) * x * 20 * (Math.PI / 180)) / (Math.PI + amount * Math.abs(x));
  }
  return curve;
}

function makeSoftClipCurve(): Float32Array<ArrayBuffer> {
  const samples = 1024;
  const curve = new Float32Array(new ArrayBuffer(samples * 4));
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / samples - 1;
    curve[i] = Math.tanh(x * 1.35);
  }
  return curve;
}

function createArenaReverbIR(ctx: AudioContext, duration = 1.65): AudioBuffer {
  const rate = ctx.sampleRate;
  const length = Math.floor(rate * duration);
  const ir = ctx.createBuffer(2, length, rate);
  for (let ch = 0; ch < 2; ch++) {
    const data = ir.getChannelData(ch);
    let lp = 0;
    for (let i = 0; i < length; i++) {
      const t = i / length;
      const white = Math.random() * 2 - 1;
      // Progressive high-frequency absorption for warm stadium hall acoustics
      const damp = 0.25 + 0.68 * (1 - t);
      lp = lp * (1 - damp) + white * damp;
      const env = Math.pow(1 - t, 2.35);
      data[i] = lp * env;
    }
    // Crisp stereo early reflections
    const taps = ch === 0 ? [0.017, 0.031, 0.049, 0.071] : [0.021, 0.037, 0.056, 0.082];
    taps.forEach((sec, idx) => {
      const pos = Math.floor(sec * rate);
      if (pos < length) data[pos] += 0.34 / (idx + 1);
    });
  }
  return ir;
}

function createNoiseBuffer(ctx: AudioContext, duration = 2.0): AudioBuffer {
  const length = Math.floor(ctx.sampleRate * duration);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) {
    data[i] = Math.random() * 2 - 1;
  }
  return buffer;
}

/**
 * Cinema-grade Web Audio engine for Yu-Gi-Oh Duel Monsters × 3D Xiangqi.
 * Combines:
 *  - Mastered stereo arena reverb + bus compression + soft-clip limiting
 *  - Dynamic 16-bar interactive rock-orchestral BGM with sidechain impact ducking
 *  - Piece-specific multi-layered combat impacts, hologram shatters, dragon roars,
 *    cannon detonations, blade slashes, cut-in swooshes, and war-gong stabs.
 */
export const AUDIO_SETTINGS_STORAGE_KEY = 'flame_xiangqi_audio_settings_v1';

export interface AudioSettings {
  muted: boolean;
  bgmEnabled: boolean;
  voiceEnabled: boolean;
  masterVolume: number;
  bgmVolume: number;
  sfxVolume: number;
}

export const DEFAULT_AUDIO_SETTINGS: AudioSettings = {
  muted: false,
  bgmEnabled: true,
  voiceEnabled: false,
  masterVolume: 0.85,
  bgmVolume: 0.75,
  sfxVolume: 0.85,
};

export function clampVolume(value: number, fallback = 0.85): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.round(Math.max(0, Math.min(1, value)) * 100) / 100;
}

export function loadSavedAudioSettings(): AudioSettings {
  if (typeof window === 'undefined') return { ...DEFAULT_AUDIO_SETTINGS };
  try {
    const raw = window.localStorage.getItem(AUDIO_SETTINGS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_AUDIO_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<AudioSettings>;
    return {
      muted: typeof parsed.muted === 'boolean' ? parsed.muted : DEFAULT_AUDIO_SETTINGS.muted,
      bgmEnabled:
        typeof parsed.bgmEnabled === 'boolean'
          ? parsed.bgmEnabled
          : DEFAULT_AUDIO_SETTINGS.bgmEnabled,
      voiceEnabled:
        typeof parsed.voiceEnabled === 'boolean'
          ? parsed.voiceEnabled
          : DEFAULT_AUDIO_SETTINGS.voiceEnabled,
      masterVolume: clampVolume(
        parsed.masterVolume ?? DEFAULT_AUDIO_SETTINGS.masterVolume,
        DEFAULT_AUDIO_SETTINGS.masterVolume,
      ),
      bgmVolume: clampVolume(
        parsed.bgmVolume ?? DEFAULT_AUDIO_SETTINGS.bgmVolume,
        DEFAULT_AUDIO_SETTINGS.bgmVolume,
      ),
      sfxVolume: clampVolume(
        parsed.sfxVolume ?? DEFAULT_AUDIO_SETTINGS.sfxVolume,
        DEFAULT_AUDIO_SETTINGS.sfxVolume,
      ),
    };
  } catch {
    return { ...DEFAULT_AUDIO_SETTINGS };
  }
}

export function saveAudioSettings(settings: AudioSettings): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(AUDIO_SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota or private-mode restrictions
  }
}

class XiangqiSoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private bgmBus: GainNode | null = null;
  private bgmDuckGain: GainNode | null = null;
  private sfxReverbSend: GainNode | null = null;
  private bgmReverbSend: GainNode | null = null;

  private noiseBuffer: AudioBuffer | null = null;
  private driveCurve: Float32Array<ArrayBuffer> | null = null;
  private crunchCurve: Float32Array<ArrayBuffer> | null = null;

  private bgm = new DuelBgmEngine();
  private muted = DEFAULT_AUDIO_SETTINGS.muted;
  private bgmEnabled = DEFAULT_AUDIO_SETTINGS.bgmEnabled;
  private voiceEnabled = DEFAULT_AUDIO_SETTINGS.voiceEnabled;
  private masterVolume = DEFAULT_AUDIO_SETTINGS.masterVolume;
  private bgmVolume = DEFAULT_AUDIO_SETTINGS.bgmVolume;
  private sfxVolume = DEFAULT_AUDIO_SETTINGS.sfxVolume;
  private pendingMood: BgmMood = 'title';

  constructor() {
    const saved = loadSavedAudioSettings();
    this.muted = saved.muted;
    this.bgmEnabled = saved.bgmEnabled;
    this.voiceEnabled = saved.voiceEnabled;
    this.masterVolume = saved.masterVolume;
    this.bgmVolume = saved.bgmVolume;
    this.sfxVolume = saved.sfxVolume;
  }

  private persistSettings() {
    saveAudioSettings(this.getSettings());
  }

  public getSettings(): AudioSettings {
    return {
      muted: this.muted,
      bgmEnabled: this.bgmEnabled,
      voiceEnabled: this.voiceEnabled,
      masterVolume: this.masterVolume,
      bgmVolume: this.bgmVolume,
      sfxVolume: this.sfxVolume,
    };
  }

  private getEffectiveMasterGain(): number {
    return this.muted ? 0 : this.masterVolume * 0.92;
  }

  private getEffectiveBgmGain(): number {
    return this.bgmEnabled ? this.bgmVolume * 0.72 : 0;
  }

  private getEffectiveBgmReverbGain(): number {
    return this.bgmEnabled ? this.bgmVolume * 0.32 : 0;
  }

  private getEffectiveSfxGain(): number {
    return this.sfxVolume;
  }

  private getEffectiveSfxReverbGain(): number {
    return this.sfxVolume * 0.36;
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;

    if (!this.ctx) {
      const ctx = new AudioCtx();
      this.ctx = ctx;

      this.noiseBuffer = createNoiseBuffer(ctx, 2.0);
      this.driveCurve = makeDriveCurve(26);
      this.crunchCurve = makeDriveCurve(72);

      // Master dynamics chain (glue + punch + zero digital clipping)
      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -13;
      compressor.knee.value = 14;
      compressor.ratio.value = 4.2;
      compressor.attack.value = 0.003;
      compressor.release.value = 0.16;

      const softClip = ctx.createWaveShaper();
      softClip.curve = makeSoftClipCurve();

      const masterGain = ctx.createGain();
      masterGain.gain.value = this.getEffectiveMasterGain();
      this.masterGain = masterGain;

      // Stereo arena hall reverb
      const convolver = ctx.createConvolver();
      convolver.buffer = createArenaReverbIR(ctx, 1.65);

      const sfxReverbSend = ctx.createGain();
      sfxReverbSend.gain.value = this.getEffectiveSfxReverbGain();
      sfxReverbSend.connect(convolver);
      this.sfxReverbSend = sfxReverbSend;

      const bgmReverbSend = ctx.createGain();
      bgmReverbSend.gain.value = this.getEffectiveBgmReverbGain();
      bgmReverbSend.connect(convolver);
      this.bgmReverbSend = bgmReverbSend;

      const sfxBus = ctx.createGain();
      sfxBus.gain.value = this.getEffectiveSfxGain();
      this.sfxBus = sfxBus;

      const bgmBus = ctx.createGain();
      bgmBus.gain.value = this.getEffectiveBgmGain();
      this.bgmBus = bgmBus;

      const bgmDuckGain = ctx.createGain();
      bgmDuckGain.gain.value = 1.0;
      this.bgmDuckGain = bgmDuckGain;

      // Routing: SFX & BGM -> compressor -> softClip -> master -> destination
      sfxBus.connect(compressor);
      bgmBus.connect(bgmDuckGain);
      bgmDuckGain.connect(compressor);
      convolver.connect(compressor);
      compressor.connect(softClip);
      softClip.connect(masterGain);
      masterGain.connect(ctx.destination);

      this.bgm.attach({
        ctx,
        bgmOut: bgmBus,
        reverbSend: bgmReverbSend,
        noiseBuffer: this.noiseBuffer,
        driveCurve: this.driveCurve,
      });
      this.bgm.setMood(this.pendingMood);
      this.bgm.setEnabled(this.bgmEnabled && !this.muted && this.bgmVolume > 0 && this.masterVolume > 0);
    }

    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    if (this.bgmEnabled && !this.muted && this.bgmVolume > 0 && this.masterVolume > 0) {
      this.bgm.start();
    }
    return this.ctx;
  }

  /**
   * Call on first user gesture (click / keydown / start battle) to unlock audio & ignite BGM.
   */
  public unlockAndStartBgm(mood?: BgmMood) {
    if (mood) this.pendingMood = mood;
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.bgm.setMood(this.pendingMood);
    if (this.bgmEnabled && !this.muted && this.bgmVolume > 0 && this.masterVolume > 0) {
      this.bgm.start();
    }
  }

  public setBgmMood(mood: BgmMood) {
    this.pendingMood = mood;
    this.bgm.setMood(mood);
    if (this.ctx && this.bgmEnabled && !this.muted && this.bgmVolume > 0 && this.masterVolume > 0) {
      this.bgm.start();
    }
  }

  private syncBgmPlaybackState() {
    const shouldPlay =
      this.bgmEnabled && !this.muted && this.bgmVolume > 0 && this.masterVolume > 0;
    this.bgm.setEnabled(shouldPlay);
    if (shouldPlay && this.ctx) {
      this.bgm.start();
    }
  }

  public setBgmEnabled(enabled: boolean) {
    this.bgmEnabled = enabled;
    if (this.ctx) {
      const now = this.ctx.currentTime;
      if (this.bgmBus) {
        this.bgmBus.gain.cancelScheduledValues(now);
        this.bgmBus.gain.setTargetAtTime(this.getEffectiveBgmGain(), now, 0.06);
      }
      if (this.bgmReverbSend) {
        this.bgmReverbSend.gain.cancelScheduledValues(now);
        this.bgmReverbSend.gain.setTargetAtTime(this.getEffectiveBgmReverbGain(), now, 0.06);
      }
    }
    this.syncBgmPlaybackState();
    this.persistSettings();
  }

  public isBgmEnabled(): boolean {
    return this.bgmEnabled;
  }

  public setMasterVolume(volume: number) {
    this.masterVolume = clampVolume(volume, DEFAULT_AUDIO_SETTINGS.masterVolume);
    if (this.masterGain && this.ctx) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(this.getEffectiveMasterGain(), now, 0.03);
    }
    this.syncBgmPlaybackState();
    this.persistSettings();
  }

  public getMasterVolume(): number {
    return this.masterVolume;
  }

  public setBgmVolume(volume: number) {
    this.bgmVolume = clampVolume(volume, DEFAULT_AUDIO_SETTINGS.bgmVolume);
    if (this.ctx) {
      const now = this.ctx.currentTime;
      if (this.bgmBus) {
        this.bgmBus.gain.cancelScheduledValues(now);
        this.bgmBus.gain.setTargetAtTime(this.getEffectiveBgmGain(), now, 0.04);
      }
      if (this.bgmReverbSend) {
        this.bgmReverbSend.gain.cancelScheduledValues(now);
        this.bgmReverbSend.gain.setTargetAtTime(this.getEffectiveBgmReverbGain(), now, 0.04);
      }
    }
    this.syncBgmPlaybackState();
    this.persistSettings();
  }

  public getBgmVolume(): number {
    return this.bgmVolume;
  }

  public setSfxVolume(volume: number) {
    this.sfxVolume = clampVolume(volume, DEFAULT_AUDIO_SETTINGS.sfxVolume);
    if (this.ctx) {
      const now = this.ctx.currentTime;
      if (this.sfxBus) {
        this.sfxBus.gain.cancelScheduledValues(now);
        this.sfxBus.gain.setTargetAtTime(this.getEffectiveSfxGain(), now, 0.03);
      }
      if (this.sfxReverbSend) {
        this.sfxReverbSend.gain.cancelScheduledValues(now);
        this.sfxReverbSend.gain.setTargetAtTime(this.getEffectiveSfxReverbGain(), now, 0.03);
      }
    }
    this.persistSettings();
  }

  public getSfxVolume(): number {
    return this.sfxVolume;
  }

  public setMuted(m: boolean) {
    this.muted = m;
    if (this.masterGain && this.ctx) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(this.getEffectiveMasterGain(), now, 0.03);
    }
    this.syncBgmPlaybackState();
    if (m && typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore speech cancellation errors
      }
    }
    this.persistSettings();
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setVoiceEnabled(v: boolean) {
    this.voiceEnabled = v;
    if (!v && typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore
      }
    }
    this.persistSettings();
  }

  public isVoiceEnabled(): boolean {
    return this.voiceEnabled;
  }

  public resetSettings(): AudioSettings {
    this.setMuted(DEFAULT_AUDIO_SETTINGS.muted);
    this.setBgmEnabled(DEFAULT_AUDIO_SETTINGS.bgmEnabled);
    this.setVoiceEnabled(DEFAULT_AUDIO_SETTINGS.voiceEnabled);
    this.setMasterVolume(DEFAULT_AUDIO_SETTINGS.masterVolume);
    this.setBgmVolume(DEFAULT_AUDIO_SETTINGS.bgmVolume);
    this.setSfxVolume(DEFAULT_AUDIO_SETTINGS.sfxVolume);
    return this.getSettings();
  }

  private duckBgm(depth = 0.45, holdSec = 0.24, releaseSec = 0.32) {
    if (!this.bgmDuckGain || !this.ctx) return;
    const now = this.ctx.currentTime;
    const g = this.bgmDuckGain.gain;
    g.cancelScheduledValues(now);
    g.setValueAtTime(g.value, now);
    g.linearRampToValueAtTime(depth, now + 0.015);
    g.setValueAtTime(depth, now + holdSec);
    g.linearRampToValueAtTime(1.0, now + holdSec + releaseSec);
  }

  // =========================================================================
  // UI & DUEL FLOW STINGERS
  // =========================================================================

  /** Duel Disk holographic lock-on selection chime */
  public playSelect() {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxBus || !this.sfxReverbSend) return;
    const now = ctx.currentTime;
    const scale = 0.97 + Math.random() * 0.06;

    // Crisp holographic dual-tone lock chime
    [
      { f0: 660 * scale, f1: 1320 * scale, delay: 0, dur: 0.08, vol: 0.18 },
      { f0: 1320 * scale, f1: 1760 * scale, delay: 0.032, dur: 0.11, vol: 0.14 },
    ].forEach((p) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(p.f0, now + p.delay);
      osc.frequency.exponentialRampToValueAtTime(p.f1, now + p.delay + p.dur * 0.65);
      gain.gain.setValueAtTime(0.0001, now + p.delay);
      gain.gain.linearRampToValueAtTime(p.vol, now + p.delay + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + p.delay + p.dur);
      osc.connect(gain);
      gain.connect(this.sfxBus!);
      gain.connect(this.sfxReverbSend!);
      osc.start(now + p.delay);
      osc.stop(now + p.delay + p.dur + 0.02);
    });

    // Mechanical Duel Disk click transient
    this.playNoiseTransient(ctx, now, 3200, 0.022, 0.12);
  }

  /** "DUEL START!" dramatic summoning activation fanfare */
  public playDuelStart() {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxBus || !this.sfxReverbSend) return;
    const now = ctx.currentTime;

    // 1. Solid Vision hologram power-up sweep
    const sweep = ctx.createOscillator();
    const sg = ctx.createGain();
    sweep.type = 'sawtooth';
    sweep.frequency.setValueAtTime(140, now);
    sweep.frequency.exponentialRampToValueAtTime(1174.66, now + 0.28);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(2800, now);
    sg.gain.setValueAtTime(0.0001, now);
    sg.gain.linearRampToValueAtTime(0.18, now + 0.08);
    sg.gain.exponentialRampToValueAtTime(0.0001, now + 0.34);
    sweep.connect(lp);
    lp.connect(sg);
    sg.connect(this.sfxBus);
    sg.connect(this.sfxReverbSend);
    sweep.start(now);
    sweep.stop(now + 0.36);

    // 2. Massive war-drum drop + heroic D-minor brass stab
    this.playSubPunch(ctx, now + 0.14, 150, 34, 0.36, 0.72);
    this.playBrassStab(ctx, now + 0.14, [146.83, 220, 293.66, 349.23, 440], 0.72, 0.24);
    this.playNoiseTransient(ctx, now + 0.14, 1800, 0.18, 0.26);
  }

  /** Dramatic anime PK Cut-In flash slash swoosh */
  public playCutIn(intensity: BattleIntensity) {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxBus || !this.sfxReverbSend || !this.noiseBuffer) return;
    const now = ctx.currentTime;

    // High-speed energy slash whoosh
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 2.6;
    bp.frequency.setValueAtTime(380, now);
    bp.frequency.exponentialRampToValueAtTime(3800, now + 0.11);
    bp.frequency.exponentialRampToValueAtTime(920, now + 0.28);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(intensity === 'checkmate' ? 0.52 : 0.36, now + 0.045);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.3);

    src.connect(bp);
    bp.connect(g);
    g.connect(this.sfxBus);
    g.connect(this.sfxReverbSend);
    src.start(now, 0, 0.32);

    // Sharp katana/energy blade unsheathe ring
    const ringFreqs = intensity === 'checkmate' ? [2349, 3136, 4698] : [2093, 2960];
    ringFreqs.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const rg = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, now + 0.03);
      osc.frequency.exponentialRampToValueAtTime(f * 1.12, now + 0.22);
      rg.gain.setValueAtTime(0.0001, now + 0.03);
      rg.gain.linearRampToValueAtTime(0.14 / (idx + 1), now + 0.05);
      rg.gain.exponentialRampToValueAtTime(0.0001, now + 0.26);
      osc.connect(rg);
      rg.connect(this.sfxBus!);
      rg.connect(this.sfxReverbSend!);
      osc.start(now + 0.03);
      osc.stop(now + 0.28);
    });
  }

  /** Cannon plasma charge & launch blast (fired at start of cannonBlast animation) */
  public playCannonLaunch() {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxBus || !this.sfxReverbSend) return;
    const now = ctx.currentTime;

    // Plasma turbine spool-up whine
    const whine = ctx.createOscillator();
    const wg = ctx.createGain();
    whine.type = 'sawtooth';
    whine.frequency.setValueAtTime(190, now);
    whine.frequency.exponentialRampToValueAtTime(1650, now + 0.18);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(900, now);
    bp.Q.value = 3.0;
    wg.gain.setValueAtTime(0.0001, now);
    wg.gain.linearRampToValueAtTime(0.22, now + 0.14);
    wg.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);
    whine.connect(bp);
    bp.connect(wg);
    wg.connect(this.sfxBus);
    whine.start(now);
    whine.stop(now + 0.24);

    // Muzzle cannon fire thump
    this.playSubPunch(ctx, now + 0.08, 190, 48, 0.22, 0.54);
    this.playNoiseTransient(ctx, now + 0.08, 720, 0.19, 0.34);
  }

  /** Victory fanfare / Defeat requiem on game over */
  public playGameOver(playerWon: boolean) {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxBus || !this.sfxReverbSend) return;
    const now = ctx.currentTime;
    this.duckBgm(0.18, 1.8, 0.8);

    if (playerWon) {
      // Triumphant D-major anime victory brass fanfare!
      const notes = [
        { t: 0.0, chord: [293.66, 440, 587.33], dur: 0.24 },
        { t: 0.18, chord: [369.99, 440, 739.99], dur: 0.24 },
        { t: 0.36, chord: [440, 587.33, 880], dur: 0.28 },
        { t: 0.56, chord: [293.66, 440, 587.33, 739.99, 880, 1174.66], dur: 1.55 },
      ];
      notes.forEach((n) => {
        this.playBrassStab(ctx, now + n.t, n.chord, n.dur, 0.22);
        this.playSubPunch(ctx, now + n.t, 130, 42, 0.26, 0.45);
      });
      this.playWarGong(ctx, now + 0.56, true);
    } else {
      // Dark tragic brass descent
      this.playBrassStab(ctx, now, [293.66, 349.23, 440], 0.48, 0.22);
      this.playBrassStab(ctx, now + 0.42, [277.18, 329.63, 415.3], 0.55, 0.22);
      this.playBrassStab(ctx, now + 0.86, [220, 261.63, 329.63, 146.83], 1.4, 0.24);
      this.playWarGong(ctx, now + 0.86, false);
    }
  }

  // =========================================================================
  // CORE PIECE MOVEMENT & COMBAT IMPACT SFX (打击声全面重造!)
  // =========================================================================

  public playMove(
    intensity: BattleIntensity,
    attackerType: PieceType = 'soldier',
    capturedType?: PieceType | null,
  ) {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxBus || !this.sfxReverbSend) return;
    const now = ctx.currentTime;
    const pitchScale = 0.95 + Math.random() * 0.1;

    // 1. Base solid pedestal slam (heavier, fuller, zero thin beep!)
    const isCombat =
      intensity === 'capture' ||
      intensity === 'cannonBlast' ||
      intensity === 'check' ||
      intensity === 'checkmate';

    this.playSubPunch(
      ctx,
      now,
      (isCombat ? 175 : 138) * pitchScale,
      isCombat ? 28 : 40,
      isCombat ? 0.34 : 0.2,
      isCombat ? 0.85 : 0.48,
    );

    // Tactile stone/obsidian board snap + warm rosewood knock
    const knock = ctx.createOscillator();
    const knockGain = ctx.createGain();
    knock.type = 'triangle';
    knock.frequency.setValueAtTime(520 * pitchScale, now);
    knock.frequency.exponentialRampToValueAtTime(135, now + 0.045);
    knockGain.gain.setValueAtTime(isCombat ? 0.34 : 0.24, now);
    knockGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.055);
    knock.connect(knockGain);
    knockGain.connect(this.sfxBus);
    knock.start(now);
    knock.stop(now + 0.06);

    this.playNoiseTransient(ctx, now, isCombat ? 2100 : 1450, 0.04, isCombat ? 0.38 : 0.15);

    // 2. Awakening chord on Soldier crossing the Chu River!
    if (intensity === 'crossRiver') {
      this.playAwakeningSurge(ctx, now);
      this.bgm.pulseClimax(5);
    }

    // 3. Heavy piece-specific combat impact + Yu-Gi-Oh hologram monster shatter!
    if (isCombat) {
      this.duckBgm(
        intensity === 'checkmate' ? 0.24 : intensity === 'cannonBlast' ? 0.35 : 0.48,
        intensity === 'checkmate' ? 0.65 : 0.24,
        0.38,
      );
      if (intensity !== 'capture' || capturedType === 'chariot' || capturedType === 'cannon' || capturedType === 'horse') {
        this.bgm.pulseClimax(8.5);
      }

      this.playMonsterAttackImpact(ctx, now, attackerType, intensity === 'cannonBlast');

      // Hologram Monster Shatter cascade when a piece is destroyed!
      if (capturedType) {
        this.playHologramShatter(ctx, now + 0.055, capturedType === 'chariot' || capturedType === 'general');
      }

      // Dramatic brass impact stab on major captures
      if (capturedType === 'chariot' || capturedType === 'cannon' || capturedType === 'horse') {
        this.playBrassStab(ctx, now + 0.02, [146.83, 220, 293.66, 440], 0.38, 0.22);
      }
    }

    // 4. Spine-tingling Check / Checkmate War-Gong + Danger Brass Horn + Lightning!
    if (intensity === 'check' || intensity === 'checkmate') {
      this.playWarGong(ctx, now + 0.035, intensity === 'checkmate');
      this.playCheckAlertBrass(ctx, now + 0.02, intensity === 'checkmate');
    }
  }

  private playSubPunch(
    ctx: AudioContext,
    startTime: number,
    startHz: number,
    endHz: number,
    duration: number,
    volume: number,
  ) {
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(startHz, startTime);
    osc.frequency.exponentialRampToValueAtTime(Math.max(22, endHz), startTime + duration * 0.62);

    const shaper = ctx.createWaveShaper();
    shaper.curve = this.crunchCurve!;

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(240, startTime);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(volume, startTime + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    osc.connect(shaper);
    shaper.connect(lp);
    lp.connect(gain);
    gain.connect(this.sfxBus!);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.02);
  }

  private playNoiseTransient(
    ctx: AudioContext,
    startTime: number,
    freq: number,
    duration: number,
    volume: number,
  ) {
    if (!this.noiseBuffer) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(freq, startTime);
    bp.frequency.exponentialRampToValueAtTime(Math.max(220, freq * 0.35), startTime + duration);
    bp.Q.value = 0.9;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(volume, startTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    src.connect(bp);
    bp.connect(gain);
    gain.connect(this.sfxBus!);
    gain.connect(this.sfxReverbSend!);
    src.start(startTime, Math.random() * 0.6, duration + 0.02);
  }

  /** Piece-specific anime combat impact layer! */
  private playMonsterAttackImpact(
    ctx: AudioContext,
    startTime: number,
    attacker: PieceType,
    isCannon: boolean,
  ) {
    if (!this.noiseBuffer || !this.crunchCurve) return;

    // 1. Heavy roaring explosion / clash noise bed through overdrive
    const duration = isCannon ? 0.62 : attacker === 'chariot' || attacker === 'general' ? 0.48 : 0.34;
    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;

    const shaper = ctx.createWaveShaper();
    shaper.curve = this.crunchCurve;

    const filter = ctx.createBiquadFilter();
    if (isCannon) {
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(2800, startTime);
      filter.frequency.exponentialRampToValueAtTime(110, startTime + duration);
      filter.Q.value = 2.2;
    } else if (attacker === 'elephant') {
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(920, startTime);
      filter.frequency.exponentialRampToValueAtTime(75, startTime + duration);
    } else {
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(2400, startTime);
      filter.frequency.exponentialRampToValueAtTime(380, startTime + duration);
      filter.Q.value = 0.85;
    }

    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.0001, startTime);
    ng.gain.linearRampToValueAtTime(isCannon ? 0.62 : 0.44, startTime + 0.008);
    ng.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    noise.connect(shaper);
    shaper.connect(filter);
    filter.connect(ng);
    ng.connect(this.sfxBus!);
    ng.connect(this.sfxReverbSend!);
    noise.start(startTime, 0, duration + 0.03);

    // 2. Signature monster attack voice!
    if (isCannon || attacker === 'cannon') {
      // Plasma explosion secondary seismic crack + electric plasma arcs
      this.playSubPunch(ctx, startTime + 0.03, 240, 24, 0.55, 0.9);
      for (let i = 0; i < 4; i++) {
        const t = startTime + 0.04 + i * 0.055;
        this.playElectricCrack(ctx, t, 1400 + i * 420);
      }
    } else if (attacker === 'general') {
      // Colossal Dragon Roar growl + thunderclap!
      this.playDragonRoar(ctx, startTime);
      this.playElectricCrack(ctx, startTime + 0.02, 1800);
    } else if (attacker === 'chariot') {
      // Heavy steel juggernaut anvil crunch + double slam
      this.playSubPunch(ctx, startTime + 0.045, 190, 28, 0.42, 0.82);
      this.playMetallicClang(ctx, startTime, 540, 0.38);
      this.playMetallicClang(ctx, startTime + 0.04, 860, 0.32);
    } else if (attacker === 'advisor') {
      // Twin-Blade cross-slash ("SHING-SHING!")
      this.playBladeSlash(ctx, startTime, 2200);
      this.playBladeSlash(ctx, startTime + 0.065, 2900);
    } else if (attacker === 'horse') {
      // Lightning spear pierce + crackle
      this.playBladeSlash(ctx, startTime, 1850);
      this.playElectricCrack(ctx, startTime + 0.03, 2100);
    } else if (attacker === 'elephant') {
      // Double seismic titan earth-stomp
      this.playSubPunch(ctx, startTime + 0.06, 98, 24, 0.48, 0.92);
    } else {
      // Fierce vanguard halberd cleave
      this.playBladeSlash(ctx, startTime, 1550);
      this.playMetallicClang(ctx, startTime + 0.015, 980, 0.24);
    }
  }

  private playDragonRoar(ctx: AudioContext, startTime: number) {
    const carrier = ctx.createOscillator();
    const mod = ctx.createOscillator();
    const modGain = ctx.createGain();
    const filter = ctx.createBiquadFilter();
    const shaper = ctx.createWaveShaper();
    const gain = ctx.createGain();

    carrier.type = 'sawtooth';
    carrier.frequency.setValueAtTime(165, startTime);
    carrier.frequency.exponentialRampToValueAtTime(58, startTime + 0.52);

    mod.type = 'square';
    mod.frequency.setValueAtTime(42, startTime);
    modGain.gain.setValueAtTime(78, startTime);
    modGain.gain.exponentialRampToValueAtTime(18, startTime + 0.5);

    shaper.curve = this.crunchCurve!;
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(680, startTime);
    filter.frequency.exponentialRampToValueAtTime(210, startTime + 0.52);
    filter.Q.value = 2.4;

    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(0.42, startTime + 0.035);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.54);

    mod.connect(modGain);
    modGain.connect(carrier.frequency);
    carrier.connect(shaper);
    shaper.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxBus!);
    gain.connect(this.sfxReverbSend!);

    carrier.start(startTime);
    mod.start(startTime);
    carrier.stop(startTime + 0.56);
    mod.stop(startTime + 0.56);
  }

  private playBladeSlash(ctx: AudioContext, startTime: number, baseHz: number) {
    const osc = ctx.createOscillator();
    const mod = ctx.createOscillator();
    const mg = ctx.createGain();
    const gain = ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(baseHz, startTime);
    osc.frequency.exponentialRampToValueAtTime(baseHz * 0.28, startTime + 0.16);

    mod.type = 'sine';
    mod.frequency.setValueAtTime(baseHz * 1.414, startTime);
    mg.gain.setValueAtTime(baseHz * 0.65, startTime);
    mg.gain.exponentialRampToValueAtTime(20, startTime + 0.15);

    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(900, startTime);

    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(0.24, startTime + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.18);

    mod.connect(mg);
    mg.connect(osc.frequency);
    osc.connect(hp);
    hp.connect(gain);
    gain.connect(this.sfxBus!);
    gain.connect(this.sfxReverbSend!);

    osc.start(startTime);
    mod.start(startTime);
    osc.stop(startTime + 0.2);
    mod.stop(startTime + 0.2);
  }

  private playMetallicClang(ctx: AudioContext, startTime: number, rootHz: number, dur: number) {
    // Inharmonic metal clang ratios
    const ratios = [1, 1.47, 2.09, 2.86];
    ratios.forEach((r, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = idx % 2 === 0 ? 'square' : 'triangle';
      osc.frequency.setValueAtTime(rootHz * r, startTime);
      osc.frequency.exponentialRampToValueAtTime(rootHz * r * 0.94, startTime + dur);
      g.gain.setValueAtTime(0.11 / (idx + 1), startTime);
      g.gain.exponentialRampToValueAtTime(0.0001, startTime + dur);
      osc.connect(g);
      g.connect(this.sfxBus!);
      g.connect(this.sfxReverbSend!);
      osc.start(startTime);
      osc.stop(startTime + dur + 0.02);
    });
  }

  private playElectricCrack(ctx: AudioContext, startTime: number, freq: number) {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, startTime);
    osc.frequency.exponentialRampToValueAtTime(freq * 0.22, startTime + 0.07);
    g.gain.setValueAtTime(0.16, startTime);
    g.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.08);
    osc.connect(g);
    g.connect(this.sfxBus!);
    g.connect(this.sfxReverbSend!);
    osc.start(startTime);
    osc.stop(startTime + 0.09);
  }

  /** Yu-Gi-Oh Solid Vision Monster Shatter + Digital Power-Down Cascade */
  private playHologramShatter(ctx: AudioContext, startTime: number, heavy: boolean) {
    const shards = heavy ? 8 : 5;
    for (let i = 0; i < shards; i++) {
      const t = startTime + i * 0.032 + Math.random() * 0.015;
      const f = 1750 + ((i * 571) % 3400);
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, t);
      osc.frequency.exponentialRampToValueAtTime(f * 0.65, t + 0.14);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.09, t + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
      osc.connect(g);
      g.connect(this.sfxBus!);
      g.connect(this.sfxReverbSend!);
      osc.start(t);
      osc.stop(t + 0.18);
    }

    // Hologram field collapse downward pitch sweep
    const down = ctx.createOscillator();
    const dg = ctx.createGain();
    down.type = 'triangle';
    down.frequency.setValueAtTime(980, startTime);
    down.frequency.exponentialRampToValueAtTime(110, startTime + 0.34);
    dg.gain.setValueAtTime(0.14, startTime);
    dg.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.36);
    down.connect(dg);
    dg.connect(this.sfxBus!);
    dg.connect(this.sfxReverbSend!);
    down.start(startTime);
    down.stop(startTime + 0.38);
  }

  /** Soldier crossing Chu River — monster evolution / awakening chime */
  private playAwakeningSurge(ctx: AudioContext, startTime: number) {
    [293.66, 440, 587.33, 739.99, 880].forEach((freq, idx) => {
      const t = startTime + idx * 0.045;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.15, t + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.42);
      osc.connect(g);
      g.connect(this.sfxBus!);
      g.connect(this.sfxReverbSend!);
      osc.start(t);
      osc.stop(t + 0.45);
    });
  }

  /** Inharmonic bronze war gong with shimmer */
  private playWarGong(ctx: AudioContext, startTime: number, isCheckmate: boolean) {
    const base = isCheckmate ? 110 : 146.83;
    const ratios = isCheckmate ? [1, 1.41, 1.73, 2.24, 2.89, 3.62] : [1, 1.47, 2.02, 2.71];
    const decay = isCheckmate ? 2.1 : 1.05;
    ratios.forEach((r, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = idx === 0 ? 'sine' : idx % 2 === 0 ? 'triangle' : 'sawtooth';
      osc.frequency.setValueAtTime(base * r, startTime);
      osc.frequency.exponentialRampToValueAtTime(base * r * 0.985, startTime + decay);

      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(2200, startTime);
      lp.frequency.exponentialRampToValueAtTime(520, startTime + decay);

      gain.gain.setValueAtTime(0.0001, startTime);
      gain.gain.linearRampToValueAtTime((isCheckmate ? 0.22 : 0.16) / (idx * 0.7 + 1), startTime + 0.014);
      gain.gain.exponentialRampToValueAtTime(0.0001, startTime + decay);

      osc.connect(lp);
      lp.connect(gain);
      gain.connect(this.sfxBus!);
      gain.connect(this.sfxReverbSend!);
      osc.start(startTime);
      osc.stop(startTime + decay + 0.04);
    });
  }

  private playCheckAlertBrass(ctx: AudioContext, startTime: number, isCheckmate: boolean) {
    if (isCheckmate) {
      this.playSubPunch(ctx, startTime, 130, 22, 0.75, 0.95);
      this.playBrassStab(ctx, startTime, [73.42, 146.83, 220, 293.66, 369.99, 587.33], 1.35, 0.28);
      this.playElectricCrack(ctx, startTime + 0.04, 2400);
      this.playElectricCrack(ctx, startTime + 0.14, 1900);
    } else {
      // Menacing tritone anime danger brass stab ("BWAAAM!")
      this.playBrassStab(ctx, startTime, [73.42, 146.83, 207.65, 293.66], 0.65, 0.25);
    }
  }

  private playBrassStab(
    ctx: AudioContext,
    startTime: number,
    freqs: number[],
    duration: number,
    volume: number,
  ) {
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(480, startTime);
    filter.frequency.exponentialRampToValueAtTime(3200, startTime + 0.055);
    filter.frequency.exponentialRampToValueAtTime(1100, startTime + duration);
    filter.Q.value = 1.4;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(volume, startTime + 0.028);
    gain.gain.setValueAtTime(volume * 0.85, Math.max(startTime + 0.04, startTime + duration * 0.7));
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(f, startTime);
      osc.detune.value = (idx % 2 === 0 ? -6 : 6);
      osc.connect(filter);
      osc.start(startTime);
      osc.stop(startTime + duration + 0.03);
    });

    filter.connect(gain);
    gain.connect(this.sfxBus!);
    gain.connect(this.sfxReverbSend!);
  }

  public speakBattleLine(text: string, side: Side) {
    if (this.muted || !this.voiceEnabled || this.masterVolume <= 0) return;
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = 'zh-CN';
      utter.rate = 1.15;
      utter.pitch = side === 'red' ? 1.04 : 0.86;
      utter.volume = Math.min(1, Math.max(0.05, this.masterVolume * 0.95));
      window.speechSynthesis.speak(utter);
    } catch {
      // Ignore unavailable TTS environments
    }
  }
}

export const soundEngine = new XiangqiSoundEngine();
