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

  private playGlideTone(
    startFreq: number,
    endFreq: number,
    startOffset: number,
    duration: number,
    type: OscillatorType = 'sine',
    peakGain = 0.05
  ): void {
    const ctx = this.getAudioContext();
    if (!ctx) return;

    try {
      const now = ctx.currentTime + startOffset;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = type;
      osc.frequency.setValueAtTime(Math.max(20, startFreq), now);
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);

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

  public playReactionPop(emoji?: string): void {
    if (emoji === '❄️') {
      this.playGlideTone(620, 440, 0, 0.11, 'sine', 0.042);
    } else if (emoji === '🔥' || emoji === '👏') {
      this.playGlideTone(480, 740, 0, 0.1, 'triangle', 0.045);
    } else {
      this.playGlideTone(520, 680, 0, 0.1, 'sine', 0.042);
    }
  }

  public playAxoSwim(): void {
    this.playGlideTone(250, 560, 0, 0.095, 'sine', 0.05);
  }

  public playAxoScore(): void {
    this.playTone(783.99, 0, 0.09, 'triangle', 0.055); // G5
    this.playTone(1046.5, 0.06, 0.14, 'triangle', 0.055); // C6
  }

  public playAxoBiome(): void {
    this.playTone(523.25, 0, 0.1, 'sine', 0.045); // C5
    this.playTone(659.25, 0.07, 0.1, 'sine', 0.045); // E5
    this.playTone(783.99, 0.14, 0.12, 'sine', 0.045); // G5
    this.playTone(1046.5, 0.21, 0.2, 'sine', 0.05); // C6
  }

  public playAxoBonk(): void {
    this.playGlideTone(220, 95, 0, 0.14, 'sine', 0.06);
  }

  public playAimHit(bullseye: boolean): void {
    if (bullseye) {
      this.playTone(880, 0, 0.08, 'triangle', 0.06);
      this.playTone(1318.5, 0.045, 0.12, 'triangle', 0.055);
    } else {
      this.playGlideTone(620, 920, 0, 0.075, 'triangle', 0.055);
    }
  }

  public playAimMiss(): void {
    this.playGlideTone(240, 130, 0, 0.13, 'triangle', 0.055);
  }

  public playPearlCollect(): void {
    this.playTone(783.99, 0, 0.08, 'sine', 0.055);
    this.playTone(1174.66, 0.05, 0.14, 'sine', 0.055);
  }

  public playTetrisRotate(): void {
    this.playTone(540, 0, 0.045, 'sine', 0.035);
  }

  public playTetrisDrop(): void {
    this.playGlideTone(250, 155, 0, 0.06, 'sine', 0.045);
  }

  public playTetrisLineClear(lines: number): void {
    const notes =
      lines >= 4
        ? [523.25, 659.25, 783.99, 1046.5, 1318.5]
        : lines >= 2
          ? [523.25, 659.25, 783.99, 1046.5]
          : [587.33, 880.0];
    notes.forEach((freq, idx) => {
      this.playTone(freq, idx * 0.055, 0.14, 'triangle', 0.06);
    });
  }

  public playChipPlace(): void {
    this.playTone(1180, 0, 0.045, 'triangle', 0.045);
    this.playTone(1560, 0.02, 0.04, 'sine', 0.035);
  }

  public playRouletteTick(): void {
    this.playTone(760, 0, 0.025, 'sine', 0.025);
  }

  public playRouletteWin(): void {
    [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((freq, idx) => {
      this.playTone(freq, idx * 0.065, 0.18, 'triangle', 0.065);
    });
  }
}

export const soundEffects = new SoundEffectsManager();
