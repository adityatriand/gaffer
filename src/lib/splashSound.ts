// Splash sound synthesised with Web Audio, so the app ships no audio files: a crowd swell and a referee whistle.
export function playSplashSound(whistleAt: number, crowdAt: number): void {
  const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return;
  const ctx = new Ctx();
  void ctx.resume();
  const now = ctx.currentTime;
  crowd(ctx, now + crowdAt);
  whistle(ctx, now + whistleAt);
  window.setTimeout(() => void ctx.close(), (whistleAt + 3) * 1000);
}

// Band-passed noise rising and falling, like a stadium murmur swelling.
function crowd(ctx: AudioContext, start: number) {
  const length = 2.2;
  const buffer = ctx.createBuffer(1, ctx.sampleRate * length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  let last = 0;
  for (let i = 0; i < data.length; i++) {
    last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; // brown-ish noise: rumble, not hiss
    data[i] = last * 3.5;
  }
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  const band = ctx.createBiquadFilter();
  band.type = "bandpass";
  band.frequency.value = 700;
  band.Q.value = 0.6;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0, start);
  gain.gain.linearRampToValueAtTime(0.32, start + 1.1);
  gain.gain.linearRampToValueAtTime(0, start + length);
  source.connect(band).connect(gain).connect(ctx.destination);
  source.start(start);
  source.stop(start + length);
}

// A pea whistle: two close tones with a fast warble from the pea, one short blast then one long.
function whistle(ctx: AudioContext, start: number) {
  for (const [offset, length] of [[0, 0.16], [0.24, 0.55]] as const) {
    const t = start + offset;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(0.16, t + 0.02);
    gain.gain.setValueAtTime(0.16, t + length - 0.05);
    gain.gain.linearRampToValueAtTime(0, t + length);
    gain.connect(ctx.destination);
    for (const freq of [2750, 3080]) {
      const tone = ctx.createOscillator();
      tone.type = "triangle";
      tone.frequency.value = freq;
      const warble = ctx.createOscillator();
      warble.frequency.value = 34;
      const depth = ctx.createGain();
      depth.gain.value = 90;
      warble.connect(depth).connect(tone.frequency);
      tone.connect(gain);
      tone.start(t);
      warble.start(t);
      tone.stop(t + length);
      warble.stop(t + length);
    }
  }
}
