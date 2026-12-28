export type SoundCue = "cardSlide" | "brassBell" | "coinClink" | "paperRustle";

const MUTE_STORAGE_KEY = "interests.v2.muted";

function readInitialMuted(): boolean {
  try {
    return window.localStorage.getItem(MUTE_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

export class SoundKit {
  private ctx: AudioContext | null = null;
  private muted: boolean = readInitialMuted();

  isMuted(): boolean {
    return this.muted;
  }

  setMuted(next: boolean): void {
    this.muted = next;
    try {
      window.localStorage.setItem(MUTE_STORAGE_KEY, next ? "1" : "0");
    } catch {
      // Ignore storage errors in restricted contexts.
    }
  }

  toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  unlock(): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (ctx && ctx.state === "suspended") {
      void ctx.resume().catch(() => {
        // Ignore autoplay rejections until next user gesture.
      });
    }
  }

  play(cue: SoundCue): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (ctx?.state !== "running") return;

    const now = ctx.currentTime;
    switch (cue) {
      case "cardSlide":
        this.playFilteredNoise(ctx, now, 0.09, 1_100, 0.06);
        break;
      case "paperRustle":
        this.playFilteredNoise(ctx, now, 0.12, 650, 0.08);
        break;
      case "brassBell":
        this.playTone(ctx, now, 440, 0.55, 0.09, "sine");
        this.playTone(ctx, now, 880, 0.42, 0.04, "triangle");
        break;
      case "coinClink":
        this.playTone(ctx, now, 1_400, 0.11, 0.07, "sine");
        this.playTone(ctx, now + 0.055, 1_900, 0.16, 0.06, "sine");
        break;
    }
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === "undefined") return null;
    if (this.ctx) return this.ctx;
    const AudioCtx =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return null;
    try {
      this.ctx = new AudioCtx();
      return this.ctx;
    } catch {
      return null;
    }
  }

  private playTone(
    ctx: AudioContext,
    startTime: number,
    frequency: number,
    duration: number,
    peakGain: number,
    type: OscillatorType,
  ): void {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(frequency, startTime);
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.exponentialRampToValueAtTime(peakGain, startTime + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.02);
  }

  private playFilteredNoise(
    ctx: AudioContext,
    startTime: number,
    duration: number,
    cutoffHz: number,
    peakGain: number,
  ): void {
    const length = Math.max(1, Math.floor(ctx.sampleRate * duration));
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const channel = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) {
      channel[i] = Math.random() * 2 - 1;
    }
    const source = ctx.createBufferSource();
    source.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(cutoffHz, startTime);
    filter.Q.setValueAtTime(0.9, startTime);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.exponentialRampToValueAtTime(peakGain, startTime + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    source.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    source.start(startTime);
    source.stop(startTime + duration + 0.01);
  }
}
