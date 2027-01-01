import { playVoice, type Voice } from './voices';

/** Tiny synthesized effects, so no audio files are needed. */
export class Sound {
  enabled = true;
  private context: AudioContext | null = null;
  private clips = new Map<string, AudioBuffer>();
  private playing = new Set<AudioBufferSourceNode>();
  private loop: AudioBufferSourceNode | null = null;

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

  /** Loads an audio file once; the game still works without it. */
  async loadClip(name: string, url: string): Promise<void> {
    try {
      const ctx = (this.context ??= new AudioContext());
      const data = await (await fetch(url)).arrayBuffer();
      this.clips.set(name, await ctx.decodeAudioData(data));
    } catch {
      /* file missing or audio unavailable */
    }
  }

  hasClip(name: string): boolean {
    return this.clips.has(name);
  }

  /** Plays a loaded file, placed by distance and direction. */
  clip(name: string, volume: number, pan: number, pitch: number): void {
    const buffer = this.clips.get(name);
    if (!this.enabled || !buffer) return;
    try {
      const ctx = (this.context ??= new AudioContext());
      void ctx.resume();
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.playbackRate.value = pitch;
      const gain = ctx.createGain();
      gain.gain.value = Math.min(1, volume);
      const panner = ctx.createStereoPanner();
      panner.pan.value = pan;
      src.connect(gain).connect(panner).connect(ctx.destination);
      this.playing.add(src);
      src.onended = () => this.playing.delete(src);
      src.start();
    } catch {
      /* audio unavailable */
    }
  }

  /** Stops every one-shot file that is still playing (used when a new round starts). */
  stopClips(): void {
    for (const src of this.playing) {
      try {
        src.stop();
      } catch {
        /* already stopped */
      }
    }
    this.playing.clear();
  }

  /** Starts a looping background file (the battle ambience); a second call replaces the first. */
  startLoop(name: string, volume: number): void {
    this.stopLoop();
    const buffer = this.clips.get(name);
    if (!this.enabled || !buffer) return;
    try {
      const ctx = (this.context ??= new AudioContext());
      void ctx.resume();
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = true;
      const gain = ctx.createGain();
      gain.gain.value = volume;
      src.connect(gain).connect(ctx.destination);
      src.start();
      this.loop = src;
    } catch {
      /* audio unavailable */
    }
  }

  stopLoop(): void {
    try {
      this.loop?.stop();
    } catch {
      /* already stopped */
    }
    this.loop = null;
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

  /** Chainsaw: a sawtooth buzz with a noisy bite, about half a second long. */
  saw(): void {
    if (!this.enabled) return;
    try {
      const ctx = (this.context ??= new AudioContext());
      void ctx.resume();
      const len = 0.55;
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(95, ctx.currentTime);
      osc.frequency.linearRampToValueAtTime(115, ctx.currentTime + len * 0.6);
      osc.frequency.linearRampToValueAtTime(90, ctx.currentTime + len);
      const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * len), ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      const noise = ctx.createBufferSource();
      noise.buffer = buffer;
      const bandpass = ctx.createBiquadFilter();
      bandpass.type = 'bandpass';
      bandpass.frequency.value = 900;
      bandpass.Q.value = 0.8;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.28, ctx.currentTime + 0.05);
      gain.gain.setValueAtTime(0.28, ctx.currentTime + len - 0.12);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + len);
      const lowpass = ctx.createBiquadFilter();
      lowpass.type = 'lowpass';
      lowpass.frequency.value = 1400;
      osc.connect(lowpass);
      noise.connect(bandpass).connect(lowpass);
      lowpass.connect(gain).connect(ctx.destination);
      osc.start();
      noise.start();
      osc.stop(ctx.currentTime + len);
      noise.stop(ctx.currentTime + len);
    } catch {
      /* audio unavailable */
    }
  }

  /** Rifle crack from a bot: a short, fast-decaying noise burst. */
  gun(pan: number, volume: number): void {
    if (!this.enabled) return;
    try {
      const ctx = (this.context ??= new AudioContext());
      void ctx.resume();
      const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.22), ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / data.length, 4);
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 2400;
      const gain = ctx.createGain();
      gain.gain.value = 0.45 * volume;
      const panner = ctx.createStereoPanner();
      panner.pan.value = pan;
      src.connect(filter).connect(gain).connect(panner).connect(ctx.destination);
      src.start();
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
