const SOUND_MUTE_KEY = 'devinetete_sound_muted';

class SoundEffectsManager {
  private ctx: AudioContext | null = null;
  private muted = false;

  constructor() {
    if (typeof window !== 'undefined') {
      try {
        this.muted = window.localStorage.getItem(SOUND_MUTE_KEY) === 'true';
      } catch {
        this.muted = false;
      }
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(SOUND_MUTE_KEY, String(muted));
      } catch {
        // Ignorer
      }
    }
  }

  private getAudioContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;

    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {
        // Autoplay bloqué tant que l'utilisateur n'a pas interagi
      });
    }
    return this.ctx;
  }

  private playTone(
    freq: number,
    startOffset: number,
    duration: number,
    type: OscillatorType = 'sine',
    peakGain = 0.08
  ): void {
    const ctx = this.getAudioContext();
    if (!ctx) return;

    try {
      const now = ctx.currentTime + startOffset;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(peakGain, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(now);
      osc.stop(now + duration + 0.02);
    } catch {
      // Ignorer erreurs Web Audio
    }
  }

  public playProposalReceived(): void {
    this.playTone(587.33, 0, 0.12, 'triangle', 0.06); // D5
    this.playTone(880.0, 0.08, 0.16, 'triangle', 0.06); // A5
  }

  public playRoundStart(): void {
    this.playTone(523.25, 0, 0.14, 'sine', 0.07); // C5
    this.playTone(659.25, 0.09, 0.14, 'sine', 0.07); // E5
    this.playTone(783.99, 0.18, 0.24, 'sine', 0.08); // G5
  }

  public playCardFound(): void {
    this.playTone(523.25, 0, 0.12, 'triangle', 0.08); // C5
    this.playTone(659.25, 0.08, 0.12, 'triangle', 0.08); // E5
    this.playTone(783.99, 0.16, 0.14, 'triangle', 0.08); // G5
    this.playTone(1046.5, 0.25, 0.34, 'triangle', 0.09); // C6
  }

  public playVoteTick(active: boolean): void {
    if (active) {
      this.playTone(698.46, 0, 0.09, 'sine', 0.05);
    } else {
      this.playTone(440.0, 0, 0.08, 'sine', 0.04);
    }
  }
}

export const soundEffects = new SoundEffectsManager();
