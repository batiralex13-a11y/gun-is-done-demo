import { playVoice, type Voice } from './voices';

/** Tiny synthesized effects, so no audio files are needed. */
export class Sound {
  enabled = true;
  private context: AudioContext | null = null;

  constructor() {
    try {
      this.enabled = localStorage.getItem('gid.sound') !== 'off';
    } catch {
      /* storage blocked */
    }
  }

  set(on: boolean): void {
    this.enabled = on;
    try {
      localStorage.setItem('gid.sound', on ? 'on' : 'off');
    } catch {
      /* storage blocked */
    }
  }

  shot(): void {
    this.tone('sawtooth', 520, 90, 0.12, 0.05);
  }

  hit(combo: number): void {
    this.tone('triangle', 660 + combo * 110, 1320 + combo * 110, 0.14, 0.09);
  }

  hurt(): void {
    this.tone('square', 180, 60, 0.25, 0.08);
  }

  /** Undead voices, placed by distance and direction. */
  voice(kind: Voice, volume: number, pan: number, pitch: number): void {
    if (!this.enabled) return;
    try {
      const ctx = (this.context ??= new AudioContext());
      void ctx.resume();
      playVoice(ctx, kind, volume, pan, pitch);
    } catch {
      /* audio unavailable */
    }
  }

  private tone(type: OscillatorType, from: number, to: number, seconds: number, volume: number): void {
    if (!this.enabled) return;
    try {
      const ctx = (this.context ??= new AudioContext());
      void ctx.resume();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const now = ctx.currentTime;
      osc.type = type;
      osc.frequency.setValueAtTime(from, now);
      osc.frequency.exponentialRampToValueAtTime(to, now + seconds);
      gain.gain.setValueAtTime(volume, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + seconds);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + seconds);
    } catch {
      /* audio unavailable */
    }
  }
}
