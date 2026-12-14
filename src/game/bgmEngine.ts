export type BgmMood = 'title' | 'battle' | 'climax';

interface NoteStep {
  midi: number;
  dur: number; // in 16th-note steps
  vel?: number;
}

function midiToHz(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

// 16-bar (256 sixteenth-notes) D-minor heroic anime duel chord progression
// Inspired by Yu-Gi-Oh "Passionate Duelist" × Guofeng War-Drum Rock Orchestra
// Bars 0-3:   Dm   | Bb   | C    | A7
// Bars 4-7:   Dm   | F    | Gm   | A7
// Bars 8-11:  Bb   | C    | Dm   | F     (Soaring B-Section Climax!)
// Bars 12-15: Gm   | Dm   | Em7b5| A7
const BAR_CHORDS: { root: number; bass: number; tones: number[]; ostinato: number[] }[] = [
  // A1
  { root: 50, bass: 38, tones: [50, 53, 57, 62], ostinato: [62, 69, 65, 69] }, // Dm
  { root: 46, bass: 34, tones: [46, 50, 53, 58], ostinato: [58, 65, 62, 65] }, // Bb
  { root: 48, bass: 36, tones: [48, 52, 55, 60], ostinato: [60, 67, 64, 67] }, // C
  { root: 45, bass: 33, tones: [45, 49, 52, 57], ostinato: [57, 64, 61, 64] }, // A7
  // A2
  { root: 50, bass: 38, tones: [50, 53, 57, 62], ostinato: [62, 69, 65, 69] }, // Dm
  { root: 53, bass: 41, tones: [53, 57, 60, 65], ostinato: [65, 72, 69, 72] }, // F
  { root: 43, bass: 31, tones: [43, 46, 50, 55], ostinato: [55, 62, 58, 62] }, // Gm
  { root: 45, bass: 33, tones: [45, 49, 52, 57], ostinato: [57, 64, 61, 67] }, // A7
  // B1 (Destiny Draw Chorus!)
  { root: 46, bass: 34, tones: [46, 50, 53, 58], ostinato: [58, 65, 62, 70] }, // Bb
  { root: 48, bass: 36, tones: [48, 52, 55, 60], ostinato: [60, 67, 64, 72] }, // C
  { root: 50, bass: 38, tones: [50, 53, 57, 62], ostinato: [62, 69, 65, 74] }, // Dm
  { root: 53, bass: 41, tones: [53, 57, 60, 65], ostinato: [65, 72, 69, 77] }, // F
  // B2 (Counterattack Cadence)
  { root: 43, bass: 31, tones: [43, 46, 50, 55], ostinato: [58, 62, 67, 62] }, // Gm
  { root: 50, bass: 38, tones: [50, 53, 57, 62], ostinato: [62, 65, 69, 65] }, // Dm
  { root: 52, bass: 40, tones: [52, 55, 58, 62], ostinato: [64, 67, 70, 67] }, // Em7b5
  { root: 45, bass: 33, tones: [45, 49, 52, 57], ostinato: [61, 64, 69, 73] }, // A7
];

// Heroic anime battle lead melody indexed by 16th-note step (0..255)
const LEAD_MELODY: Record<number, NoteStep> = {
  // Bar 0 (Dm) — Iconic heroic opening phrase
  0: { midi: 62, dur: 3, vel: 1.0 },
  3: { midi: 65, dur: 3, vel: 0.9 },
  6: { midi: 69, dur: 4, vel: 1.05 },
  10: { midi: 67, dur: 2, vel: 0.85 },
  12: { midi: 65, dur: 4, vel: 0.92 },
  // Bar 1 (Bb)
  16: { midi: 62, dur: 6, vel: 0.96 },
  22: { midi: 65, dur: 2, vel: 0.85 },
  24: { midi: 67, dur: 4, vel: 0.95 },
  28: { midi: 65, dur: 4, vel: 0.9 },
  // Bar 2 (C)
  32: { midi: 64, dur: 6, vel: 0.95 },
  38: { midi: 67, dur: 2, vel: 0.88 },
  40: { midi: 72, dur: 4, vel: 1.05 },
  44: { midi: 70, dur: 2, vel: 0.9 },
  46: { midi: 69, dur: 2, vel: 0.9 },
  // Bar 3 (A7) — Dramatic sharp-7 turn
  48: { midi: 69, dur: 6, vel: 1.0 },
  54: { midi: 67, dur: 2, vel: 0.86 },
  56: { midi: 64, dur: 4, vel: 0.92 },
  60: { midi: 61, dur: 4, vel: 0.98 },

  // Bar 4 (Dm) — Escalation
  64: { midi: 62, dur: 3, vel: 1.0 },
  67: { midi: 65, dur: 3, vel: 0.92 },
  70: { midi: 69, dur: 4, vel: 1.05 },
  74: { midi: 72, dur: 2, vel: 0.95 },
  76: { midi: 74, dur: 4, vel: 1.1 },
  // Bar 5 (F)
  80: { midi: 72, dur: 6, vel: 1.05 },
  86: { midi: 69, dur: 2, vel: 0.9 },
  88: { midi: 65, dur: 4, vel: 0.92 },
  92: { midi: 69, dur: 4, vel: 0.96 },
  // Bar 6 (Gm)
  96: { midi: 70, dur: 6, vel: 1.02 },
  102: { midi: 69, dur: 2, vel: 0.92 },
  104: { midi: 67, dur: 4, vel: 0.94 },
  108: { midi: 65, dur: 4, vel: 0.9 },
  // Bar 7 (A7) — Surge into Chorus
  112: { midi: 64, dur: 4, vel: 0.98 },
  116: { midi: 67, dur: 4, vel: 1.02 },
  120: { midi: 69, dur: 4, vel: 1.08 },
  124: { midi: 73, dur: 4, vel: 1.12 },

  // Bar 8 (Bb) — SOARING ANIME CHORUS!
  128: { midi: 74, dur: 6, vel: 1.15 },
  134: { midi: 72, dur: 2, vel: 0.96 },
  136: { midi: 70, dur: 4, vel: 1.05 },
  140: { midi: 69, dur: 4, vel: 1.0 },
  // Bar 9 (C)
  144: { midi: 72, dur: 6, vel: 1.12 },
  150: { midi: 74, dur: 2, vel: 1.02 },
  152: { midi: 76, dur: 4, vel: 1.14 },
  156: { midi: 72, dur: 4, vel: 1.0 },
  // Bar 10 (Dm)
  160: { midi: 77, dur: 6, vel: 1.18 },
  166: { midi: 76, dur: 2, vel: 1.02 },
  168: { midi: 74, dur: 4, vel: 1.1 },
  172: { midi: 72, dur: 2, vel: 0.96 },
  174: { midi: 74, dur: 2, vel: 1.04 },
  // Bar 11 (F)
  176: { midi: 77, dur: 8, vel: 1.15 },
  184: { midi: 81, dur: 4, vel: 1.18 },
  188: { midi: 79, dur: 4, vel: 1.08 },

  // Bar 12 (Gm) — Heroic descent & counterattack
  192: { midi: 79, dur: 6, vel: 1.12 },
  198: { midi: 77, dur: 2, vel: 1.0 },
  200: { midi: 74, dur: 4, vel: 1.06 },
  204: { midi: 70, dur: 4, vel: 0.98 },
  // Bar 13 (Dm)
  208: { midi: 74, dur: 6, vel: 1.1 },
  214: { midi: 72, dur: 2, vel: 0.96 },
  216: { midi: 69, dur: 4, vel: 1.02 },
  220: { midi: 65, dur: 4, vel: 0.94 },
  // Bar 14 (Em7b5)
  224: { midi: 67, dur: 6, vel: 1.04 },
  230: { midi: 69, dur: 2, vel: 0.98 },
  232: { midi: 70, dur: 4, vel: 1.08 },
  236: { midi: 74, dur: 4, vel: 1.12 },
  // Bar 15 (A7) — Climactic dominant cadence back to Dm
  240: { midi: 73, dur: 6, vel: 1.14 },
  246: { midi: 69, dur: 2, vel: 1.0 },
  248: { midi: 64, dur: 4, vel: 1.04 },
  252: { midi: 69, dur: 2, vel: 1.08 },
  254: { midi: 73, dur: 2, vel: 1.14 },
};

// Title screen mysterious dark-duel harp/bell motif (64-step 4-bar cycle)
const TITLE_ARPEGGIO = [
  50, 57, 62, 65, 69, 65, 62, 57, 50, 57, 62, 65, 74, 69, 65, 62,
  46, 53, 58, 62, 65, 62, 58, 53, 46, 53, 58, 62, 70, 65, 62, 58,
  48, 55, 60, 64, 67, 64, 60, 55, 48, 55, 60, 64, 72, 67, 64, 60,
  45, 52, 57, 61, 64, 61, 57, 52, 45, 52, 57, 61, 69, 64, 61, 57,
];

export interface BgmBusNodes {
  ctx: AudioContext;
  bgmOut: AudioNode;
  reverbSend: AudioNode;
  noiseBuffer: AudioBuffer;
  driveCurve: Float32Array<ArrayBuffer>;
}

/**
 * Sample-accurate 16-bar interactive Web Audio Anime Duel Soundtrack synthesizer.
 * Features driving spiccato strings, rock bass/power chords, taiko war drums,
 * brass power fanfares, and soaring lead guitar/erhu melody with dynamic climax escalation.
 */
export class DuelBgmEngine {
  private nodes: BgmBusNodes | null = null;
  private mood: BgmMood = 'title';
  private enabled = true;
  private running = false;
  private timerId: number | null = null;
  private nextStepTime = 0;
  private currentStep = 0;

  // Climax boost timer (e.g. for 7 seconds after a huge capture/check)
  private climaxUntil = 0;

  public attach(nodes: BgmBusNodes) {
    this.nodes = nodes;
  }

  public setEnabled(enabled: boolean) {
    this.enabled = enabled;
    if (!enabled) {
      this.stop();
    } else if (this.nodes && !this.running) {
      this.start();
    }
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  public setMood(mood: BgmMood) {
    if (this.mood === mood) return;
    this.mood = mood;
    // Reset phrase on entering battle for an instant heroic bar-1 drop!
    if (mood === 'battle' && this.running && this.nodes) {
      this.currentStep = 0;
      this.nextStepTime = Math.max(this.nextStepTime, this.nodes.ctx.currentTime + 0.04);
    }
  }

  public pulseClimax(durationSec = 7.5) {
    if (!this.nodes) return;
    this.climaxUntil = Math.max(this.climaxUntil, this.nodes.ctx.currentTime + durationSec);
  }

  public start() {
    if (!this.enabled || !this.nodes) return;
    if (this.running) return;
    this.running = true;
    this.nextStepTime = this.nodes.ctx.currentTime + 0.06;
    this.timerId = window.setInterval(() => this.schedulerTick(), 25);
  }

  public stop() {
    this.running = false;
    if (this.timerId !== null) {
      window.clearInterval(this.timerId);
      this.timerId = null;
    }
  }

  private getEffectiveMood(now: number): BgmMood {
    if (this.mood === 'title') return 'title';
    if (this.mood === 'climax' || now < this.climaxUntil) return 'climax';
    return 'battle';
  }

  private getStepDuration(mood: BgmMood): number {
    // Title: stately 108 BPM; Battle: urgent 146 BPM; Climax: ferocious 154 BPM!
    const bpm = mood === 'title' ? 108 : mood === 'climax' ? 154 : 146;
    return 60 / bpm / 4; // 16th-note duration
  }

  private schedulerTick() {
    if (!this.running || !this.nodes || !this.enabled) return;
    const { ctx } = this.nodes;
    if (ctx.state !== 'running') return;

    const lookahead = 0.13;
    let guard = 0;
    while (this.nextStepTime < ctx.currentTime + lookahead && guard < 12) {
      const effMood = this.getEffectiveMood(this.nextStepTime);
      const stepDur = this.getStepDuration(effMood);
      this.scheduleStep(this.currentStep, this.nextStepTime, stepDur, effMood);
      this.nextStepTime += stepDur;
      this.currentStep = (this.currentStep + 1) % 256;
      guard++;
    }
    // Recover cleanly if tab was backgrounded
    if (this.nextStepTime < ctx.currentTime - 0.5) {
      this.nextStepTime = ctx.currentTime + 0.05;
    }
  }

  private scheduleStep(step: number, time: number, stepDur: number, mood: BgmMood) {
    if (mood === 'title') {
      this.scheduleTitleStep(step % 64, time, stepDur);
      return;
    }

    const bar = Math.floor(step / 16);
    const beat16 = step % 16;
    const chord = BAR_CHORDS[bar];
    const isChorus = bar >= 8;
    const isClimax = mood === 'climax';

    // 1. War Taiko + Rock Kick Drum
    if (
      beat16 === 0 ||
      beat16 === 6 ||
      beat16 === 8 ||
      (isChorus && beat16 === 10) ||
      (isClimax && (beat16 === 3 || beat16 === 14))
    ) {
      const accent = beat16 === 0 ? 1.0 : beat16 === 8 ? 0.85 : 0.72;
      this.triggerKickTaiko(time, accent);
    }

    // 2. Explosive Battle Snare + War-Tom Fills at Bar 3, 7, 11, 15
    const isFillBar = bar % 4 === 3;
    if (beat16 === 4 || beat16 === 12) {
      this.triggerSnare(time, isChorus || isClimax ? 0.95 : 0.78);
    } else if (isFillBar && beat16 >= 12) {
      // Rapid taiko/snare turnaround fill into next section
      this.triggerWarTom(time, 145 - (beat16 - 12) * 14, 0.75);
      if (beat16 === 14 || beat16 === 15) {
        this.triggerSnare(time, 0.65);
      }
    } else if (isClimax && beat16 === 15) {
      this.triggerSnare(time, 0.45);
    }

    // 3. Driving Hi-Hats & Section Downbeat Crash Cymbals
    if (beat16 % 2 === 0 || isClimax) {
      const openHat = beat16 === 2 || beat16 === 10;
      const hatVel = beat16 % 4 === 0 ? 0.36 : beat16 % 2 === 0 ? 0.24 : 0.16;
      this.triggerHiHat(time, hatVel, openHat && (isChorus || isClimax));
    }
    if (beat16 === 0 && (bar === 0 || bar === 4 || bar === 8 || bar === 12)) {
      this.triggerCrash(time, bar === 8 ? 0.55 : 0.38);
    }

    // 4. Driving Rock Electric Bass + Distorted Guitar Power-Chord Chug
    if (beat16 % 2 === 0) {
      const octavePop = beat16 === 6 || beat16 === 14 ? 12 : 0;
      const accent = beat16 === 0 || beat16 === 8 ? 1.0 : 0.76;
      this.triggerRockBass(time, chord.bass + octavePop, stepDur * 1.85, accent);
    }
    if (beat16 === 0 || beat16 === 3 || beat16 === 6 || beat16 === 8 || beat16 === 12 || (isClimax && beat16 === 14)) {
      const palmMuted = beat16 !== 0 && beat16 !== 8;
      this.triggerPowerChord(time, chord.root, stepDur * (palmMuted ? 1.2 : 2.8), palmMuted ? 0.48 : 0.68);
    }

    // 5. Iconic Yu-Gi-Oh 16th-Note Spiccato Orchestral Strings Ostinato!
    const ostiNote = chord.ostinato[beat16 % 4] + (isClimax && beat16 % 4 === 3 ? 12 : 0);
    const ostiVel = beat16 % 4 === 0 ? 0.52 : 0.34;
    this.triggerSpiccatoString(time, ostiNote, stepDur * 0.9, ostiVel);

    // 6. Heroic Brass Fanfare Stabs (stronger in Chorus & Climax)
    if (beat16 === 0 || (isChorus && beat16 === 6) || (isClimax && beat16 === 10)) {
      const stabDur = beat16 === 0 ? stepDur * 5.2 : stepDur * 2.8;
      const stabVel = isChorus || isClimax ? 0.65 : 0.44;
      this.triggerBrassChord(time, chord.tones, stabDur, stabVel);
    }

    // 7. Soaring Anime Duel Lead Melody (Electric Guitar / Guofeng Erhu-Brass Synth)
    const lead = LEAD_MELODY[step];
    if (lead) {
      const leadMidi = lead.midi + (isClimax && isChorus ? 12 : 0);
      this.triggerHeroLead(time, leadMidi, stepDur * lead.dur * 0.96, (lead.vel ?? 1.0) * (isClimax ? 1.08 : 0.95));
      // Add triumphant harmony fifth/octave below during Climax Chorus!
      if (isClimax && isChorus) {
        this.triggerHeroLead(time, lead.midi, stepDur * lead.dur * 0.92, 0.52);
      }
    }
  }

  private scheduleTitleStep(step64: number, time: number, stepDur: number) {
    const bar = Math.floor(step64 / 16);
    const beat16 = step64 % 16;
    const chord = BAR_CHORDS[bar];

    // Deep ceremonial war-drum heartbeat
    if (beat16 === 0 || beat16 === 10) {
      this.triggerKickTaiko(time, beat16 === 0 ? 0.72 : 0.44);
    }
    if (beat16 === 0) {
      // Dark lush orchestral pad
      this.triggerBrassChord(time, chord.tones, stepDur * 15, 0.28);
      this.triggerRockBass(time, chord.bass, stepDur * 14, 0.45);
    }
    // Mysterious duel-arena crystal harp arpeggio
    if (beat16 % 2 === 0) {
      const midi = TITLE_ARPEGGIO[step64];
      this.triggerSpiccatoString(time, midi, stepDur * 2.2, 0.32);
    }
  }

  // =========================================================================
  // INSTRUMENT VOICES (Zero bare square beeps — filtered, detuned, hall-reverbed)
  // =========================================================================

  private triggerKickTaiko(time: number, velocity: number) {
    const { ctx, bgmOut, reverbSend, noiseBuffer } = this.nodes!;
    // Deep chest-thumping Taiko/Kick sine drop
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(142, time);
    osc.frequency.exponentialRampToValueAtTime(52, time + 0.048);
    osc.frequency.exponentialRampToValueAtTime(36, time + 0.22);

    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(0.56 * velocity, time + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.24);

    osc.connect(gain);
    gain.connect(bgmOut);
    osc.start(time);
    osc.stop(time + 0.26);

    // Mallet attack transient
    const click = ctx.createBufferSource();
    click.buffer = noiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1100, time);
    bp.Q.value = 1.6;
    const cg = ctx.createGain();
    cg.gain.setValueAtTime(0.18 * velocity, time);
    cg.gain.exponentialRampToValueAtTime(0.0001, time + 0.028);
    click.connect(bp);
    bp.connect(cg);
    cg.connect(bgmOut);
    cg.connect(reverbSend);
    click.start(time, 0, 0.035);
  }

  private triggerWarTom(time: number, startFreq: number, velocity: number) {
    const { ctx, bgmOut, reverbSend } = this.nodes!;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(startFreq, time);
    osc.frequency.exponentialRampToValueAtTime(startFreq * 0.48, time + 0.16);
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(0.38 * velocity, time + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.19);
    osc.connect(gain);
    gain.connect(bgmOut);
    gain.connect(reverbSend);
    osc.start(time);
    osc.stop(time + 0.21);
  }

  private triggerSnare(time: number, velocity: number) {
    const { ctx, bgmOut, reverbSend, noiseBuffer } = this.nodes!;
    // Crisp noise snap
    const noise = ctx.createBufferSource();
    noise.buffer = noiseBuffer;
    const hp = ctx.createBiquadFilter();
    hp.type = 'bandpass';
    hp.frequency.setValueAtTime(2400, time);
    hp.Q.value = 0.75;
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.32 * velocity, time);
    ng.gain.exponentialRampToValueAtTime(0.0001, time + 0.16);
    noise.connect(hp);
    hp.connect(ng);
    ng.connect(bgmOut);
    ng.connect(reverbSend);
    noise.start(time, Math.random() * 0.5, 0.18);

    // Drum shell body punch
    const body = ctx.createOscillator();
    const bg = ctx.createGain();
    body.type = 'triangle';
    body.frequency.setValueAtTime(220, time);
    body.frequency.exponentialRampToValueAtTime(118, time + 0.07);
    bg.gain.setValueAtTime(0.28 * velocity, time);
    bg.gain.exponentialRampToValueAtTime(0.0001, time + 0.09);
    body.connect(bg);
    bg.connect(bgmOut);
    body.start(time);
    body.stop(time + 0.1);
  }

  private triggerHiHat(time: number, velocity: number, open: boolean) {
    const { ctx, bgmOut, noiseBuffer } = this.nodes!;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(open ? 6800 : 8800, time);
    const dur = open ? 0.16 : 0.045;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.16 * velocity, time);
    g.gain.exponentialRampToValueAtTime(0.0001, time + dur);
    src.connect(hp);
    hp.connect(g);
    g.connect(bgmOut);
    src.start(time, Math.random() * 0.8, dur + 0.01);
  }

  private triggerCrash(time: number, velocity: number) {
    const { ctx, bgmOut, reverbSend, noiseBuffer } = this.nodes!;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(5200, time);
    bp.Q.value = 0.55;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, time);
    g.gain.linearRampToValueAtTime(0.22 * velocity, time + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, time + 0.85);
    src.connect(bp);
    bp.connect(g);
    g.connect(bgmOut);
    g.connect(reverbSend);
    src.start(time, 0, 0.9);
  }

  private triggerRockBass(time: number, midi: number, dur: number, velocity: number) {
    const { ctx, bgmOut, driveCurve } = this.nodes!;
    const hz = midiToHz(midi);

    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(hz, time);

    const shaper = ctx.createWaveShaper();
    shaper.curve = driveCurve;

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(920, time);
    lp.frequency.exponentialRampToValueAtTime(320, time + dur);
    lp.Q.value = 2.2;

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, time);
    g.gain.linearRampToValueAtTime(0.25 * velocity, time + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, time + dur);

    osc.connect(shaper);
    shaper.connect(lp);
    lp.connect(g);
    g.connect(bgmOut);
    osc.start(time);
    osc.stop(time + dur + 0.02);
  }

  private triggerPowerChord(time: number, rootMidi: number, dur: number, velocity: number) {
    const { ctx, bgmOut, reverbSend, driveCurve } = this.nodes!;
    const shaper = ctx.createWaveShaper();
    shaper.curve = driveCurve;

    const cab = ctx.createBiquadFilter();
    cab.type = 'bandpass';
    cab.frequency.setValueAtTime(1150, time);
    cab.Q.value = 0.85;

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, time);
    g.gain.linearRampToValueAtTime(0.11 * velocity, time + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, time + dur);

    // Power chord: Root + Fifth + Octave
    for (const offset of [0, 7, 12]) {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(midiToHz(rootMidi + offset), time);
      osc.detune.value = offset === 7 ? 5 : -4;
      osc.connect(shaper);
      osc.start(time);
      osc.stop(time + dur + 0.02);
    }

    shaper.connect(cab);
    cab.connect(g);
    g.connect(bgmOut);
    g.connect(reverbSend);
  }

  private triggerSpiccatoString(time: number, midi: number, dur: number, velocity: number) {
    const { ctx, bgmOut, reverbSend } = this.nodes!;
    const hz = midiToHz(midi);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(3000, time);
    filter.frequency.exponentialRampToValueAtTime(950, time + dur);
    filter.Q.value = 1.5;

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, time);
    g.gain.linearRampToValueAtTime(0.11 * velocity, time + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, time + dur);

    for (const det of [-7, 7]) {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(hz, time);
      osc.detune.value = det;
      osc.connect(filter);
      osc.start(time);
      osc.stop(time + dur + 0.02);
    }

    filter.connect(g);
    g.connect(bgmOut);
    g.connect(reverbSend);
  }

  private triggerBrassChord(time: number, midis: number[], dur: number, velocity: number) {
    const { ctx, bgmOut, reverbSend } = this.nodes!;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(420, time);
    filter.frequency.exponentialRampToValueAtTime(2400, time + 0.06);
    filter.frequency.exponentialRampToValueAtTime(1200, time + dur);
    filter.Q.value = 1.2;

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, time);
    g.gain.linearRampToValueAtTime(0.095 * velocity, time + 0.032);
    g.gain.setValueAtTime(0.08 * velocity, Math.max(time + 0.04, time + dur * 0.72));
    g.gain.exponentialRampToValueAtTime(0.0001, time + dur);

    for (const m of midis) {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(midiToHz(m), time);
      osc.detune.value = (m % 2 === 0 ? 1 : -1) * 6;
      osc.connect(filter);
      osc.start(time);
      osc.stop(time + dur + 0.03);
    }

    filter.connect(g);
    g.connect(bgmOut);
    g.connect(reverbSend);
  }

  private triggerHeroLead(time: number, midi: number, dur: number, velocity: number) {
    const { ctx, bgmOut, reverbSend, driveCurve } = this.nodes!;
    const hz = midiToHz(midi);

    const shaper = ctx.createWaveShaper();
    shaper.curve = driveCurve;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(3400, time);
    filter.frequency.exponentialRampToValueAtTime(1750, time + dur);
    filter.Q.value = 2.4;

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, time);
    g.gain.linearRampToValueAtTime(0.145 * velocity, time + 0.014);
    g.gain.setValueAtTime(0.125 * velocity, Math.max(time + 0.02, time + dur * 0.78));
    g.gain.exponentialRampToValueAtTime(0.0001, time + dur);

    // Subtle expressive vibrato on sustained hero notes
    const vib = ctx.createOscillator();
    const vibGain = ctx.createGain();
    vib.frequency.setValueAtTime(5.6, time);
    vibGain.gain.setValueAtTime(0, time);
    vibGain.gain.linearRampToValueAtTime(hz * 0.011, time + Math.min(0.18, dur * 0.55));
    vib.connect(vibGain);

    for (const [type, det] of [
      ['sawtooth', -5],
      ['square', 6],
    ] as const) {
      const osc = ctx.createOscillator();
      osc.type = type;
      // Expressive slight upward slide into note attack (anime guitar/erhu feel)
      osc.frequency.setValueAtTime(hz * 0.985, time);
      osc.frequency.exponentialRampToValueAtTime(hz, time + 0.024);
      osc.detune.value = det;
      vibGain.connect(osc.frequency);
      osc.connect(shaper);
      osc.start(time);
      osc.stop(time + dur + 0.03);
    }

    vib.start(time);
    vib.stop(time + dur + 0.03);

    shaper.connect(filter);
    filter.connect(g);
    g.connect(bgmOut);
    g.connect(reverbSend);
  }
}
