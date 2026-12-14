import type { BattleIntensity, Side } from './types';

class XiangqiSoundEngine {
  private ctx: AudioContext | null = null;
  private muted = false;
  private voiceEnabled = false;

  private ensureContext(): AudioContext | null {
    if (this.muted) return null;
    if (typeof window === 'undefined') return null;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  setMuted(m: boolean) {
    this.muted = m;
    if (m && typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore speech cancellation errors
      }
    }
  }

  isMuted(): boolean {
    return this.muted;
  }

  setVoiceEnabled(v: boolean) {
    this.voiceEnabled = v;
    if (!v && typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore
      }
    }
  }

  isVoiceEnabled(): boolean {
    return this.voiceEnabled;
  }

  playSelect() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    const base = 520 * (0.94 + Math.random() * 0.12);
    osc.frequency.setValueAtTime(base, now);
    osc.frequency.exponentialRampToValueAtTime(base * 1.45, now + 0.08);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.11, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.12);
  }

  playMove(intensity: BattleIntensity) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // 1. Crisp rosewood piece clack + low war-drum thud
    const drumOsc = ctx.createOscillator();
    const drumGain = ctx.createGain();
    drumOsc.type = 'sine';
    const pitchScale = 0.94 + Math.random() * 0.12;
    drumOsc.frequency.setValueAtTime(145 * pitchScale, now);
    drumOsc.frequency.exponentialRampToValueAtTime(42, now + 0.19);
    drumGain.gain.setValueAtTime(0.001, now);
    drumGain.gain.linearRampToValueAtTime(intensity === 'move' ? 0.28 : 0.42, now + 0.008);
    drumGain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    drumOsc.connect(drumGain);
    drumGain.connect(ctx.destination);
    drumOsc.start(now);
    drumOsc.stop(now + 0.25);

    // Wood click transient
    const clickOsc = ctx.createOscillator();
    const clickGain = ctx.createGain();
    clickOsc.type = 'square';
    clickOsc.frequency.setValueAtTime(920 * pitchScale, now);
    clickOsc.frequency.exponentialRampToValueAtTime(240, now + 0.035);
    clickGain.gain.setValueAtTime(0.09, now);
    clickGain.gain.exponentialRampToValueAtTime(0.001, now + 0.04);
    clickOsc.connect(clickGain);
    clickGain.connect(ctx.destination);
    clickOsc.start(now);
    clickOsc.stop(now + 0.045);

    // 2. Heavy metallic clash / cannon explosion on capture
    if (intensity === 'capture' || intensity === 'cannonBlast' || intensity === 'check' || intensity === 'checkmate') {
      this.playImpactBurst(ctx, now, intensity === 'cannonBlast');
    }

    // 3. Dramatic bronze war gong on Check or Checkmate
    if (intensity === 'check' || intensity === 'checkmate') {
      this.playWarGong(ctx, now + 0.04, intensity === 'checkmate');
    }
  }

  private playImpactBurst(ctx: AudioContext, startTime: number, isCannon: boolean) {
    // Filtered noise burst for blade slash / cannon fire
    const duration = isCannon ? 0.42 : 0.26;
    const sampleCount = Math.floor(ctx.sampleRate * duration);
    const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < sampleCount; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (sampleCount * 0.28));
    }

    const noise = ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = isCannon ? 'lowpass' : 'bandpass';
    filter.frequency.setValueAtTime(isCannon ? 460 : 1850, startTime);
    filter.frequency.exponentialRampToValueAtTime(isCannon ? 95 : 520, startTime + duration);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(isCannon ? 0.45 : 0.26, startTime);
    gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    noise.start(startTime);

    // Metallic blade ring
    const ring = ctx.createOscillator();
    const ringGain = ctx.createGain();
    ring.type = 'sawtooth';
    ring.frequency.setValueAtTime(isCannon ? 190 : 1120, startTime);
    ring.frequency.exponentialRampToValueAtTime(isCannon ? 55 : 410, startTime + 0.22);
    ringGain.gain.setValueAtTime(0.11, startTime);
    ringGain.gain.exponentialRampToValueAtTime(0.001, startTime + 0.24);
    ring.connect(ringGain);
    ringGain.connect(ctx.destination);
    ring.start(startTime);
    ring.stop(startTime + 0.25);
  }

  private playWarGong(ctx: AudioContext, startTime: number, isCheckmate: boolean) {
    const partials = isCheckmate ? [130, 196, 261.6, 392, 523] : [164.8, 246.9, 329.6, 440];
    const decay = isCheckmate ? 1.45 : 0.72;
    partials.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = idx % 2 === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, startTime);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.985, startTime + decay);
      gain.gain.setValueAtTime(0.001, startTime);
      gain.gain.linearRampToValueAtTime(0.14 / (idx + 1), startTime + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, startTime + decay);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(startTime);
      osc.stop(startTime + decay + 0.02);
    });
  }

  speakBattleLine(text: string, side: Side) {
    if (this.muted || !this.voiceEnabled) return;
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = 'zh-CN';
      utter.rate = 1.15;
      utter.pitch = side === 'red' ? 1.04 : 0.86;
      utter.volume = 0.85;
      window.speechSynthesis.speak(utter);
    } catch {
      // Ignore unavailable TTS environments
    }
  }
}

export const soundEngine = new XiangqiSoundEngine();
