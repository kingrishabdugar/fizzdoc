// Images in Node: the website uses the browser's canvas, here the same jobs run on WebAssembly
// codecs (jSquash: MozJPEG, libwebp, PNG and a Lanczos resizer, Apache-2.0). No native addons,
// so the npm package and the single-file programs work the same on every platform.
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import decodeJpeg, { init as initJpegDecode } from '@jsquash/jpeg/decode.js';
import encodeJpeg, { init as initJpegEncode } from '@jsquash/jpeg/encode.js';
import decodePng, { init as initPng } from '@jsquash/png/decode.js';
import encodePng from '@jsquash/png/encode.js';
import decodeWebp, { init as initWebpDecode } from '@jsquash/webp/decode.js';
import encodeWebp, { init as initWebpEncode } from '@jsquash/webp/encode.js';
import resizePixels, { initResize } from '@jsquash/resize';
import { hasMetadata, scaleFor, targetSize, type ConvertOptions, type ImageCodec } from '../../src/engine/compress';
import { readExif } from '../../src/engine/exif';
import { LocalError } from '../../src/engine/local';

export type Format = 'jpeg' | 'png' | 'webp';
interface Pixels {
  data: Uint8ClampedArray;
  width: number;
  height: number;
}

// A single-file build (bun --compile) embeds the .wasm files and maps each package path to its copy.
const embedded = (globalThis as { FIZZDOC_WASM?: Record<string, string> }).FIZZDOC_WASM;
const wasm = async (spec: string) => WebAssembly.compile(await readFile(embedded?.[spec] ?? createRequire(import.meta.url).resolve(spec)));

let ready: Promise<unknown> | undefined;
const init = () =>
  (ready ??= (async () => {
    // The codecs hand back ImageData, which Node doesn't have; a plain holder is all they need.
    (globalThis as { ImageData?: unknown }).ImageData ??= class {
      colorSpace = 'srgb';
      constructor(public data: Uint8ClampedArray, public width: number, public height: number) {}
    };
    await Promise.all([
      initJpegDecode(await wasm('@jsquash/jpeg/codec/dec/mozjpeg_dec.wasm')),
      initJpegEncode(await wasm('@jsquash/jpeg/codec/enc/mozjpeg_enc.wasm')),
      initPng(await wasm('@jsquash/png/codec/pkg/squoosh_png_bg.wasm')),
      initWebpDecode(await wasm('@jsquash/webp/codec/dec/webp_dec.wasm')),
      initWebpEncode(await wasm('@jsquash/webp/codec/enc/webp_enc.wasm')),
      initResize(await wasm('@jsquash/resize/lib/resize/pkg/squoosh_resize_bg.wasm')),
    ]);
  })());

/** The JPEG, PNG or WebP format of these bytes, from their signature (not the file name). */
export function sniff(bytes: Uint8Array): Format | undefined {
  const ascii = (from: number, to: number) => String.fromCharCode(...bytes.subarray(from, to));
  if (bytes[0] === 0xff && bytes[1] === 0xd8) return 'jpeg';
  if (ascii(1, 4) === 'PNG') return 'png';
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'webp';
}

/** Turns or mirrors pixels the way a JPEG's EXIF Orientation (2–8) asks, as browsers do on load. */
export function orient(image: Pixels, orientation = 1): Pixels {
  if (orientation < 2 || orientation > 8) return image;
  const { width: w, height: h } = image;
  const swap = orientation >= 5;
  const [ow, oh] = swap ? [h, w] : [w, h];
  const from = new Uint32Array(image.data.buffer, image.data.byteOffset, w * h);
  const out = new Uint32Array(ow * oh);
  for (let y = 0; y < oh; y++) {
    for (let x = 0; x < ow; x++) {
      const [sx, sy] = [
        [w - 1 - x, y],
        [w - 1 - x, h - 1 - y],
        [x, h - 1 - y],
        [y, x],
        [y, h - 1 - x],
        [w - 1 - y, h - 1 - x],
        [w - 1 - y, x],
      ][orientation - 2];
      out[y * ow + x] = from[sy * w + sx];
    }
  }
  return { data: new Uint8ClampedArray(out.buffer), width: ow, height: oh };
}

async function decode(bytes: Uint8Array, format: Format): Promise<Pixels> {
  await init();
  const buffer = bytes.slice().buffer;
  if (format === 'png') return decodePng(buffer);
  if (format === 'webp') return decodeWebp(buffer);
  let turn: number | undefined;
  try {
    turn = readExif(bytes).orientation;
  } catch {
    // unreadable EXIF: show it as stored
  }
  return orient(await decodeJpeg(buffer), turn);
}

async function resize(image: Pixels, width: number, height: number): Promise<Pixels> {
  if (image.width === width && image.height === height) return image;
  return resizePixels(image as ImageData, { width, height });
}

/** JPEG has no transparency: put see-through pixels on white, as the website does. */
function onWhite(image: Pixels): Pixels {
  const data = new Uint8ClampedArray(image.data);
  for (let i = 3; i < data.length; i += 4) {
    const a = data[i] / 255;
    if (a === 1) continue;
    for (let c = i - 3; c < i; c++) data[c] = Math.round(data[c] * a + 255 * (1 - a));
    data[i] = 255;
  }
  return { ...image, data };
}

/** quality is 0.1–1, as on the website; PNG ignores it. */
async function encode(image: Pixels, format: Format, quality: number): Promise<Uint8Array> {
  await init();
  const q = Math.round(quality * 100);
  if (format === 'png') return new Uint8Array(await encodePng(image as ImageData));
  if (format === 'webp') return new Uint8Array(await encodeWebp(image as ImageData, { quality: q }));
  return new Uint8Array(await encodeJpeg(onWhite(image) as ImageData, { quality: q }));
}

/** What compress_pdf and compress_office use to re-encode embedded JPEGs (no EXIF turn: PDF viewers ignore it too). */
export const nodeCodec: ImageCodec = {
  async recompressJpeg(source, maxSide, quality) {
    await init();
    const image = await decodeJpeg(source.slice().buffer);
    const size = scaleFor(image.width, image.height, maxSide);
    return { data: await encode(await resize(image, size.width, size.height), 'jpeg', quality), ...size };
  },
  async recompressRaw(rgba, width, height, maxSide, quality) {
    const size = scaleFor(width, height, maxSide);
    const image = { data: new Uint8ClampedArray(rgba.buffer, rgba.byteOffset, rgba.length), width, height };
    return { data: await encode(await resize(image, size.width, size.height), 'jpeg', quality), ...size };
  },
};

/** Long sides to try for a size limit, largest first (the website's order). */
const FIT_SIDES = [1600, 1280, 1024, 800, 640, 480, 320];

/** The best-looking image under maxBytes: quality first, then smaller sizes. Null when even 320px won't fit. */
async function fitToSize(image: Pixels, maxBytes: number, format: Format) {
  const long = Math.max(image.width, image.height);
  const sides = [...new Set([Math.min(long, FIT_SIDES[0]), ...FIT_SIDES.filter((side) => side < long)])];
  for (const side of sides) {
    const width = Math.max(1, Math.round((image.width * side) / long));
    const height = Math.max(1, Math.round((image.height * side) / long));
    const sized = await resize(image, width, height);
    const best = await encode(sized, format, 0.92);
    if (best.length <= maxBytes) return { data: best, width, height };
    let low = side >= 1000 ? 0.5 : 0.35;
    let fit = await encode(sized, format, low);
    if (fit.length > maxBytes) continue;
    let high = 0.92;
    for (let step = 0; step < 6; step++) {
      const middle = (low + high) / 2;
      const data = await encode(sized, format, middle);
      if (data.length <= maxBytes) [low, fit] = [middle, data];
      else high = middle;
    }
    return { data: fit, width, height };
  }
  return null;
}

export interface Converted {
  data: Uint8Array;
  format: Format;
  width: number;
  height: number;
}

/** Resizes, recompresses or converts one image. Throws 'BAD_IMAGE', 'TOO_LARGE' or 'TARGET_TOO_SMALL'. */
export async function convertImage(bytes: Uint8Array, options: ConvertOptions): Promise<Converted> {
  const from = sniff(bytes);
  if (!from) throw new LocalError('BAD_IMAGE');
  let image: Pixels;
  try {
    image = await decode(bytes, from);
  } catch {
    throw new LocalError('BAD_IMAGE');
  }
  if (options.targetKb) {
    const format = options.format === 'webp' ? 'webp' : 'jpeg';
    const fitted = await fitToSize(image, options.targetKb * 1024, format);
    if (!fitted) throw new LocalError('TARGET_TOO_SMALL');
    return { ...fitted, format };
  }
  const size = targetSize(image.width, image.height, options);
  if (size.width * size.height > 100_000_000) throw new LocalError('TOO_LARGE');
  const format = options.format === 'original' ? from : options.format;
  const sized = await resize(image, size.width, size.height);
  let data = await encode(sized, format, options.quality);
  // Same format and size but no smaller: keep the original, unless it carries EXIF/XMP (e.g. GPS).
  if (format === from && sized === image && data.length >= bytes.length && !hasMetadata(bytes)) data = bytes;
  return { data, format, ...size };
}
