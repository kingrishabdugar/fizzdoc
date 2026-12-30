// Speech to text with TinyASR (Rust, WebAssembly), in a worker so the page stays responsive. Everything
// comes from our own origin (/speech/). The file is decoded and transcribed a little at a time, so an
// hour-long recording never sits in memory whole.
import { ALL_FORMATS, BlobSource, Conversion, Input, Output, StreamTarget, WavOutputFormat } from 'mediabunny';
import { speechThreads } from './cores';
import { lift } from './loudness';
import { DETECTOR, PACKS, SHARED, SPEECH_BASE, SPEECH_LANGUAGES, packOf, pieces, type Pack } from './speech-packs';
import type { HelperStart } from './transcribe-helper';

export interface Word {
  text: string;
  start: number;
  end: number;
  /** Follows the word before it without a space. */
  join?: boolean;
}
/** `samples` when the page had to decode the file itself (see 'decode'). `language` null: listen and pick one. */
export type ToTranscriber = { file: File; language: string | null; samples?: Float32Array };
export type FromTranscriber =
  | { type: 'setup'; loaded: number; total: number }
  | { type: 'decode' }
  | { type: 'language'; code: string }
  | { type: 'sound'; at: number; total: number; loudness: number[] }
  | { type: 'progress'; seconds: number; total: number; words: Word[] }
  | { type: 'done' }
  | { type: 'error'; code: 'SETUP_FAILED' | 'TRANSCRIBE_FAILED' | 'NO_SPACE' };

const post = (message: FromTranscriber) => (self as unknown as Worker).postMessage(message);
class NoSpace extends Error {}

const RATE = 16000; // what the engine listens at
/** Sound goes in five seconds at a time: fed in slivers, the engine misses the first words. */
const BLOCK = RATE * 5;
const CACHE = 'fizzdoc-speech-1';

// ---- One-time download -------------------------------------------------------------------------

/** Downloads the pieces that aren't on this device yet, three at a time, keeping each as it lands. */
async function fetchPacks(cache: Cache, packs: Pack[], builds: string[]) {
  const missing: string[] = [];
  for (const url of [...packs.flatMap(pieces), ...builds]) if (!(await cache.match(url))) missing.push(url);
  if (!missing.length) return;
  const total = packs.reduce((sum, pack) => sum + PACKS[pack][0], 0);
  const { quota = Infinity, usage = 0 } = (await navigator.storage?.estimate?.()) ?? {};
  if (quota - usage < total) throw new NoSpace();
  let loaded = 0;
  for (const pack of packs) loaded += PACKS[pack][0] * (1 - pieces(pack).filter((url) => missing.includes(url)).length / pieces(pack).length);
  const report = () => post({ type: 'setup', loaded: Math.min(loaded, total), total });
  report();
  const next = async () => {
    for (let url; (url = missing.shift()); ) {
      for (let attempt = 0; ; attempt++) {
        let got = 0;
        try {
          const response = await fetch(url);
          if (!response.ok || !response.body) throw new Error(`${url}: ${response.status}`);
          const chunks: Uint8Array[] = [];
          const reader = response.body.getReader();
          for (let read = await reader.read(); !read.done; read = await reader.read()) {
            chunks.push(read.value);
            got += read.value.length;
            loaded += read.value.length;
            report();
          }
          await cache.put(url, new Response(new Blob(chunks as BlobPart[])));
          break;
        } catch (error) {
          loaded -= got;
          if (attempt === 2) throw error;
          await new Promise((resolve) => setTimeout(resolve, 1000 * 3 ** attempt));
        }
      }
    }
  };
  await Promise.all([next(), next(), next()]);
}

/** A pack, joined from its pieces and unpacked. */
async function unpack(cache: Cache, pack: Pack) {
  const parts = await Promise.all(pieces(pack).map(async (url) => (await cache.match(url))!.blob()));
  return new Uint8Array(await new Response(new Blob(parts).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
}

// ---- The engine --------------------------------------------------------------------------------

let engine: any;
let memory: WebAssembly.Memory;
let helpers = 0;
const bytes = () => new Uint8Array(memory.buffer);

/** Splits one step over the helpers and this thread; returns when all of it is done. */
function parallelFor(control: Int32Array, count: number, task: number, context: number) {
  control[1] = count;
  control[4] = task;
  control[5] = context;
  Atomics.store(control, 2, 0);
  Atomics.store(control, 3, 0);
  Atomics.add(control, 0, 1);
  Atomics.notify(control, 0);
  for (let i; (i = Atomics.add(control, 2, 1)) < count; ) engine.tinyasr_web_task(task, context, i);
  for (let i = 0, done; (done = Atomics.load(control, 3)) < helpers; i++) if (i > 2000) Atomics.wait(control, 3, done, 1);
}

/** A module using one relaxed SIMD instruction: valid only where the browser has them. */
const RELAXED = new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 15, 1, 13, 0, 65, 1, 253, 15, 65, 2, 253, 15, 253, 128, 2, 11]);
const build = (threaded: boolean) => `${SPEECH_BASE}tinyasr${threaded ? '-mt' : ''}${WebAssembly.validate(RELAXED) ? '-relaxed' : ''}.wasm`;

async function startEngine(cache: Cache, count: number) {
  const module = await WebAssembly.compile(await (await cache.match(build(count > 1)))!.arrayBuffer());
  const now = () => performance.now() / 1000;
  if (count === 1) {
    engine = (await WebAssembly.instantiate(module, { env: { now } })).exports;
    memory = engine.memory;
    return;
  }
  memory = new WebAssembly.Memory({ initial: 1024, maximum: 16384, shared: true });
  const control = new Int32Array(new SharedArrayBuffer(24));
  const parallel_for = (count: number, task: number, context: number) => parallelFor(control, count, task, context);
  engine = (await WebAssembly.instantiate(module, { env: { memory, now, parallel_for } })).exports;
  const STACK = 1 << 20;
  await Promise.all(
    Array.from({ length: count - 1 }, () => {
      const helper = new Worker(new URL('./transcribe-helper.ts', import.meta.url), { type: 'module' });
      return new Promise<void>((resolve, reject) => {
        // A thread that never starts must not leave the page waiting for ever.
        setTimeout(() => reject(new Error('helper did not start')), 15_000);
        helper.onerror = reject;
        helper.onmessage = () => resolve();
        helper.postMessage({ module, memory, control, stack: engine.tinyasr_alloc(STACK) + STACK, tls: engine.tinyasr_alloc(engine.__tls_size.value) } satisfies HelperStart);
      });
    }),
  );
  helpers = count - 1;
}

function text(at: number) {
  if (!at) return null;
  const all = bytes();
  // slice(): a TextDecoder refuses shared memory.
  return new TextDecoder().decode(all.slice(at, all.indexOf(0, at)));
}
/** Lends the engine a copy of some bytes for the length of one call. */
function lend<T>(data: Uint8Array, use: (at: number, length: number) => T): T {
  const at = engine.tinyasr_alloc(data.length);
  bytes().set(data, at);
  try {
    return use(at, data.length);
  } finally {
    engine.tinyasr_dealloc(at, data.length);
  }
}
const lendText = <T>(value: string, use: (at: number) => T) => lend(new TextEncoder().encode(`${value}\0`), use);
const lendSound = <T>(sound: Float32Array, use: (at: number) => T) => lend(new Uint8Array(sound.buffer, sound.byteOffset, sound.byteLength), use);
/** For calls that return 0 on failure and write the reason into a buffer. */
const must = (call: (reason: number, size: number) => number) =>
  lend(new Uint8Array(512), (at, size) => {
    const result = call(at, size);
    if (!result) throw new Error(text(at) || 'the speech engine refused');
    return result;
  });
const shareWork = (set: (models: number, parallelFor: number, user: number, threads: number) => void, models: number) => {
  if (helpers) set(models, engine.tinyasr_web_parallel_for(), 0, helpers + 1);
};

/** Spoken Urdu and Hindi sound alike and only the script differs, so Urdu is a guess only for people who read it. */
const GUESSES = SPEECH_LANGUAGES.map(([code]) => code).filter((code) => code !== 'ur' || navigator.languages.some((lang) => lang.startsWith('ur')));

/** The language spoken in the sound; English when nobody speaks. */
async function detect(cache: Cache, sound: Float32Array) {
  const [model, vad] = await Promise.all([unpack(cache, DETECTOR), unpack(cache, 'silero_vad.onnx')]);
  const detector = lend(model, (at, size) => engine.tinylid_load(at, size));
  if (!detector) throw new Error('the language detector refused');
  lend(vad, (at, size) => engine.tinylid_set_vad(detector, at, size));
  shareWork(engine.tinylid_set_parallel_for, detector);
  const found = lendSound(sound, (at) =>
    lendText(GUESSES.join(), (codes) =>
      lend(new Uint8Array(32), (code, size) => (engine.tinylid_detect(detector, at, sound.length, codes, code, size, 0) === 1 ? text(code) : null)),
    ),
  );
  engine.tinylid_free(detector);
  return found || 'en';
}

// ---- The recording -----------------------------------------------------------------------------

/** Hands over the file's sound as 16 kHz mono, a little at a time, waiting for each bit to be used. False: this browser can't decode it here. */
async function listen(file: File, samples: Float32Array | undefined, start: (total: number) => Promise<void>, use: (sound: Float32Array) => Promise<void>) {
  if (samples) {
    await start(samples.length / RATE);
    for (let at = 0; at < samples.length; at += BLOCK) await use(samples.subarray(at, at + BLOCK));
    return true;
  }
  const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
  try {
    const track = await input.getPrimaryAudioTrack().catch(() => null);
    if (!track || !(await track.canDecode())) return false;
    await start(await track.computeDuration());
    // Mediabunny resamples and writes a WAV; the writer passes its samples on instead of storing them.
    let header = Infinity;
    const block = new Uint8Array(BLOCK * 4);
    let filled = 0;
    const write = async ({ data, position }: { data: Uint8Array; position: number }) => {
      const fresh = data.subarray(Math.min(data.length, Math.max(0, header - position)));
      for (let at = 0; at < fresh.length; ) {
        const part = fresh.subarray(at, at + block.length - filled);
        block.set(part, filled);
        at += part.length;
        filled += part.length;
        if (filled < block.length) return;
        await use(new Float32Array(block.buffer));
        filled = 0;
      }
    };
    const conversion = await Conversion.init({
      input,
      output: new Output({
        format: new WavOutputFormat({ appendOnly: true, onHeader: (data, position) => void (header = position + data.length) }),
        target: new StreamTarget(new WritableStream({ write })),
      }),
      tracks: 'primary',
      video: { discard: true },
      audio: { codec: 'pcm-f32', numberOfChannels: 1, sampleRate: RATE, forceTranscode: true },
      showWarnings: false,
    });
    if (!conversion.isValid) return false;
    await conversion.execute();
    if (filled >= 4) await use(new Float32Array(block.buffer, 0, filled >> 2));
    return true;
  } finally {
    input.dispose();
  }
}

self.onmessage = async ({ data: { file, language, samples } }: MessageEvent<ToTranscriber>) => {
  let ready = false;
  try {
    const cache = await caches.open(CACHE);
    void caches.delete('fizzdoc-whisper-1'); // the model this page used before

    let total = 0;
    let recording = 0;
    const begin = async (code: string) => {
      const pack = packOf(code)!;
      await fetchPacks(cache, [...SHARED, pack], []);
      const [model, vad, paragraphs] = await Promise.all([pack, ...SHARED].map((name) => unpack(cache, name)));
      const models = must((reason, size) => lend(model, (at, length) => lend(vad, (vadAt, vadLength) => engine.tinyasr_load(at, length, vadAt, vadLength, reason, size))));
      lend(paragraphs, (at, length) => engine.tinyasr_set_para(models, at, length, 0, 0));
      shareWork(engine.tinyasr_set_parallel_for, models);
      recording = must((reason, size) => lendText(code, (at) => engine.tinyasr_file_new(models, at, 1, reason, size)));
      ready = true;
      post({ type: 'progress', seconds: 0, total, words: [] });
    };
    const drain = () => {
      for (let json; (json = text(engine.tinyasr_file_next(recording))); )
        post({ type: 'progress', seconds: Math.min(total, engine.tinyasr_file_position(recording)), total, words: JSON.parse(json) });
    };
    let pushed = 0;
    let gain = 1;
    const push = (sound: Float32Array) => {
      const loudness: number[] = [];
      for (let at = 0; at < sound.length; at += RATE / 2) loudness.push(sound.subarray(at, at + RATE / 2).reduce((top, value) => Math.max(top, Math.abs(value)), 0));
      post({ type: 'sound', at: pushed / RATE, total, loudness });
      pushed += sound.length;
      const louder = lift(sound, loudness, RATE / 2, gain);
      gain = louder.gain;
      lendSound(louder.lifted, (at) => engine.tinyasr_file_push(recording, at, sound.length));
      drain();
    };

    const start = async (seconds: number) => {
      total = seconds;
      const count = speechThreads();
      await fetchPacks(cache, [...SHARED, language ? packOf(language)! : DETECTOR], [build(count > 1)]);
      await startEngine(cache, count).catch(async (error) => {
        if (count === 1) throw error;
        console.warn('speech: carrying on with one thread', error);
        await fetchPacks(cache, SHARED, [build(false)]);
        await startEngine(cache, 1);
      });
      if (language) await begin(language);
    };

    // With no language given, the first minute is kept until the detector has heard it.
    let kept = language ? null : new Float32Array(60 * RATE);
    let filled = 0;
    const settle = async () => {
      const heard = kept!.subarray(0, filled);
      kept = null;
      const code = await detect(cache, heard);
      post({ type: 'language', code });
      await begin(code);
      for (let at = 0; at < heard.length; at += BLOCK) push(heard.subarray(at, at + BLOCK));
    };
    const heard = await listen(file, samples, start, async (sound) => {
      if (!kept) return push(sound);
      const fits = sound.subarray(0, kept.length - filled);
      kept.set(fits, filled);
      filled += fits.length;
      if (filled < kept.length) return;
      await settle();
      if (fits.length < sound.length) push(sound.subarray(fits.length));
    });
    if (!heard) return post({ type: 'decode' });
    if (kept) await settle();
    engine.tinyasr_file_finish(recording);
    drain();
    post({ type: 'done' });
  } catch (error) {
    console.error(error);
    const full = error instanceof NoSpace || (error as Error)?.name === 'QuotaExceededError';
    post({ type: 'error', code: full ? 'NO_SPACE' : ready ? 'TRANSCRIBE_FAILED' : 'SETUP_FAILED' });
  }
};
