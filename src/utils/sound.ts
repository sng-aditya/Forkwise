import type { SoundPack } from '../types/chess';

export const SOUND_PACKS: Record<SoundPack, { name: string; desc: string }> = {
  lichess: { name: 'Standard (Open Source)', desc: 'Crisp wooden tap & capture MP3s' },
  classic: { name: 'Classic Wood', desc: 'Bassy tournament wood thud & clash' },
  studio: { name: 'Crisp Studio', desc: 'Tight modern click & punchy snap' },
  soft: { name: 'Soft Felt', desc: 'Warm muted tap & calm chimes' },
};

class ChessSoundEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private mp3Cache: Record<string, HTMLAudioElement> = {};
  private lastLowTimeTickAt = 0;
  public enabled = true;
  public pack: SoundPack = 'classic';

  private playMp3(file: string): boolean {
    if (!this.enabled || this.pack !== 'lichess' || typeof Audio === 'undefined') return false;
    try {
      let audio = this.mp3Cache[file];
      if (!audio) {
        audio = new Audio(`/sounds/lichess/${file}`);
        audio.preload = 'auto';
        this.mp3Cache[file] = audio;
      }
      audio.currentTime = 0;
      void audio.play().catch(() => {});
      return true;
    } catch {
      return false;
    }
  }

  private getContext(): AudioContext | null {
    if (!this.enabled) return null;
    if (!this.ctx && typeof window !== 'undefined') {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private getNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.noiseBuffer && this.noiseBuffer.sampleRate === ctx.sampleRate) {
      return this.noiseBuffer;
    }
    const length = Math.floor(ctx.sampleRate * 0.09);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (ctx.sampleRate * 0.014));
    }
    this.noiseBuffer = buffer;
    return buffer;
  }

  private playWoodHit(options: {
    bassStart?: number;
    bassEnd?: number;
    bassVol?: number;
    clackFreq?: number;
    clackVol?: number;
    delay?: number;
    duration?: number;
  }) {
    const ctx = this.getContext();
    if (!ctx) return;

    const pMult = this.pack === 'studio' ? 1.25 : this.pack === 'soft' ? 0.78 : 1.0;
    const vMult = this.pack === 'soft' ? 0.65 : this.pack === 'studio' ? 0.92 : 1.0;

    const {
      bassStart = 135,
      bassEnd = 46,
      bassVol = 0.45,
      clackFreq = 1650,
      clackVol = 0.34,
      delay = 0,
      duration = 0.085,
    } = options;

    const now = ctx.currentTime + delay;

    const subOsc = ctx.createOscillator();
    const subGain = ctx.createGain();
    subOsc.type = 'sine';
    subOsc.frequency.setValueAtTime(bassStart * pMult, now);
    subOsc.frequency.exponentialRampToValueAtTime(Math.max(25, bassEnd * pMult), now + duration * 0.78);

    subGain.gain.setValueAtTime(0.001, now);
    subGain.gain.linearRampToValueAtTime(bassVol * vMult, now + 0.003);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    subOsc.connect(subGain);
    subGain.connect(ctx.destination);
    subOsc.start(now);
    subOsc.stop(now + duration + 0.01);

    const bodyOsc = ctx.createOscillator();
    const bodyGain = ctx.createGain();
    bodyOsc.type = 'triangle';
    bodyOsc.frequency.setValueAtTime(bassStart * 2.0 * pMult, now);
    bodyOsc.frequency.exponentialRampToValueAtTime(Math.max(40, bassEnd * 1.4 * pMult), now + 0.036);

    bodyGain.gain.setValueAtTime(0.001, now);
    bodyGain.gain.linearRampToValueAtTime(bassVol * 0.4 * vMult, now + 0.002);
    bodyGain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);

    bodyOsc.connect(bodyGain);
    bodyGain.connect(ctx.destination);
    bodyOsc.start(now);
    bodyOsc.stop(now + 0.05);

    const noise = ctx.createBufferSource();
    noise.buffer = this.getNoiseBuffer(ctx);

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(clackFreq * pMult, now);
    filter.Q.setValueAtTime(this.pack === 'studio' ? 3.4 : this.pack === 'soft' ? 1.5 : 2.6, now);

    const noiseGain = ctx.createGain();
    noiseGain.gain.setValueAtTime(clackVol * vMult, now);
    noiseGain.gain.exponentialRampToValueAtTime(0.001, now + 0.028);

    noise.connect(filter);
    filter.connect(noiseGain);
    noiseGain.connect(ctx.destination);
    noise.start(now);
    noise.stop(now + 0.045);
  }

  private playTone(
    freqStart: number,
    freqEnd: number,
    duration: number,
    type: OscillatorType = 'triangle',
    gainPeak = 0.2,
    delay = 0
  ) {
    const ctx = this.getContext();
    if (!ctx) return;

    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + duration);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(gainPeak, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  playMove() {
    if (this.playMp3('Move.mp3')) return;
    this.playWoodHit({
      bassStart: 128,
      bassEnd: 44,
      bassVol: 0.42,
      clackFreq: 1520,
      clackVol: 0.28,
    });
  }

  playCapture() {
    if (this.playMp3('Capture.mp3')) return;
    // Unmistakable two-stage wood-on-wood clash + deep bass thump
    this.playWoodHit({
      bassStart: 195,
      bassEnd: 70,
      bassVol: 0.36,
      clackFreq: 2550,
      clackVol: 0.58,
      delay: 0,
      duration: 0.055,
    });
    this.playWoodHit({
      bassStart: 112,
      bassEnd: 38,
      bassVol: 0.58,
      clackFreq: 1320,
      clackVol: 0.4,
      delay: 0.032,
      duration: 0.1,
    });
  }

  playCastle() {
    if (this.playMp3('Move.mp3')) {
      setTimeout(() => void this.playMp3('Move.mp3'), 95);
      return;
    }
    this.playWoodHit({ bassStart: 126, bassEnd: 44, bassVol: 0.42, clackFreq: 1500, clackVol: 0.28, delay: 0 });
    this.playWoodHit({ bassStart: 146, bassEnd: 48, bassVol: 0.42, clackFreq: 1760, clackVol: 0.32, delay: 0.095 });
  }

  playCheck() {
    if (this.playMp3('GenericNotify.mp3')) return;
    this.playWoodHit({ bassStart: 142, bassEnd: 45, bassVol: 0.46, clackFreq: 1950, clackVol: 0.38, delay: 0 });
    this.playTone(587.33, 440, 0.18, 'sine', 0.17, 0.015);
    this.playTone(880, 659.25, 0.14, 'triangle', 0.08, 0.025);
  }

  playPromote() {
    if (this.playMp3('GenericNotify.mp3')) return;
    this.playWoodHit({ bassStart: 132, bassEnd: 45, bassVol: 0.42, clackFreq: 1750, clackVol: 0.32, delay: 0 });
    this.playTone(440, 554.37, 0.12, 'triangle', 0.14, 0.03);
    this.playTone(554.37, 659.25, 0.14, 'triangle', 0.14, 0.09);
    this.playTone(659.25, 880, 0.2, 'triangle', 0.15, 0.16);
  }

  playGameEnd(isWin = true) {
    if (this.playMp3(isWin ? 'Victory.mp3' : 'Defeat.mp3')) return;
    // Dramatic impact + distinct victory / defeat checkmate cadence
    this.playWoodHit({ bassStart: 105, bassEnd: 35, bassVol: 0.56, clackFreq: 1450, clackVol: 0.38, delay: 0, duration: 0.14 });
    if (isWin) {
      this.playTone(392.0, 392.0, 0.16, 'triangle', 0.17, 0.04);
      this.playTone(493.88, 493.88, 0.16, 'triangle', 0.17, 0.16);
      this.playTone(587.33, 587.33, 0.18, 'triangle', 0.17, 0.28);
      this.playTone(783.99, 783.99, 0.42, 'sine', 0.2, 0.4);
    } else {
      this.playTone(349.23, 329.63, 0.18, 'triangle', 0.16, 0.04);
      this.playTone(293.66, 277.18, 0.2, 'triangle', 0.16, 0.18);
      this.playTone(246.94, 196.0, 0.42, 'triangle', 0.18, 0.34);
    }
  }

  playIllegal() {
    this.playTone(135, 85, 0.12, 'sawtooth', 0.1, 0);
  }

  playLowTimeTick() {
    if (!this.enabled) return;
    const nowMs = Date.now();
    if (nowMs - this.lastLowTimeTickAt < 900) return;
    this.lastLowTimeTickAt = nowMs;

    const ctx = this.getContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const pMult = this.pack === 'studio' ? 1.2 : this.pack === 'soft' ? 0.85 : 1.0;
    const vMult = this.pack === 'soft' ? 0.65 : 0.9;

    // Subtle crisp wood-tick / muted clock click
    const osc = ctx.createOscillator();
    const oscGain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(920 * pMult, now);
    osc.frequency.exponentialRampToValueAtTime(420 * pMult, now + 0.028);

    oscGain.gain.setValueAtTime(0.001, now);
    oscGain.gain.linearRampToValueAtTime(0.11 * vMult, now + 0.002);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.038);

    osc.connect(oscGain);
    oscGain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.045);

    const noise = ctx.createBufferSource();
    noise.buffer = this.getNoiseBuffer(ctx);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(2400 * pMult, now);
    filter.Q.setValueAtTime(4.2, now);

    const noiseGain = ctx.createGain();
    noiseGain.gain.setValueAtTime(0.08 * vMult, now);
    noiseGain.gain.exponentialRampToValueAtTime(0.001, now + 0.018);

    noise.connect(filter);
    filter.connect(noiseGain);
    noiseGain.connect(ctx.destination);
    noise.start(now);
    noise.stop(now + 0.025);
  }
}

export type SoundPreviewEvent =
  | 'move'
  | 'capture'
  | 'castle'
  | 'check'
  | 'end'
  | 'low-time';

export const soundEngine = new ChessSoundEngine();

export function previewSoundEvent(event: SoundPreviewEvent): void {
  switch (event) {
    case 'move':
      soundEngine.playMove();
      break;
    case 'capture':
      soundEngine.playCapture();
      break;
    case 'castle':
      soundEngine.playCastle();
      break;
    case 'check':
      soundEngine.playCheck();
      break;
    case 'end':
      soundEngine.playGameEnd(true);
      break;
    case 'low-time':
      soundEngine.playLowTimeTick();
      break;
  }
}
