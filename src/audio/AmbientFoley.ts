import type { CycleState, ParaphernaliaId } from '../types';

/**
 * Default-on procedural Web Audio soundscape:
 * whisper-soft ambient crystalline hum, filtered inhale/exhale airflow,
 * bong percolation droplets, deep chest sub-thrum during crimson lung ignition,
 * and an ethereal harmonic shimmer chime on green euphoria.
 */
export class AmbientFoley {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private noiseFilter: BiquadFilterNode | null = null;
  private noiseGain: GainNode | null = null;
  private thrumOsc: OscillatorNode | null = null;
  private thrumGain: GainNode | null = null;
  private padGain: GainNode | null = null;
  private enabled = true;
  private userMuted = false;
  private unlockBound = false;
  private bubbleAcc = 0;

  public isEnabled(): boolean {
    return this.enabled;
  }

  public initAutoStart(): void {
    try {
      if (!this.userMuted) {
        this.enable();
      }
    } catch {
      // Ignore autoplay initialization errors in restricted browsers
    }

    if (this.unlockBound) return;
    this.unlockBound = true;

    const unlock = () => {
      if (this.userMuted || !this.enabled) {
        cleanup();
        return;
      }
      try {
        this.enable();
      } catch {
        // Ignore gesture resume errors
      }
      if (this.ctx && this.ctx.state === 'running') {
        cleanup();
      }
    };

    const cleanup = () => {
      window.removeEventListener('pointerdown', unlock, true);
      window.removeEventListener('touchstart', unlock, true);
      window.removeEventListener('keydown', unlock, true);
      this.unlockBound = false;
    };

    window.addEventListener('pointerdown', unlock, true);
    window.addEventListener('touchstart', unlock, true);
    window.addEventListener('keydown', unlock, true);
  }

  public toggle(): boolean {
    if (!this.enabled) {
      this.userMuted = false;
      this.enable();
    } else {
      this.userMuted = true;
      this.disable();
    }
    return this.enabled;
  }

  private ensureContext(): void {
    if (this.ctx) return;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = 0.0;
    this.masterGain.connect(this.ctx.destination);

    // Filtered white noise buffer for inhale/exhale airflow
    const len = this.ctx.sampleRate * 2;
    const buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;

    const noise = this.ctx.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;

    this.noiseFilter = this.ctx.createBiquadFilter();
    this.noiseFilter.type = 'bandpass';
    this.noiseFilter.frequency.value = 650;
    this.noiseFilter.Q.value = 1.6;

    this.noiseGain = this.ctx.createGain();
    this.noiseGain.gain.value = 0;

    noise.connect(this.noiseFilter);
    this.noiseFilter.connect(this.noiseGain);
    this.noiseGain.connect(this.masterGain);
    noise.start();

    // Subtle chest sub-thrum during crimson lung ignition
    this.thrumOsc = this.ctx.createOscillator();
    this.thrumOsc.type = 'sine';
    this.thrumOsc.frequency.value = 62;
    this.thrumGain = this.ctx.createGain();
    this.thrumGain.gain.value = 0;
    this.thrumOsc.connect(this.thrumGain);
    this.thrumGain.connect(this.masterGain);
    this.thrumOsc.start();

    // Whisper-soft ambient starlight drone (110Hz + 165Hz fifth)
    this.padGain = this.ctx.createGain();
    this.padGain.gain.value = 0.014;
    const padFilter = this.ctx.createBiquadFilter();
    padFilter.type = 'lowpass';
    padFilter.frequency.value = 340;
    this.padGain.connect(padFilter);
    padFilter.connect(this.masterGain);

    for (const freq of [110, 165]) {
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = freq;
      osc.connect(this.padGain);
      osc.start();
    }
  }

  private enable(): void {
    this.ensureContext();
    if (!this.ctx || !this.masterGain) return;
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    this.enabled = true;
    const now = this.ctx.currentTime;
    this.masterGain.gain.cancelScheduledValues(now);
    this.masterGain.gain.setTargetAtTime(0.32, now, 0.14);
  }

  private disable(): void {
    this.enabled = false;
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    this.masterGain.gain.cancelScheduledValues(now);
    this.masterGain.gain.setTargetAtTime(0, now, 0.08);
  }

  private triggerBubble(): void {
    if (!this.ctx || !this.masterGain || !this.enabled || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    const baseFreq = 260 + Math.random() * 240;
    osc.frequency.setValueAtTime(baseFreq, now);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * 1.9, now + 0.065);
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.08, now + 0.015);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.085);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.09);
  }

  private triggerEuphoriaChime(): void {
    if (!this.ctx || !this.masterGain || !this.enabled || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const freqs = [440, 659.25, 987.77, 1108.73];
    freqs.forEach((f, i) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, now + i * 0.045);
      g.gain.setValueAtTime(0.0001, now + i * 0.045);
      g.gain.linearRampToValueAtTime(0.055 / (i + 1), now + i * 0.045 + 0.06);
      g.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.045 + 1.45);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(now + i * 0.045);
      osc.stop(now + i * 0.045 + 1.5);
    });
  }

  public update(state: CycleState, propId: ParaphernaliaId, dt: number): void {
    if (
      !this.enabled ||
      !this.ctx ||
      this.ctx.state !== 'running' ||
      !this.noiseGain ||
      !this.noiseFilter ||
      !this.thrumGain
    ) {
      return;
    }
    const now = this.ctx.currentTime;
    const airLevel = Math.max(state.draw * 0.22, state.exhale * 0.14);
    this.noiseGain.gain.setTargetAtTime(airLevel, now, 0.08);
    this.noiseFilter.frequency.setTargetAtTime(
      state.draw > state.exhale ? 1150 : 420,
      now,
      0.12
    );

    const thrumLevel = state.lungRed * 0.14 + state.wear * 0.03;
    this.thrumGain.gain.setTargetAtTime(thrumLevel, now, 0.1);

    if (propId === 'bong' && state.bongBubbles > 0.1) {
      this.bubbleAcc += dt * (8 + state.bongBubbles * 12);
      if (this.bubbleAcc >= 1) {
        this.bubbleAcc -= 1;
        this.triggerBubble();
      }
    }

    if (state.justHitEuphoria) {
      this.triggerEuphoriaChime();
    }
  }

  public dispose(): void {
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}
