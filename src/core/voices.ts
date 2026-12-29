/** Original undead voices synthesized with Web Audio: a rough "throat" pushed through vowel filters. */
export type Voice = 'moan' | 'attack' | 'death' | 'roar' | 'shriek';

const SHAPE: Record<Voice, { seconds: number; from: number; to: number; formants: [number, number]; volume: number }> = {
  moan: { seconds: 1.5, from: 95, to: 68, formants: [420, 900], volume: 0.5 },
  attack: { seconds: 0.55, from: 130, to: 210, formants: [750, 1500], volume: 0.75 },
  death: { seconds: 1.1, from: 160, to: 42, formants: [600, 1050], volume: 0.7 },
  // Boss: a long, deep roar that breaks into a growl.
  roar: { seconds: 2.4, from: 58, to: 36, formants: [280, 620], volume: 0.95 },
  // Runner: a high, cutting shriek.
  shriek: { seconds: 0.9, from: 420, to: 260, formants: [1800, 3100], volume: 0.7 },
};

let noise: AudioBuffer | null = null;

export function playVoice(ctx: AudioContext, kind: Voice, volume: number, pan: number, pitch: number): void {
  const v = SHAPE[kind];
  const now = ctx.currentTime;
  const end = now + v.seconds * (0.85 + Math.random() * 0.4);

  const out = ctx.createGain();
  out.gain.setValueAtTime(0.001, now);
  out.gain.exponentialRampToValueAtTime(Math.max(0.002, v.volume * volume), now + 0.08);
  out.gain.exponentialRampToValueAtTime(0.001, end);
  const panner = ctx.createStereoPanner();
  panner.pan.value = pan;
  out.connect(panner).connect(ctx.destination);

  const throat = v.formants.map((frequency) => {
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(frequency * pitch, now);
    filter.frequency.linearRampToValueAtTime(frequency * pitch * (0.7 + Math.random() * 0.6), end);
    filter.Q.value = 5;
    filter.connect(out);
    return filter;
  });

  // Vocal cords: a sawtooth that wobbles irregularly.
  const cords = ctx.createOscillator();
  cords.type = 'sawtooth';
  cords.frequency.setValueAtTime(v.from * pitch, now);
  cords.frequency.exponentialRampToValueAtTime(v.to * pitch, end);
  const wobble = ctx.createOscillator();
  wobble.frequency.value = 17 + Math.random() * 14;
  const depth = ctx.createGain();
  depth.gain.value = v.from * 0.16;
  wobble.connect(depth).connect(cords.frequency);

  // Wet breath on top.
  if (!noise || noise.sampleRate !== ctx.sampleRate) {
    noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (Math.random() < 0.3 ? 1 : 0.25);
  }
  const breath = ctx.createBufferSource();
  breath.buffer = noise;
  const breathGain = ctx.createGain();
  breathGain.gain.value = 0.35;
  breath.connect(breathGain);

  for (const filter of throat) {
    cords.connect(filter);
    breathGain.connect(filter);
  }
  for (const source of [cords, wobble, breath]) {
    source.start(now);
    source.stop(end);
  }
}
