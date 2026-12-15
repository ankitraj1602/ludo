// Sound effects synthesised with WebAudio - no audio files to download.

let ctx: AudioContext | null = null;
let muted = false;
try {
  muted = localStorage.getItem('ludo.muted') === '1';
} catch {
  /* storage unavailable */
}

function audio(): AudioContext | null {
  if (muted) return null;
  try {
    ctx ??= new AudioContext();
    if (ctx.state === 'suspended') void ctx.resume();
    return ctx.state === 'running' ? ctx : null;
  } catch {
    return null;
  }
}

function tone(freq: number, dur: number, type: OscillatorType = 'sine', gain = 0.08, delay = 0, slideTo?: number): void {
  const ac = audio();
  if (!ac) return;
  const t = ac.currentTime + delay;
  const osc = ac.createOscillator();
  const amp = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  amp.gain.setValueAtTime(gain, t);
  amp.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(amp).connect(ac.destination);
  osc.start(t);
  osc.stop(t + dur + 0.02);
}

function noise(dur: number, gain = 0.06, delay = 0): void {
  const ac = audio();
  if (!ac) return;
  const buffer = ac.createBuffer(1, Math.ceil(ac.sampleRate * dur), ac.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
  const src = ac.createBufferSource();
  const amp = ac.createGain();
  const filter = ac.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = 1800;
  amp.gain.value = gain;
  src.buffer = buffer;
  src.connect(filter).connect(amp).connect(ac.destination);
  src.start(ac.currentTime + delay);
}

export const sfx = {
  tick: (step = 0) => tone(520 + (step % 8) * 28, 0.06, 'triangle', 0.05),
  roll: () => {
    for (const d of [0, 0.09, 0.2, 0.33]) noise(0.07, 0.07, d);
  },
  land: (value: number) => tone(value === 6 ? 880 : 300 + value * 40, 0.14, 'sine', 0.07),
  capture: () => {
    tone(520, 0.3, 'sawtooth', 0.06, 0, 90);
    noise(0.18, 0.08);
  },
  /** A piece is lifted to the middle of the board, */
  rise: () => tone(330, 0.46, 'sine', 0.06, 0, 1050),
  /** and is home: a rising chord, with a shimmer over it. */
  home: () => {
    for (const [i, f] of [523, 659, 784, 1047].entries()) tone(f, 0.5 - i * 0.05, 'triangle', 0.07, i * 0.08);
    for (const [i, f] of [2093, 2637, 3136, 2637].entries()) tone(f, 0.22, 'sine', 0.025, 0.34 + i * 0.07);
  },
  power: () => tone(400, 0.25, 'square', 0.04, 0, 1200),
  /** Up a ladder: quick steps rising. */
  ladder: () => {
    for (const [i, f] of [392, 494, 587, 698, 784].entries()) tone(f, 0.1, 'triangle', 0.06, i * 0.1);
  },
  /** Down a snake: one long slide. */
  snake: () => {
    tone(640, 0.7, 'sawtooth', 0.05, 0, 110);
    noise(0.25, 0.04, 0.08);
  },
  win: () => {
    for (const [i, f] of [523, 659, 784, 1047, 784, 1047, 1319].entries()) tone(f, 0.28, 'triangle', 0.08, i * 0.13);
  },
  click: () => tone(700, 0.04, 'sine', 0.04),
  isMuted: () => muted,
  setMuted(value: boolean) {
    muted = value;
    try {
      localStorage.setItem('ludo.muted', value ? '1' : '0');
    } catch {
      /* storage unavailable */
    }
  },
};
