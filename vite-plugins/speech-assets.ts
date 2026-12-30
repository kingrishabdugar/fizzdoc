// Downloads TinyASR's language packs and WebAssembly builds from a pinned commit, checks each against
// its SHA-256, and publishes them under /speech/ in pieces. They are not in the repo: together they are
// about half a gigabyte. Cloudflare Pages and the Docker image build with every language; elsewhere the
// build takes English alone, unless SPEECH_PACKS says otherwise ("all", or names such as "en-ru-uk,hi-mr-ur").
// The same goes for the voices of Text to Speech (src/engine/voice-packs.ts): every language, or English alone.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Plugin } from 'vite';
import { MINI_FIX, VOICE_BASE, VOICE_FILES } from '../src/engine/voice-packs.ts';
import { DETECTOR, PACKS, PIECE, SHARED, SPEECH_BASE, TINYASR, type Pack } from '../src/engine/speech-packs.ts';

const CACHE = 'node_modules/.cache/fizzdoc-speech';
/** TinyASR's four builds: with or without threads, with or without relaxed SIMD. */
const BUILDS: Record<string, string> = {
  'tinyasr.wasm': 'feaf674f85b66ff80243397f3c10f103d5eef92ffae277490601ea45af2eb0e7',
  'tinyasr-relaxed.wasm': '02f5b68c069a71596817992adfdfeb1657e979b39fdb9463c48ecbef7acf1e1d',
  'tinyasr-mt.wasm': '80207fee72bef4b7302531f47707c33529e33c2d49f2e6cb9b9f227e8c91676e',
  'tinyasr-mt-relaxed.wasm': 'a129bb4e1eb5beabd3bdf544fc0491c7d3231d2f01aad5d1273eeb960dc4923f',
};

/** A file, downloaded once and kept under its checksum. */
async function download(url: string, sha256: string) {
  const cached = join(CACHE, sha256);
  for (let attempt = 0; !existsSync(cached); attempt++) {
    try {
      const response = await fetch(url);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const bytes = new Uint8Array(await response.arrayBuffer());
      if (createHash('sha256').update(bytes).digest('hex') !== sha256) throw new Error('checksum differs');
      mkdirSync(CACHE, { recursive: true });
      // Renamed when complete, so a stopped build never leaves half a file behind.
      writeFileSync(`${cached}.${process.pid}`, bytes);
      renameSync(`${cached}.${process.pid}`, cached);
    } catch (error) {
      if (attempt === 3) throw new Error(`speech-assets: ${url}: ${error}`);
      await new Promise((resolve) => setTimeout(resolve, 2000 * 2 ** attempt));
    }
  }
  return readFileSync(cached);
}
const REPO = `https://raw.githubusercontent.com/dkaraush/tinyasr/${TINYASR}`;
const pack = (name: Pack) => download(`${REPO}/models/${name}.gz`, PACKS[name][1]);
const build = (name: string) => download(`${REPO}/web/${name}`, BUILDS[name]);

/** A voice file: a model or voices to download, or pronunciation data out of the uccharan package. */
async function voice(name: string) {
  const [, sha256, url] = VOICE_FILES[name];
  if (!sha256 || !url) return readFileSync(`node_modules/uccharan/data/${name}`);
  const bytes = await download(url, sha256);
  if (name === MINI_FIX.file) {
    if (bytes[MINI_FIX.at] !== MINI_FIX.from) throw new Error('speech-assets: the mini voice model changed');
    bytes[MINI_FIX.at] = MINI_FIX.to;
  }
  return bytes;
}

const names = process.env.SPEECH_PACKS || (process.env.CF_PAGES ? 'all' : 'en-ru-uk');
// The Rasa voices are in public/ already.
const wantedVoices = () => Object.keys(VOICE_FILES).filter((name) => !name.startsWith('rasa') && (names === 'all' || name.startsWith('nano-en') || !VOICE_FILES[name][2]));

function wanted(): Pack[] {
  if (names === 'all') return Object.keys(PACKS) as Pack[];
  return [...SHARED, DETECTOR, ...names.split(',').map((name) => `${name}.tzf` as Pack)];
}

export function speechAssets(): Plugin {
  let outDir = 'dist';
  return {
    name: 'fizzdoc-speech-assets',
    configResolved(config) {
      outDir = config.build.outDir;
    },
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const [, name, part] = new RegExp(`^${SPEECH_BASE}([^?]+?)(?:\\.part(\\d+))?(?:\\?|$)`).exec(req.url ?? '') ?? [];
        if (name in BUILDS) return void res.end(await build(name));
        if (name in PACKS) return void res.end((await pack(name as Pack)).subarray(Number(part) * PIECE, (Number(part) + 1) * PIECE));
        const [, file, at] = new RegExp(`^${VOICE_BASE}([^?]+?)(?:\\.part(\\d+))?(?:\\?|$)`).exec(req.url ?? '') ?? [];
        if (file in VOICE_FILES && !file.startsWith('rasa')) return void res.end(at ? (await voice(file)).subarray(Number(at) * PIECE, (Number(at) + 1) * PIECE) : await voice(file));
        next();
      });
    },
    // Written straight to the output folder, one pack at a time, so the build never holds them all in memory.
    async writeBundle() {
      const folder = join(outDir, SPEECH_BASE);
      mkdirSync(folder, { recursive: true });
      const inPieces = (path: string, bytes: Buffer) => {
        for (let i = 0; i * PIECE < bytes.length; i++) writeFileSync(`${path}.part${i}`, bytes.subarray(i * PIECE, (i + 1) * PIECE));
      };
      for (const name of Object.keys(BUILDS)) writeFileSync(join(folder, name), await build(name));
      for (const name of wanted()) inPieces(join(folder, name), await pack(name));
      const voices = join(outDir, VOICE_BASE);
      mkdirSync(voices, { recursive: true });
      for (const name of wantedVoices())
        if (name.endsWith('.onnx')) inPieces(join(voices, name), await voice(name));
        else writeFileSync(join(voices, name), await voice(name));
      console.log(`speech packs: ${wanted().join(', ')}`);
    },
  };
}
