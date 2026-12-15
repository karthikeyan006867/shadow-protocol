import { GadgetId, Settings } from '../types/game';

class TacticalAudioEngine {
  private ctx: AudioContext | null = null;
  private musicGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private musicOscA: OscillatorNode | null = null;
  private musicOscB: OscillatorNode | null = null;
  private musicFilter: BiquadFilterNode | null = null;
  private musicActive = false;
  private settings: Pick<Settings, 'musicVolume' | 'sfxVolume' | 'muted'> = {
    musicVolume: 0.45,
    sfxVolume: 0.7,
    muted: false,
  };

  public unlock(): void {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.musicGain = this.ctx.createGain();
      this.sfxGain = this.ctx.createGain();
      this.musicGain.connect(this.ctx.destination);
      this.sfxGain.connect(this.ctx.destination);
      this.applyVolumes();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    if (!this.musicActive && !this.settings.muted && this.settings.musicVolume > 0) {
      this.startAmbientMusic();
    }
  }

  public updateSettings(next: Pick<Settings, 'musicVolume' | 'sfxVolume' | 'muted'>): void {
    this.settings = { ...next };
    this.applyVolumes();
    if (this.settings.muted || this.settings.musicVolume <= 0.01) {
      this.stopAmbientMusic();
    } else if (this.ctx && !this.musicActive) {
      this.startAmbientMusic();
    }
  }

  private applyVolumes(): void {
    if (!this.ctx || !this.musicGain || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const mVol = this.settings.muted ? 0 : this.settings.musicVolume * 0.14;
    const sVol = this.settings.muted ? 0 : this.settings.sfxVolume * 0.32;
    this.musicGain.gain.setTargetAtTime(mVol, now, 0.08);
    this.sfxGain.gain.setTargetAtTime(sVol, now, 0.04);
  }

  public startAmbientMusic(): void {
    if (!this.ctx || !this.musicGain || this.musicActive || this.settings.muted) return;
    try {
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 340;

      const oscA = this.ctx.createOscillator();
      oscA.type = 'triangle';
      oscA.frequency.value = 55; // A1 low tactical hum

      const oscB = this.ctx.createOscillator();
      oscB.type = 'sine';
      oscB.frequency.value = 82.41; // E2 fifth harmonic

      const subGain = this.ctx.createGain();
      subGain.gain.value = 0.55;

      oscA.connect(filter);
      oscB.connect(subGain);
      subGain.connect(filter);
      filter.connect(this.musicGain);

      oscA.start();
      oscB.start();

      this.musicFilter = filter;
      this.musicOscA = oscA;
      this.musicOscB = oscB;
      this.musicActive = true;
      this.applyVolumes();
    } catch {
      // Ignore autoplay errors until next user gesture
    }
  }

  public stopAmbientMusic(): void {
    if (!this.musicActive) return;
    try {
      this.musicOscA?.stop();
      this.musicOscB?.stop();
      this.musicOscA?.disconnect();
      this.musicOscB?.disconnect();
      this.musicFilter?.disconnect();
    } catch {
      // Ignore cleanup errors
    }
    this.musicOscA = null;
    this.musicOscB = null;
    this.musicFilter = null;
    this.musicActive = false;
  }

  private playTone(
    freq: number,
    duration: number,
    type: OscillatorType = 'sine',
    gainAmount = 0.4,
    slideToFreq?: number,
    delay = 0
  ): void {
    if (this.settings.muted || this.settings.sfxVolume <= 0) return;
    this.unlock();
    if (!this.ctx || !this.sfxGain) return;

    const now = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slideToFreq) {
      osc.frequency.exponentialRampToValueAtTime(slideToFreq, now + duration);
    }

    env.gain.setValueAtTime(0.001, now);
    env.gain.linearRampToValueAtTime(gainAmount, now + 0.015);
    env.gain.exponentialRampToValueAtTime(0.001, now + duration);

    osc.connect(env);
    env.connect(this.sfxGain);

    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  public playClick(): void {
    this.playTone(680, 0.055, 'triangle', 0.25, 420);
  }

  public playMissionStart(): void {
    this.playTone(220, 0.14, 'triangle', 0.35, 330, 0);
    this.playTone(330, 0.16, 'triangle', 0.35, 440, 0.1);
    this.playTone(554.37, 0.28, 'sine', 0.4, undefined, 0.2);
  }

  public playObjectiveComplete(): void {
    this.playTone(523.25, 0.12, 'sine', 0.38, undefined, 0);
    this.playTone(659.25, 0.14, 'sine', 0.38, undefined, 0.09);
    this.playTone(783.99, 0.24, 'triangle', 0.4, undefined, 0.18);
  }

  public playAlert(): void {
    this.playTone(620, 0.13, 'sawtooth', 0.28, 410, 0);
    this.playTone(620, 0.13, 'sawtooth', 0.28, 390, 0.15);
  }

  public playGadget(id: GadgetId): void {
    switch (id) {
      case 'HOLO_DECOY':
        this.playTone(440, 0.22, 'sine', 0.35, 880);
        break;
      case 'SIGNAL_SCANNER':
        this.playTone(900, 0.25, 'sine', 0.3, 300);
        break;
      case 'DISTRACTION_BEACON':
        this.playTone(740, 0.1, 'square', 0.2, 520);
        this.playTone(740, 0.1, 'square', 0.18, 520, 0.12);
        break;
      case 'KINETIC_BOOST':
        this.playTone(260, 0.24, 'sawtooth', 0.22, 680);
        break;
      case 'SECURITY_TOOL':
        this.playTone(480, 0.08, 'triangle', 0.3, 960);
        this.playTone(640, 0.12, 'triangle', 0.3, 1280, 0.07);
        break;
    }
  }

  public playMatchResult(win: boolean): void {
    if (win) {
      this.playTone(440, 0.15, 'triangle', 0.35, undefined, 0);
      this.playTone(554.37, 0.15, 'triangle', 0.35, undefined, 0.12);
      this.playTone(659.25, 0.18, 'triangle', 0.35, undefined, 0.24);
      this.playTone(880, 0.38, 'sine', 0.4, undefined, 0.36);
    } else {
      this.playTone(349.23, 0.2, 'sawtooth', 0.25, 311.13, 0);
      this.playTone(277.18, 0.25, 'sawtooth', 0.25, 220, 0.2);
      this.playTone(196, 0.42, 'triangle', 0.3, 146.83, 0.42);
    }
  }
}

export const audioEngine = new TacticalAudioEngine();
