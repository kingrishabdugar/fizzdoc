// Quick video edits in the browser via WebCodecs and Mediabunny (MPL-2.0):
// trim, mute, volume boost, rotate, extract audio (M4A/MP3/WAV) and compress for WhatsApp (16 MB).
import {
  ALL_FORMATS,
  AudioSample,
  BlobSource,
  BufferTarget,
  Conversion,
  Input,
  Mp3OutputFormat,
  Mp4OutputFormat,
  Output,
  QUALITY_HIGH,
  WavOutputFormat,
  WebMOutputFormat,
  canEncodeAudio,
  canEncodeVideo,
  type ConversionAudioOptions,
  type ConversionVideoOptions,
} from 'mediabunny';
import { LocalError, baseName, type Output as ToolOutput } from './local';

/** WhatsApp video attachment limit (16 MB). */
export const WHATSAPP_TARGET_BYTES = 16 * 1024 * 1024;

export type VideoRotation = 0 | 90 | 180 | 270;
export type AudioExtractFormat = 'm4a' | 'mp3' | 'wav';

export interface QuickVideoInfo {
  width: number;
  height: number;
  duration: number;
  hasAudio: boolean;
  fileSize: number;
}

export interface MemoryAssessment {
  ok: boolean;
  /** Plain-language guidance when the clip is heavy for a phone or low-RAM browser. */
  warning?: string;
  /** Recommended maximum output height to keep memory use safe. */
  suggestedMaxHeight?: number;
}

export interface BitratePlan {
  videoBps: number;
  audioBps: number;
  /** Suggested vertical cap when target bitrate is tight. */
  maxHeight?: number;
}

export interface VideoQuickJob {
  startSec?: number;
  endSec?: number;
  mute?: boolean;
  /** Linear gain multiplier: 1 = original, 2 = 200%, 4 = 400%. */
  volume?: number;
  rotate?: number;
  /** Compress output to fit under this byte budget (e.g. WHATSAPP_TARGET_BYTES). */
  targetBytes?: number;
  /** Optional vertical cap in pixels (e.g. 720 or 480) to lower memory use. */
  maxHeight?: number;
  /** If set, discard video and export only the audio track. */
  extractAudio?: AudioExtractFormat;
  onProgress?: (fraction: number) => void;
}

/** Video dimensions must be even for H.264 / VP9 encoders. */
export const evenDimension = (n: number) => Math.max(2, Math.round(n / 2) * 2);

/** Normalises any degree value into a 90-degree clockwise step. */
export function normalizeRotation(deg = 0): VideoRotation {
  const step = ((Math.round(deg / 90) * 90) % 360 + 360) % 360;
  return (step === 90 || step === 180 || step === 270 ? step : 0);
}

/** Clamps a trim range [start, end] inside [0, duration] and ensures positive length. */
export function clampTrim(start: number | undefined, end: number | undefined, duration: number): { start: number; end: number } | undefined {
  if (!Number.isFinite(duration) || duration <= 0) return undefined;
  const s = Math.max(0, Math.min(duration, Number.isFinite(start) ? start! : 0));
  const e = Math.max(0, Math.min(duration, Number.isFinite(end) ? end! : duration));
  if (e - s < 0.05) throw new LocalError('BAD_VIDEO');
  if (s <= 0.01 && e >= duration - 0.01) return undefined;
  return { start: s, end: e };
}

/**
 * Estimates whether processing a clip in-memory risks crashing a phone browser.
 * Flags 1080p+ clips longer than ~90 s on constrained devices (<= 4 GB reported RAM)
 * or very large files (> 250 MB) so the UI can warn and suggest downscaling or trimming.
 */
export function estimateMemoryRisk(input: {
  width: number;
  height: number;
  duration: number;
  fileSize: number;
  deviceMemoryGb?: number;
}): MemoryAssessment {
  const { width, height, duration, fileSize } = input;
  const memGb = input.deviceMemoryGb ?? 4;
  const pixels = Math.max(1, width * height);
  const isFullHdOrHigher = Math.max(width, height) >= 1920 || pixels >= 1920 * 1080;

  if (fileSize > 250 * 1024 * 1024) {
    return {
      ok: false,
      warning: 'This video is over 250 MB. Processing it in a mobile browser may run out of memory — trim a shorter section or scale down to 720p first.',
      suggestedMaxHeight: 720,
    };
  }
  if (isFullHdOrHigher && duration >= 90 && memGb <= 4) {
    return {
      ok: false,
      warning: 'A 1080p clip over 90 seconds can exceed phone browser memory during full re-encoding. Trim a shorter clip or enable 720p downscaling.',
      suggestedMaxHeight: 720,
    };
  }
  if (pixels * Math.max(1, duration) > 1920 * 1080 * 300) {
    return {
      ok: false,
      warning: 'Long high-resolution clips use a lot of browser memory. Consider trimming or scaling to 720p.',
      suggestedMaxHeight: 720,
    };
  }
  return { ok: true };
}

/**
 * Computes video and audio bitrates to stay safely under targetBytes (92% budget for container overhead).
 * Also suggests downscaling when the resulting video bitrate is too low for sharp 1080p.
 */
export function computeTargetBitrate(input: {
  durationSec: number;
  targetBytes: number;
  hasAudio: boolean;
  audioBps?: number;
}): BitratePlan {
  const duration = Math.max(0.5, input.durationSec);
  const safeBits = input.targetBytes * 0.92 * 8;
  const totalBps = safeBits / duration;
  const audioBps = input.hasAudio ? Math.min(input.audioBps ?? 96_000, Math.max(32_000, Math.floor(totalBps * 0.2))) : 0;
  const videoBps = Math.max(150_000, Math.min(8_000_000, Math.floor(totalBps - audioBps)));
  const maxHeight = videoBps < 600_000 ? 480 : videoBps < 1_400_000 ? 720 : undefined;
  return { videoBps, audioBps, maxHeight };
}

/**
 * Applies linear volume gain to float32 PCM samples in-place (returns the same buffer)
 * with a gentle tanh soft-clipper above 0.9 so boosted audio avoids harsh digital clipping.
 */
export function boostPcmSamples(samples: Float32Array, gain: number): Float32Array {
  if (!Number.isFinite(gain) || Math.abs(gain - 1) < 1e-4) return samples;
  const clampedGain = Math.max(0, Math.min(4, gain));
  for (let i = 0; i < samples.length; i++) {
    const v = samples[i] * clampedGain;
    if (v > 0.9) samples[i] = 0.9 + 0.1 * Math.tanh((v - 0.9) * 10);
    else if (v < -0.9) samples[i] = -0.9 - 0.1 * Math.tanh((-v - 0.9) * 10);
    else samples[i] = v;
  }
  return samples;
}

const openInput = (file: File) => new Input({ source: new BlobSource(file), formats: ALL_FORMATS });

/** Reads basic video metadata without decoding every frame. */
export async function inspectVideo(file: File): Promise<QuickVideoInfo> {
  const input = openInput(file);
  try {
    const videoTrack = await input.getPrimaryVideoTrack();
    if (!videoTrack || !(await videoTrack.canDecode())) throw new LocalError('BAD_VIDEO');
    const audioTrack = await input.getPrimaryAudioTrack();
    const duration = await input.computeDuration();
    return {
      width: videoTrack.displayWidth,
      height: videoTrack.displayHeight,
      duration: Number.isFinite(duration) ? duration : 0,
      hasAudio: Boolean(audioTrack),
      fileSize: file.size,
    };
  } catch (error) {
    throw error instanceof LocalError ? error : new LocalError('BAD_VIDEO');
  } finally {
    input.dispose();
  }
}

function buildGainProcessor(gain: number): ConversionAudioOptions['process'] {
  return (sample: AudioSample) => {
    const channels = sample.numberOfChannels;
    const frames = sample.numberOfFrames;
    const data = new Float32Array(channels * frames);
    for (let ch = 0; ch < channels; ch++) {
      const plane = data.subarray(ch * frames, (ch + 1) * frames);
      sample.copyTo(plane, { planeIndex: ch, format: 'f32-planar' });
      boostPcmSamples(plane, gain);
    }
    return new AudioSample({
      data,
      format: 'f32-planar',
      numberOfChannels: channels,
      numberOfFrames: frames,
      sampleRate: sample.sampleRate,
      timestamp: sample.timestamp,
    });
  };
}

/** Runs a quick video edit (trim, mute, volume boost, rotate, WhatsApp compress, or audio extract). */
export async function processVideoQuick(file: File, job: VideoQuickJob): Promise<ToolOutput> {
  const info = await inspectVideo(file);
  const trim = clampTrim(job.startSec, job.endSec, info.duration);
  const clipDuration = trim ? trim.end - trim.start : info.duration;
  const gain = job.volume ?? 1;
  const needsGain = !job.mute && Math.abs(gain - 1) >= 0.02;

  const input = openInput(file);
  const target = new BufferTarget();

  try {
    // 1. Audio extraction mode (discard video, write M4A / MP3 / WAV)
    if (job.extractAudio) {
      if (!info.hasAudio) throw new LocalError('NO_AUDIO_TRACK');
      const requested = job.extractAudio;
      const canAac = requested === 'm4a' && (await canEncodeAudio('aac'));
      const canMp3 = requested === 'mp3' && (await canEncodeAudio('mp3'));
      const ext: AudioExtractFormat = canAac ? 'm4a' : canMp3 ? 'mp3' : 'wav';
      const format =
        ext === 'm4a'
          ? new Mp4OutputFormat({ fastStart: 'in-memory' })
          : ext === 'mp3'
            ? new Mp3OutputFormat()
            : new WavOutputFormat();
      const mime = ext === 'm4a' ? 'audio/mp4' : ext === 'mp3' ? 'audio/mpeg' : 'audio/wav';
      const output = new Output({ format, target });
      const audio: ConversionAudioOptions = {
        ...(ext === 'm4a' ? { codec: 'aac' as const, bitrate: 128_000 } : {}),
        ...(ext === 'mp3' ? { codec: 'mp3' as const, bitrate: 192_000 } : {}),
        ...(needsGain ? { forceTranscode: true, process: buildGainProcessor(gain) } : {}),
      };
      const conversion = await Conversion.init({
        input,
        output,
        trim,
        video: { discard: true },
        audio,
      });
      if (!conversion.isValid) throw new LocalError('NO_AUDIO_TRACK');
      conversion.onProgress = (p) => job.onProgress?.(p);
      await conversion.execute();
      const blob = new Blob([target.buffer!], { type: mime });
      const mb = (blob.size / (1024 * 1024)).toFixed(2);
      return {
        blob,
        name: `${baseName(file)}-audio.${ext}`,
        summary: `${ext.toUpperCase()} audio · ${clipDuration.toFixed(1)}s · ${mb} MB`,
      };
    }

    // 2. Video editing / compression mode
    const rotate = normalizeRotation(job.rotate ?? 0);
    const plan = job.targetBytes
      ? computeTargetBitrate({
          durationSec: clipDuration,
          targetBytes: job.targetBytes,
          hasAudio: info.hasAudio && !job.mute,
        })
      : undefined;

    const effectiveMaxHeight = job.maxHeight ?? plan?.maxHeight;
    let outHeight: number | undefined;
    let outWidth: number | undefined;
    if (effectiveMaxHeight && info.height > effectiveMaxHeight) {
      outHeight = evenDimension(effectiveMaxHeight);
      outWidth = evenDimension((info.width / info.height) * outHeight);
    }

    const encWidth = outWidth ?? evenDimension(info.width);
    const encHeight = outHeight ?? evenDimension(info.height);
    const mp4 = await canEncodeVideo('avc', { width: encWidth, height: encHeight });
    if (!mp4 && !(await canEncodeVideo('vp9', { width: encWidth, height: encHeight }))) {
      throw new LocalError('NO_VIDEO_ENCODER');
    }

    const output = new Output({
      format: mp4 ? new Mp4OutputFormat({ fastStart: 'in-memory' }) : new WebMOutputFormat(),
      target,
    });

    const video: ConversionVideoOptions = {
      codec: mp4 ? 'avc' : 'vp9',
      ...(rotate ? { rotate } : {}),
      ...(outWidth && outHeight ? { width: outWidth, height: outHeight, fit: 'contain' } : {}),
      ...(plan ? { bitrate: plan.videoBps, forceTranscode: true } : { quality: QUALITY_HIGH }),
    };

    const audio: ConversionAudioOptions = job.mute
      ? { discard: true }
      : {
          ...(plan && info.hasAudio ? { bitrate: plan.audioBps } : {}),
          ...(needsGain ? { forceTranscode: true, process: buildGainProcessor(gain) } : {}),
        };

    const conversion = await Conversion.init({
      input,
      output,
      trim,
      video,
      audio,
    });
    if (!conversion.isValid) throw new LocalError('BAD_VIDEO');
    conversion.onProgress = (p) => job.onProgress?.(p);
    await conversion.execute();

    const ext = mp4 ? 'mp4' : 'webm';
    const blob = new Blob([target.buffer!], { type: mp4 ? 'video/mp4' : 'video/webm' });
    const mb = (blob.size / (1024 * 1024)).toFixed(2);
    const parts = [`${clipDuration.toFixed(1)}s`, `${mb} MB`];
    if (job.mute) parts.push('muted');
    else if (needsGain) parts.push(`${Math.round(gain * 100)}% volume`);
    if (rotate) parts.push(`rotated ${rotate}°`);
    return {
      blob,
      name: `${baseName(file)}-edited.${ext}`,
      summary: parts.join(' · '),
    };
  } finally {
    input.dispose();
  }
}
