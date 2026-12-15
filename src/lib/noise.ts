// Необязательное воспроизведение шума на телефоне через Web Audio (без файлов и сети).
// Настоящая кровать играет звук своими колонками - это только для наглядности.
import type { Track } from '../emulator/protocol';

let ctx: AudioContext | null = null;
let src: AudioBufferSourceNode | null = null;
let gain: GainNode | null = null;
let current: Track | null = null;

function buffer(ac: AudioContext, track: Track): AudioBuffer {
  const len = ac.sampleRate * 4;
  const buf = ac.createBuffer(1, len, ac.sampleRate);
  const d = buf.getChannelData(0);
  let b0 = 0, b1 = 0, b2 = 0, last = 0;
  for (let i = 0; i < len; i++) {
    const w = Math.random() * 2 - 1;
    if (track === 'white') d[i] = w * 0.35;
    else if (track === 'pink') {
      b0 = 0.99765 * b0 + w * 0.099046;
      b1 = 0.963 * b1 + w * 0.2965164;
      b2 = 0.57 * b2 + w * 1.0526913;
      d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.08;
    } else {
      // «дождь» / «океан» / музыка - коричневый шум, у океана медленные «волны»
      last = (last + 0.02 * w) / 1.02;
      const wave = track === 'ocean' ? 0.55 + 0.45 * Math.sin((2 * Math.PI * i) / len) : 1;
      d[i] = last * 3.2 * wave;
    }
  }
  return buf;
}

export function playNoise(track: Track, volume: number) {
  const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!AC) return;
  ctx ??= new AC();
  void ctx.resume();
  if (!gain) {
    gain = ctx.createGain();
    gain.connect(ctx.destination);
  }
  gain.gain.value = volume / 100;
  if (current !== track || !src) {
    src?.stop();
    src = ctx.createBufferSource();
    src.buffer = buffer(ctx, track);
    src.loop = true;
    src.connect(gain);
    src.start();
    current = track;
  }
}

export function stopNoise() {
  src?.stop();
  src = null;
  current = null;
}
