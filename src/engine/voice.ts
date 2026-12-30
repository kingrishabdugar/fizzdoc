// Text to speech, page side: cuts a text into passages, hands them to voice-worker.ts and turns the sound into a file.
// Loaded only on the Text to Speech page.
import { speechThreads } from './cores';
import { LocalError } from './local';
import type { VoiceLanguage } from './voice-packs';
import type { FromVoice, ToVoice } from './voice-worker';

export interface Passage {
  text: string;
  /** Silence after it, in seconds: longer between paragraphs. */
  gap: number;
}

/** Longer passages are cut: the voices lose their way in them, and the listener waits for each to be finished. */
const LONGEST = 220;

/** A text as passages: a sentence each, with very short ones ("Dr.") kept with what follows. */
export function toPassages(text: string, language: string): Passage[] {
  const longest = /ja|ko|zh/.test(language) ? LONGEST / 2 : LONGEST;
  const passages: Passage[] = [];
  for (const paragraph of text.split(/\n+/)) {
    // Hindi and its neighbours end sentences with a danda, which browsers don't all know.
    const pieces = paragraph.split(/(?<=[।॥])/).flatMap((part) =>
      Intl.Segmenter ? Array.from(new Intl.Segmenter(language, { granularity: 'sentence' }).segment(part), ({ segment }) => segment) : part.split(/(?<=[.!?…]\s)|(?<=[。！？])/),
    );
    const sentences: string[] = [];
    let short = '';
    for (const piece of pieces) {
      short += piece;
      if (short.trim().length < 12) continue;
      sentences.push(short);
      short = '';
    }
    if (short.trim()) sentences.length && short.trim().length < 12 ? (sentences[sentences.length - 1] += short) : sentences.push(short);
    for (let sentence of sentences) {
      while (sentence.length > longest) {
        const start = sentence.slice(0, longest);
        // At the last comma or the like, else the last space, else anywhere.
        const cut = Math.max(...[...start.matchAll(/[,;:،、，；：—]\s*/g)].map((mark) => mark.index + mark[0].length), 0) || start.lastIndexOf(' ') + 1 || longest;
        passages.push({ text: sentence.slice(0, cut).trim(), gap: 0.1 });
        sentence = sentence.slice(cut);
      }
      if (sentence.trim()) passages.push({ text: sentence.trim(), gap: 0.2 });
    }
    if (passages.length) passages[passages.length - 1].gap = 0.6;
  }
  return passages.filter(({ text }) => /\p{L}|\p{N}/u.test(text));
}

/** Seconds of speech in a text, roughly. */
export const spokenTime = (letters: number, { pace }: VoiceLanguage, speed: number) => letters / pace / speed;

const SPEED = 'fizzdoc-voice-speed-';
/**
 * Seconds of work for a second of speech on this device: what it took last time, or else a careful guess from
 * the little a browser tells (graphics chip, cores and memory).
 */
export function effort({ model }: VoiceLanguage, gpu: boolean) {
  try {
    const known = Number(localStorage.getItem(SPEED + model));
    if (known > 0) return known;
  } catch {
    // storage blocked: guess
  }
  const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 4;
  const many = speechThreads() > 1;
  return (model === 'nano' ? (many ? 0.5 : 0.9) : gpu ? 0.6 : many ? 2.5 : 6) * (memory < 4 ? 2 : 1);
}

export interface SpeakOptions {
  language: VoiceLanguage;
  voice: string;
  speed: number;
  signal: AbortSignal;
  /** First-run download: bytes so far and in total. */
  onSetup(loaded: number, total: number): void;
  /** The voice is loaded. */
  onReady(): void;
  /** One passage, with the silence after it, and how long the work has taken for a second of speech so far. */
  onSound(index: number, sound: Int16Array<ArrayBuffer>, rate: number, effort: number): void;
}

/** Kept between runs, so the voice loads once. */
let worker: Worker | undefined;

/** Says every passage, in order. */
export function speak(passages: Passage[], { language, voice, speed, signal, onSetup, onReady, onSound }: SpeakOptions): Promise<void> {
  const mine = (worker ??= new Worker(new URL('./voice-worker.ts', import.meta.url), { type: 'module' }));
  let began = 0;
  let made = 0;
  return new Promise<void>((resolve, reject) => {
    signal.addEventListener('abort', () => reject(new DOMException('', 'AbortError')));
    mine.onmessage = ({ data }: MessageEvent<FromVoice>) => {
      if (data.type === 'setup') onSetup(data.loaded, data.total);
      else if (data.type === 'ready') {
        began = performance.now();
        made = 0;
        onReady();
      } else if (data.type === 'sound') {
        made += data.sound.length / data.rate;
        const pace = made ? (performance.now() - began) / 1000 / made : 1;
        // The first passage also warms the voice up, so it doesn't count for much.
        if (made > 10)
          try {
            localStorage.setItem(SPEED + language.model, pace.toFixed(2));
          } catch {
            // storage blocked: guess again next time
          }
        const sound = new Int16Array(data.sound.length + Math.round(passages[data.index].gap * data.rate));
        sound.set(data.sound);
        onSound(data.index, sound, data.rate, pace);
      } else if (data.type === 'done') resolve();
      else reject(new LocalError(data.code));
    };
    mine.onerror = () => reject(new LocalError('SETUP_FAILED'));
    mine.postMessage({ passages: passages.map(({ text }) => text), language: language.code, voice, speed } satisfies ToVoice);
  }).catch((error) => {
    // Stopped or broken: the next run starts afresh.
    mine.terminate();
    if (worker === mine) worker = undefined;
    throw error;
  });
}

/** The sound as a WAV file: 16-bit, one channel. */
export function toWav(sounds: Int16Array<ArrayBuffer>[], rate: number) {
  const size = sounds.reduce((sum, sound) => sum + sound.byteLength, 0);
  const head = new DataView(new ArrayBuffer(44));
  const text = (at: number, letters: string) => [...letters].forEach((letter, i) => head.setUint8(at + i, letter.charCodeAt(0)));
  text(0, 'RIFF');
  head.setUint32(4, 36 + size, true);
  text(8, 'WAVEfmt ');
  head.setUint32(16, 16, true);
  head.setUint16(20, 1, true);
  head.setUint16(22, 1, true);
  head.setUint32(24, rate, true);
  head.setUint32(28, rate * 2, true);
  head.setUint16(32, 2, true);
  head.setUint16(34, 16, true);
  text(36, 'data');
  head.setUint32(40, size, true);
  return new Blob([head, ...sounds], { type: 'audio/wav' });
}
