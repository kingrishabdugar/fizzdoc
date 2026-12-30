// Text to speech, in a worker so the page stays responsive. uccharan works out how the words are pronounced and
// ONNX Runtime runs the voice, one passage at a time. Everything comes from our own origin.
import { unzipSync } from 'fflate';
import type * as Ort from 'onnxruntime-web';
import { init, normalize, phonemize } from 'uccharan';
import { hasGpu, loader, speechThreads } from './cores';
import { joined, outOfSpace, SPEECH_CACHE, store } from './stored';
import { VOICE_BASE, VOICE_LANGUAGES, voiceFiles, voiceUrls, type VoiceLanguage } from './voice-packs';

export type ToVoice = { passages: string[]; language: string; voice: string; speed: number };
export type FromVoice =
  | { type: 'setup'; loaded: number; total: number }
  /** The voice is loaded and starts working; `gpu`: on the graphics chip. */
  | { type: 'ready'; gpu: boolean }
  | { type: 'sound'; index: number; sound: Int16Array; rate: number }
  | { type: 'done' }
  | { type: 'error'; code: 'SETUP_FAILED' | 'VOICE_FAILED' | 'NO_SPACE' };

const post = (message: FromVoice, transfer: Transferable[] = []) => (self as unknown as Worker).postMessage(message, transfer);

// ---- Setting up --------------------------------------------------------------------------------

// uccharan fetches its data by itself: hand it the stored copy.
const online = self.fetch;
self.fetch = async (input, options) => (await caches.match(input as string, { cacheName: SPEECH_CACHE })) ?? online(input, options);

/** ONNX Runtime's files, kept per version: the graphics-chip build comes in parts (see background-assets.ts), the other whole. */
async function runtime(gpu: boolean, version: string): Promise<[url: string, bytes: number][]> {
  if (!gpu) return [[`/whisper/ort/ort-wasm-simd-threaded.wasm?v=${version}`, 14_264_838]];
  const { files } = await (await fetch('/bg/ort/manifest.json')).json();
  const [{ size, parts }] = files as { size: number; parts: string[] }[];
  return parts.map((part) => [`/bg/ort/${part}?v=${version}`, size / parts.length]);
}

interface Engine {
  language: VoiceLanguage;
  gpu: boolean;
  ort: typeof Ort;
  session: Ort.InferenceSession;
  /** What each voice sounds like, by the length of the passage (Kitten), or the letters' numbers (Rasa). */
  styles: Record<string, Float32Array>;
  tokens: Map<string, number>;
}

const text = async (cache: Cache, file: string) => (await cache.match(VOICE_BASE + file))!;

async function start(language: VoiceLanguage, gpu: boolean): Promise<Engine> {
  const cache = await caches.open(SPEECH_CACHE);
  const ort: typeof Ort = gpu ? await import('ort-webgpu') : await import('onnxruntime-web/wasm');
  const files = voiceFiles(language);
  const engine = await runtime(gpu, ort.env.versions.common);
  await store(cache, [...files.flatMap(voiceUrls), ...engine], (loaded, total) => post({ type: 'setup', loaded, total }));
  await init({ dataBaseUrl: new URL(VOICE_BASE, self.location.origin).href });

  const base = gpu ? '/bg/ort/ort-wasm-simd-threaded.asyncify.mjs' : '/whisper/ort/ort-wasm-simd-threaded.mjs';
  // Handed over directly: its own loader would import it from a blob: URL, which the page's CSP rightly refuses.
  ort.env.wasm.wasmBinary = await (await joined(cache, engine.map(([url]) => url))).arrayBuffer();
  ort.env.wasm.wasmPaths = loader(self.location.origin + base);
  ort.env.wasm.numThreads = speechThreads();
  const model = new Uint8Array(await (await joined(cache, voiceUrls(files[0]).map(([url]) => url))).arrayBuffer());
  const session = await ort.InferenceSession.create(model, { executionProviders: gpu ? ['webgpu', 'wasm'] : ['wasm'], logSeverityLevel: 3 });

  const styles: Engine['styles'] = {};
  const tokens = new Map<string, number>();
  if (language.model === 'rasa') {
    for (const line of (await (await text(cache, files[1])).text()).split('\n')) {
      const at = line.lastIndexOf(' ');
      if (at >= 0) tokens.set(line.slice(0, at) || ' ', Number(line.slice(at + 1)));
    }
  } else {
    [...SOUNDS].forEach((sound, i) => sound !== '_' && tokens.set(sound, i));
    // NumPy's own format: a short header, then the numbers.
    for (const [name, npy] of Object.entries(unzipSync(new Uint8Array(await (await text(cache, files[1])).arrayBuffer())))) {
      const header = 10 + npy[8] + npy[9] * 256;
      styles[name.replace('.npy', '')] = new Float32Array(npy.slice(header).buffer);
    }
  }
  return { language, gpu, ort, session, styles, tokens };
}

// ---- Words to sounds ---------------------------------------------------------------------------

/** The sounds of speech Kitten knows: a symbol's place here is its number. "_" marks numbers it doesn't use. */
const SOUNDS = '_;:,.!?ʕħ—…"()“” \u0303ʣʥʦʨᵝꭧAIˤʑʏʉ_O_Q_ST__W_Yᵊabcdef_hijklmnopqrstuvwxyzɑɐɒæ__βɔɕç_ɖðʤə_ɚɛɜ__ɟ_ɡ______ɥ_ɨɪʝ______ɯɰŋɳɲɴø_ɸθœ__ɹ_ɾɻ_ʁɽʂʃʈʧ_ʊʋ_ʌɣɤ_χʎ___ʒʔ_______ˈˌː___ʰ_ʲ____↓_→↗↘___ᵻ';
/** The most sounds in one go. */
const MOST = 480;
/** Symbols uccharan writes one way and Kitten learned another way. */
const SAME: [RegExp, string][] = [
  [/\u202f/g, ' '],
  [/[ɭɫ]/g, 'l'],
  [/ɵ/g, 'ø'],
  [/ε/g, 'ɛ'],
  [/g/g, 'ɡ'],
  [/[()]/g, ','],
];
const KOREAN: [RegExp, string][] = [
  [/dʒ/g, 'ʤ'],
  [/tʃ/g, 'ʧ'],
  [/dz/g, 'ʣ'],
  [/ts/g, 'ʦ'],
  [/tɕ/g, 'ʨ'],
  [/dʑ/g, 'ʥ'],
];

async function kitten({ language, ort, session, styles, tokens }: Engine, passage: string, voice: string, speed: number) {
  const korean = language.code === 'ko';
  let sounds = await phonemize(passage, { lang: language.reads![0], profile: korean ? 'espeak-ipa' : 'kokoro' });
  for (const [from, to] of [...(korean ? KOREAN : []), ...SAME]) sounds = sounds.replace(from, to);
  const ids = [...sounds].flatMap((sound) => tokens.get(sound) ?? []);
  const space = tokens.get(' ')!;
  const said: Float32Array[] = [];
  while (ids.length) {
    const cut = ids.length > MOST ? ids.lastIndexOf(space, MOST) : -1;
    const input = [0, ...ids.splice(0, cut > 0 ? cut : MOST), 10, 0];
    const row = Math.min(input.length - 1, 509) * 256;
    const [sound, lengths] = await run(session, {
      input_ids: new ort.Tensor('int64', BigInt64Array.from(input, BigInt), [1, input.length]),
      style: new ort.Tensor('float32', styles[voice].slice(row, row + 256), [1, 256]),
      speed: new ort.Tensor('float32', Float32Array.of(speed), [1]),
    });
    // Leaves out the silence the voice puts around every passage.
    const parts = Array.from(lengths as ArrayLike<number | bigint>, Number);
    const step = Math.round(sound.length / parts.reduce((sum, part) => sum + part, 0));
    said.push(sound.slice(Math.max(0, parts[0] - 1) * step, sound.length - Math.max(0, parts.at(-1)! - 1) * step));
  }
  return said;
}

async function rasa({ language, ort, session, tokens }: Engine, passage: string, voice: string, speed: number) {
  const words = await normalize(passage, { lang: language.code, latin: 'transliterate' });
  const ids = [0];
  for (const letter of words.text.replace(/[।.?!\s]+$/, '')) if (tokens.has(letter)) ids.push(tokens.get(letter)!, 0);
  if (ids.length === 1) return [];
  const whole = (value: number) => new ort.Tensor('int64', BigInt64Array.of(BigInt(value)), [1]);
  const real = (value: number) => new ort.Tensor('float32', Float32Array.of(value), [1]);
  const [sound] = await run(session, {
    x: new ort.Tensor('int64', BigInt64Array.from(ids, BigInt), [1, ids.length]),
    x_length: whole(ids.length),
    noise_scale: real(0.667),
    length_scale: real(1 / speed),
    noise_scale_w: real(0.8),
    sid: whole(Number(voice)),
    emotion_id: whole(0),
  });
  return [sound];
}

async function run(session: Ort.InferenceSession, feeds: Record<string, Ort.Tensor>) {
  const results = await session.run(feeds);
  const data = await Promise.all(session.outputNames.map((name) => results[name].getData()));
  Object.values(results).forEach((tensor) => tensor.dispose());
  return data as Float32Array[];
}

/** 16-bit sound with soft edges, so passages join without a click. Null when it is empty or broken. */
function finish(said: Float32Array[]) {
  const sound = new Int16Array(said.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  let top = 0;
  for (const part of said) {
    const edge = Math.min(120, part.length >> 3) || 1;
    for (let i = 0; i < part.length; i++) {
      const value = part[i] * Math.min(1, i / edge, (part.length - 1 - i) / edge);
      if (Number.isNaN(value)) return null;
      top = Math.max(top, Math.abs(value));
      sound[at++] = Math.max(-1, Math.min(1, value)) * 32767;
    }
  }
  return top > 0.005 ? sound : null;
}

let engine: Engine | undefined;

self.onmessage = async ({ data: { passages, language: code, voice, speed } }: MessageEvent<ToVoice>) => {
  let ready = false;
  const language = VOICE_LANGUAGES.find((one) => one.code === code)!;
  const speak = async (passage: string) => finish(await (language.model === 'rasa' ? rasa : kitten)(engine!, passage, voice, speed));
  // The small model keeps ahead of the listener on any processor; the bigger two are several times faster on a graphics chip.
  const open = async (gpu: boolean) => {
    ready = false;
    await engine?.session.release();
    engine = undefined;
    engine = await start(language, gpu);
    ready = true;
    post({ type: 'ready', gpu });
  };
  try {
    if (engine?.language !== language) {
      const gpu = language.model !== 'nano' && (await hasGpu());
      await open(gpu).catch((error) => {
        if (!gpu || outOfSpace(error)) throw error;
        console.warn('voice: carrying on without the graphics chip', error);
        return open(false);
      });
    } else {
      ready = true;
      post({ type: 'ready', gpu: engine.gpu });
    }
    for (const [index, passage] of passages.entries()) {
      let sound = await speak(passage).catch((error) => {
        if (!engine!.gpu) throw error;
        console.warn('voice: the graphics chip gave up', error);
        return null;
      });
      // Some graphics chips return silence or nonsense: the processor does it then. A lone "…" is silent anywhere.
      if (!sound && engine!.gpu && /\p{L}|\p{N}/u.test(passage)) {
        await open(false);
        sound = await speak(passage);
      }
      sound ??= new Int16Array(0);
      post({ type: 'sound', index, sound, rate: language.model === 'rasa' ? 22050 : 24000 }, [sound.buffer]);
    }
    post({ type: 'done' });
  } catch (error) {
    console.error(error);
    post({ type: 'error', code: outOfSpace(error) ? 'NO_SPACE' : ready ? 'VOICE_FAILED' : 'SETUP_FAILED' });
  }
};
