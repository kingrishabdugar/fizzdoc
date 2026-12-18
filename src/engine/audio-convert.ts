// Convert audio (WAV, OPUS/OGG voice notes, WebM, FLAC, AAC, MP3, M4A) to M4A.
// Mediabunny reads the input and writes the M4A; the AAC encoding itself is the
// browser's WebCodecs encoder, so support is checked up front and reported
// plainly instead of failing half way through.

import {
  ALL_FORMATS,
  BlobSource,
  BufferTarget,
  Conversion,
  Input,
  Mp4OutputFormat,
  Output,
  canEncodeAudio,
} from 'mediabunny';
import { formatTime } from './audio';

export const BITRATES = [96_000, 128_000, 192_000, 256_000] as const;
export const MAX_SECONDS = 2 * 60 * 60;

export class ConvertError extends Error {
  constructor(readonly code: 'AUDIO_DECODE' | 'AUDIO_AAC_UNSUPPORTED' | 'AUDIO_TOO_LONG') {
    super(code);
  }
}

export const pickBitrate = (bitrate: number) =>
  (BITRATES as readonly number[]).includes(bitrate) ? bitrate : 192_000;

/**
 * AAC-LC caps at 6144 bits per channel per 1024-sample frame, so a low-rate
 * mono recording (a 16 kHz voice note tops out near 96 kbps) cannot take the
 * full quality pick. Browsers reject the whole config instead of clamping,
 * which would read as "this browser cannot make M4A" on a browser that can.
 */
export const clampBitrate = (bitrate: number, channels: number, sampleRate: number) =>
  Math.min(pickBitrate(bitrate), Math.floor((channels * sampleRate * 6144) / 1024 / 1000) * 1000);

/** AAC-LC rates browsers accept; anything else is resampled to 44.1 kHz. */
const AAC_RATES = [8000, 11025, 12000, 16000, 22050, 24000, 32000, 44100, 48000];
export const pickSampleRate = (rate: number) => (AAC_RATES.includes(rate) ? rate : 44100);

export function checkDuration(seconds: number) {
  if (!Number.isFinite(seconds) || seconds < 0.01) throw new ConvertError('AUDIO_DECODE');
  if (seconds > MAX_SECONDS) throw new ConvertError('AUDIO_TOO_LONG');
  return seconds;
}

export const outputName = (name: string, ext: string) =>
  `${name.replace(/\.[^.]+$/, '') || 'audio'}.${ext}`;

/** Opens the file with Mediabunny and returns its primary audio track facts. */
export async function inspectAudio(file: Blob) {
  const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
  try {
    const track = await input.getPrimaryAudioTrack();
    if (!track || !(await track.canDecode())) throw new ConvertError('AUDIO_DECODE');
    const duration = checkDuration(await track.computeDuration());
    return {
      input,
      track,
      duration,
      channels: Math.min(2, Math.max(1, await track.getNumberOfChannels())),
      sampleRate: pickSampleRate(await track.getSampleRate()),
    };
  } catch (error) {
    input.dispose();
    throw error instanceof ConvertError ? error : new ConvertError('AUDIO_DECODE');
  }
}

/** Duration for the file list, without decoding the whole recording into memory. */
export async function inspectDuration(file: Blob) {
  const { input, duration } = await inspectAudio(file);
  input.dispose();
  return duration;
}

export async function convertAudioToM4a(
  file: File,
  options: { bitrate: number; onProgress?: (fraction: number) => void },
) {
  const { input, duration, channels, sampleRate } = await inspectAudio(file);
  try {
    // Try the recording's own rate first, then 44.1 kHz, at a bitrate the
    // rate can actually carry. Only give up when no config encodes.
    let picked: { sampleRate: number; bitrate: number } | null = null;
    for (const rate of [...new Set([sampleRate, 44100])]) {
      const bitrate = clampBitrate(options.bitrate, channels, rate);
      if (await canEncodeAudio('aac', { numberOfChannels: channels, sampleRate: rate, bitrate })) {
        picked = { sampleRate: rate, bitrate };
        break;
      }
    }
    if (!picked) throw new ConvertError('AUDIO_AAC_UNSUPPORTED');
    const { bitrate } = picked;
    const target = new BufferTarget();
    const output = new Output({
      format: new Mp4OutputFormat({ fastStart: 'in-memory' }),
      target,
    });
    const conversion = await Conversion.init({
      input,
      output,
      tracks: 'primary',
      video: { discard: true },
      audio: { codec: 'aac', bitrate, numberOfChannels: channels, sampleRate: picked.sampleRate, forceTranscode: true },
      showWarnings: false,
    });
    if (!conversion.isValid) throw new ConvertError('AUDIO_DECODE');
    conversion.onProgress = (fraction) => options.onProgress?.(Math.min(1, fraction));
    await conversion.execute();
    if (!target.buffer?.byteLength) throw new ConvertError('AUDIO_DECODE');
    options.onProgress?.(1);
    return {
      blob: new Blob([target.buffer], { type: 'audio/mp4' }),
      name: outputName(file.name, 'm4a'),
      summary: `M4A · ${formatTime(duration, false)} · ${Math.round(bitrate / 1000)} kbps`,
    };
  } catch (error) {
    throw error instanceof ConvertError ? error : new ConvertError('AUDIO_DECODE');
  } finally {
    input.dispose();
  }
}
