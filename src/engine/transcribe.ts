// Audio or video to text and subtitles, on this device: transcribe-worker.ts listens, and this turns its
// timed words into a transcript. Loaded only on the Audio to Text pages.
import { LocalError, type Output } from './local';
import type { FromTranscriber, ToTranscriber, Word } from './transcribe-worker';

export type CaptionFormat = 'txt' | 'srt' | 'vtt';
export interface Cue {
  start: number;
  end: number;
  text: string;
}

const RATE = 16000; // what the engine listens at

/** The whole file as 16 kHz mono, decoded by the page: for browsers whose workers can't decode audio (older Safari). */
async function decodeAudio(file: File): Promise<Float32Array> {
  const context = new OfflineAudioContext(1, 1, RATE);
  let decoded: AudioBuffer;
  try {
    decoded = await context.decodeAudioData(await file.arrayBuffer());
  } catch {
    throw new LocalError('NO_AUDIO_TRACK');
  }
  const mono = decoded.getChannelData(0).slice();
  for (let c = 1; c < decoded.numberOfChannels; c++) decoded.getChannelData(c).forEach((value, i) => (mono[i] += value));
  return mono.map((value) => value / decoded.numberOfChannels);
}

const pad = (n: number, width = 2) => String(n).padStart(width, '0');
/** 3725.5 → "01:02:05,500" (SRT) or "01:02:05.500" (VTT). */
export function stamp(seconds: number, separator: ',' | '.') {
  const ms = Math.round(Math.max(0, seconds) * 1000);
  return `${pad(Math.floor(ms / 3_600_000))}:${pad(Math.floor(ms / 60_000) % 60)}:${pad(Math.floor(ms / 1000) % 60)}${separator}${pad(ms % 1000, 3)}`;
}

/** The words as running text, with the engine's own paragraphs. */
export const joinWords = (words: Word[]) => words.reduce((text, word) => text + (word.join || !text || text.endsWith('\n') ? '' : ' ') + word.text, '').trim();

/** Words in a text of any language, also those written without spaces. Older browsers can't tell these apart. */
const segments = (text: string) => ('Segmenter' in Intl ? [...new Intl.Segmenter(undefined, { granularity: 'word' }).segment(text)] : undefined);

/** Japanese comes as one long "word" for each stretch of speech: cut where its words end, with the time shared out by length. */
export function cut(word: Word): Word[] {
  if (word.text.length < 20 || !/[\u3040-\u30ff\u3400-\u9fff]/.test(word.text)) return [word];
  const each = (word.end - word.start) / word.text.length;
  const out: Word[] = [];
  for (const { segment, index, isWordLike } of segments(word.text) ?? []) {
    const end = word.start + each * (index + segment.length);
    const last = out.at(-1);
    // A full stop or comma stays with the word before it.
    if (last && !isWordLike) Object.assign(last, { text: last.text + segment, end });
    else out.push({ text: segment, start: word.start + each * index, end, join: index > 0 || word.join });
  }
  return out.length ? out : [word];
}

/** Caption-sized pieces: at most two short lines or six seconds, ending at a sentence or a pause where there is one. */
export function toCues(words: Word[]): Cue[] {
  const lines: Word[][] = [];
  let line: Word[] = [];
  const textOf = (some: Word[]) => joinWords(some).replace(/\s+/g, ' ');
  // Chinese, Japanese and Korean letters are twice as wide.
  const width = (some: Word[]) => textOf(some).length + (textOf(some).match(/[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/g)?.length ?? 0);
  const lasts = (some: Word[]) => some.at(-1)!.end - some[0].start;
  const fits = (some: Word[]) => width(some) <= 80 && lasts(some) <= 6;
  const ends = (word: Word) => /[.!?…。！？।۔]["'”’»)]?$/.test(word.text);
  for (const word of words.flatMap(cut)) {
    if (!word.text.trim()) continue; // a paragraph break
    if (line.length && (!fits([...line, word]) || word.start - line.at(-1)!.end > 1)) {
      lines.push(line);
      line = [];
    }
    line.push(word);
    if (ends(word) && lasts(line) > 1) {
      lines.push(line);
      line = [];
    }
  }
  if (line.length) lines.push(line);
  // The last word of a long sentence would flash by alone: share the two captions out evenly instead.
  for (let i = 1; i < lines.length; i++) {
    const [before, rest] = [lines[i - 1], lines[i]];
    if (lasts(rest) >= 1 || ends(before.at(-1)!) || rest[0].start - before.at(-1)!.end > 0.3) continue;
    const both = [...before, ...rest];
    const middle = both[0].start + lasts(both) / 2;
    const at = both.findIndex((word) => word.end > middle);
    if (at > 0 && fits(both.slice(at))) lines.splice(i - 1, 2, both.slice(0, at), both.slice(at));
  }
  return lines.map((each) => ({ start: each[0].start, end: each.at(-1)!.end, text: textOf(each) }));
}

/** Numbered SRT or WebVTT from timed pieces. */
export function captions(cues: Cue[], format: 'srt' | 'vtt') {
  const separator = format === 'srt' ? ',' : '.';
  const blocks = cues.map((cue, i) => `${format === 'srt' ? `${i + 1}\n` : ''}${stamp(cue.start, separator)} --> ${stamp(cue.end, separator)}\n${cue.text}`);
  return `${format === 'vtt' ? 'WEBVTT\n\n' : ''}${blocks.join('\n\n')}\n`;
}

/** Seconds of work left, from how fast this device has been so far; undefined until there is enough to go by. */
export function timeLeft(elapsed: number, done: number, total: number) {
  return elapsed < 2 || done <= 0 ? undefined : (elapsed / done) * Math.max(0, total - done);
}

export interface HearOptions {
  /** A code from SPEECH_LANGUAGES; null detects it. */
  language: string | null;
  signal: AbortSignal;
  /** First-run download of the language: bytes so far and in total. */
  onSetup(loaded: number, total: number): void;
  onLanguage(code: string): void;
  /** How loud each half second is (0 to 1), starting `at` seconds into the recording. */
  onSound(at: number, total: number, loudness: number[]): void;
  /** Seconds of the recording done, its length, all the words so far, and the seconds of work left once that can be told. */
  onProgress(done: number, total: number, words: Word[], left?: number): void;
}

/** The transcript or subtitles as a file. */
export function write(file: File, words: Word[], format: CaptionFormat): Output {
  const text = format === 'txt' ? `${joinWords(words)}\n` : captions(toCues(words), format);
  const type = { txt: 'text/plain', srt: 'application/x-subrip', vtt: 'text/vtt' }[format];
  const count = segments(joinWords(words))?.filter(({ isWordLike }) => isWordLike).length ?? words.filter((word) => word.text.trim() && !word.join).length;
  return {
    blob: new Blob([text], { type: `${type};charset=utf-8` }),
    name: `${file.name.replace(/\.[^.]+$/, '') || 'transcript'}.${format}`,
    summary: `${format.toUpperCase()} · ${count} words`,
  };
}

/** Every word in the file, with its time. */
export function hear(file: File, options: HearOptions, samples?: Float32Array): Promise<Word[]> {
  const worker = new Worker(new URL('./transcribe-worker.ts', import.meta.url), { type: 'module' });
  const words: Word[] = [];
  let began = 0;
  return new Promise<Word[]>((resolve, reject) => {
    options.signal.addEventListener('abort', () => reject(new DOMException('', 'AbortError')));
    worker.onmessage = ({ data }: MessageEvent<FromTranscriber>) => {
      if (data.type === 'setup') options.onSetup(data.loaded, data.total);
      else if (data.type === 'language') options.onLanguage(data.code);
      else if (data.type === 'sound') options.onSound(data.at, data.total, data.loudness);
      else if (data.type === 'progress') {
        began ||= performance.now();
        words.push(...data.words);
        options.onProgress(data.seconds, data.total, words, timeLeft((performance.now() - began) / 1000, data.seconds, data.total));
      } else if (data.type === 'done') words.length ? resolve(words) : reject(new LocalError('NO_SPEECH'));
      else if (data.type === 'decode' && !samples) decodeAudio(file).then((sound) => hear(file, options, sound)).then(resolve, reject);
      else reject(new LocalError(data.type === 'error' ? data.code : 'NO_AUDIO_TRACK'));
    };
    worker.onerror = () => reject(new LocalError('SETUP_FAILED'));
    worker.postMessage({ file, language: options.language, samples } satisfies ToTranscriber, samples ? [samples.buffer] : []);
  }).finally(() => worker.terminate());
}
