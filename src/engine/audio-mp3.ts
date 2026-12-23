// MP3 half of Convert Audio. The encoder is LAME 3.100 compiled to WebAssembly
// (wasm-media-encoders 0.7.0), shipped unmodified as its own files under
// /vendor/ and loaded only when someone picks MP3, so it stays swappable and
// never lands in the app bundle. See THIRD_PARTY_NOTICES.md for the licence.

import { AudioSampleSink } from 'mediabunny';
import { formatTime } from './audio';
import { ConvertError, inspectAudio, outputName, pickBitrate } from './audio-convert';

const VENDOR = '/vendor/wasm-media-encoders-0.7.0';

export class Mp3Error extends Error {
  constructor(readonly code: 'AUDIO_MP3_UNSUPPORTED') {
    super(code);
  }
}

/** MP3 sample rates; anything else is resampled by the encoder to 44.1 kHz. */
const MP3_RATES = [8000, 11025, 12000, 16000, 22050, 24000, 32000, 44100, 48000];
export const pickMp3Rate = (rate: number) => (MP3_RATES.includes(rate) ? rate : 44100);

/**
 * MP3 caps bitrate by sample rate (MPEG-2 below 32 kHz tops out at 160 kbps,
 * MPEG-2.5 below 16 kHz at 64). LAME clamps silently, so clamp here too and
 * the summary shows the bitrate the file actually got.
 */
export const pickMp3Bitrate = (bitrate: number, rate: number) =>
  Math.min(pickBitrate(bitrate), rate < 16000 ? 64_000 : rate < 32000 ? 160_000 : 320_000);

interface LameEncoder {
  configure(params: {
    channels: number;
    sampleRate: number;
    bitrate: number;
    outputSampleRate: number;
  }): void;
  encode(samples: Float32Array[]): Uint8Array;
  finalize(): Uint8Array;
}

declare global {
  interface Window {
    WasmMediaEncoder?: {
      createEncoder(mimeType: string, wasm: string): Promise<LameEncoder>;
    };
  }
}

let loading: Promise<LameEncoder> | undefined;

/** Loads the vendor loader script and wasm on first MP3 use, never before. */
function loadEncoder() {
  loading ??= (async () => {
    if (!window.WasmMediaEncoder) {
      await new Promise<void>((resolve, reject) => {
        const script = document.createElement('script');
        script.src = `${VENDOR}/WasmMediaEncoder.min.js`;
        script.onload = () => resolve();
        script.onerror = () => reject(new Mp3Error('AUDIO_MP3_UNSUPPORTED'));
        document.head.append(script);
      });
    }
    if (!window.WasmMediaEncoder) throw new Mp3Error('AUDIO_MP3_UNSUPPORTED');
    return window.WasmMediaEncoder.createEncoder('audio/mpeg', `${VENDOR}/mp3.wasm`);
  })().catch((error) => {
    loading = undefined; // a failed load can be retried
    throw error instanceof Mp3Error ? error : new Mp3Error('AUDIO_MP3_UNSUPPORTED');
  });
  return loading;
}

export async function convertAudioToMp3(
  file: File,
  options: { bitrate: number; onProgress?: (fraction: number) => void },
) {
  const { input, track, duration, channels } = await inspectAudio(file);
  try {
    const sourceRate = await track.getSampleRate();
    const bitrate = pickMp3Bitrate(options.bitrate, pickMp3Rate(sourceRate));
    const encoder = await loadEncoder();
    encoder.configure({
      channels,
      sampleRate: sourceRate,
      bitrate: Math.round(bitrate / 1000),
      outputSampleRate: pickMp3Rate(sourceRate),
    });
    const parts: Uint8Array[] = [];
    const sink = new AudioSampleSink(track);
    for await (const sample of sink.samples()) {
      try {
        const planes = Array.from({ length: channels }, (_, ch) => {
          const plane = new Float32Array(sample.numberOfFrames);
          sample.copyTo(plane, { planeIndex: Math.min(ch, sample.numberOfChannels - 1), format: 'f32-planar' });
          return plane;
        });
        // The returned buffer is reused by the encoder, so copy it out.
        parts.push(encoder.encode(planes).slice());
        options.onProgress?.(Math.min(0.99, (sample.timestamp + sample.duration) / duration));
      } finally {
        sample.close();
      }
    }
    parts.push(encoder.finalize().slice());
    const blob = new Blob(parts as Uint8Array<ArrayBuffer>[], { type: 'audio/mpeg' });
    if (!blob.size) throw new ConvertError('AUDIO_DECODE');
    options.onProgress?.(1);
    return {
      blob,
      name: outputName(file.name, 'mp3'),
      summary: `MP3 · ${formatTime(duration, false)} · ${Math.round(bitrate / 1000)} kbps`,
    };
  } catch (error) {
    if (error instanceof ConvertError || error instanceof Mp3Error) throw error;
    throw new Mp3Error('AUDIO_MP3_UNSUPPORTED');
  } finally {
    input.dispose();
  }
}
