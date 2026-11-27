// Video timeline editor: timed text overlays, background music mix with per-track volume,
// and video/audio fade in & out — built on WebCodecs via Mediabunny (MPL-2.0).
import {
  ALL_FORMATS,
  AudioSample,
  AudioSampleSink,
  AudioSampleSource,
  BlobSource,
  BufferTarget,
  CanvasSink,
  CanvasSource,
  Input,
  Mp4OutputFormat,
  Output,
  QUALITY_HIGH,
  WebMOutputFormat,
  canEncodeAudio,
  canEncodeVideo,
} from 'mediabunny';
import { LocalError, baseName, type Output as ToolOutput } from './local';

export type OverlayPosition = 'top' | 'center' | 'bottom';

export interface TextOverlay {
  text: string;
  startSec: number;
  endSec: number;
  position: OverlayPosition;
  fontSize: number;
  color: string;
  bgColor?: string;
}

export interface TimelineVideoInfo {
  width: number;
  height: number;
  duration: number;
  hasAudio: boolean;
  fileSize: number;
}

export interface TimelineMemoryAssessment {
  ok: boolean;
  warning?: string;
  suggestedMaxHeight?: number;
}

export interface VideoTimelineJob {
  overlays: TextOverlay[];
  musicFile?: File | null;
  /** Video original audio gain (0 to 2, where 1 = 100%). */
  videoVolume: number;
  /** Background music gain (0 to 2, where 1 = 100%). */
  musicVolume: number;
  loopMusic?: boolean;
  fadeInSec: number;
  fadeOutSec: number;
  maxHeight?: number;
  onProgress?: (fraction: number) => void;
}

const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);

/** Returns all non-empty overlays active at the given timestamp in seconds. */
export function activeOverlaysAt(overlays: TextOverlay[], timeSec: number): TextOverlay[] {
  return overlays.filter(
    (o) => o.text.trim().length > 0 && timeSec >= Math.max(0, o.startSec) && timeSec <= o.endSec,
  );
}

/**
 * Computes a smooth [0, 1] fade multiplier at timeSec given total duration,
 * fadeInSec, and fadeOutSec. Works identically for video fade-to-black and audio gain.
 */
export function fadeFactor(timeSec: number, duration: number, fadeInSec: number, fadeOutSec: number): number {
  if (!Number.isFinite(duration) || duration <= 0) return 1;
  let f = 1;
  if (fadeInSec > 0 && timeSec < fadeInSec) {
    f = Math.min(f, Math.max(0, timeSec / fadeInSec));
  }
  if (fadeOutSec > 0 && timeSec > duration - fadeOutSec) {
    f = Math.min(f, Math.max(0, (duration - timeSec) / fadeOutSec));
  }
  return Math.max(0, Math.min(1, f));
}

/**
 * Mixes a video's audio channel with an optional background music channel using
 * per-track volumes, optional looping, smooth fade in/out, and soft clipping into [-1, 1].
 */
/** Linearly resamples mono PCM from one sample rate to another (e.g. 44.1 kHz music -> 48 kHz video). */
export function resamplePcmRate(samples: Float32Array, fromRate: number, toRate: number): Float32Array {
  if (!samples.length || fromRate <= 0 || toRate <= 0 || fromRate === toRate) return samples.slice();
  const ratio = fromRate / toRate;
  const outLen = Math.max(1, Math.round(samples.length / ratio));
  const out = new Float32Array(outLen);
  for (let i = 0; i < outLen; i++) {
    const pos = i * ratio;
    const lo = Math.min(samples.length - 1, Math.floor(pos));
    const hi = Math.min(samples.length - 1, lo + 1);
    const frac = pos - lo;
    out[i] = samples[lo] * (1 - frac) + samples[hi] * frac;
  }
  return out;
}

export function mixAudioTracks(
  videoPcm: Float32Array,
  musicPcm: Float32Array | null,
  videoGain: number,
  musicGain: number,
  sampleRate: number,
  fadeInSec: number,
  fadeOutSec: number,
  loopMusic = true,
): Float32Array {
  const len = videoPcm.length;
  const out = new Float32Array(len);
  if (len === 0) return out;
  const vGain = Math.max(0, Math.min(2, Number.isFinite(videoGain) ? videoGain : 1));
  const mGain = Math.max(0, Math.min(2, Number.isFinite(musicGain) ? musicGain : 0.6));
  const duration = len / Math.max(1, sampleRate);
  const mLen = musicPcm?.length ?? 0;

  for (let i = 0; i < len; i++) {
    let sample = videoPcm[i] * vGain;
    if (musicPcm && mLen > 0) {
      const mIdx = loopMusic ? i % mLen : i;
      if (mIdx < mLen) sample += musicPcm[mIdx] * mGain;
    }
    const env = fadeFactor(i / Math.max(1, sampleRate), duration, fadeInSec, fadeOutSec);
    sample *= env;
    if (sample > 0.9) sample = 0.9 + 0.1 * Math.tanh((sample - 0.9) * 10);
    else if (sample < -0.9) sample = -0.9 - 0.1 * Math.tanh((-sample - 0.9) * 10);
    out[i] = sample;
  }
  return out;
}

/** Flags long 1080p clips on <= 4 GB mobile devices or > 250 MB files before rendering. */
export function estimateTimelineMemoryRisk(input: {
  width: number;
  height: number;
  duration: number;
  fileSize: number;
  deviceMemoryGb?: number;
}): TimelineMemoryAssessment {
  const memGb = input.deviceMemoryGb ?? 4;
  const pixels = Math.max(1, input.width * input.height);
  if (input.fileSize > 250 * 1024 * 1024) {
    return {
      ok: false,
      warning: 'This video is over 250 MB. Rendering overlays and audio mix in a phone browser may run out of memory — cap output resolution at 720p or trim first.',
      suggestedMaxHeight: 720,
    };
  }
  if (pixels >= 1920 * 1080 && input.duration >= 90 && memGb <= 4) {
    return {
      ok: false,
      warning: 'A 1080p clip over 90 seconds can exceed phone browser memory during full re-encoding. Enable 720p downscaling for a safe export.',
      suggestedMaxHeight: 720,
    };
  }
  return { ok: true };
}

const openInput = (file: File) => new Input({ source: new BlobSource(file), formats: ALL_FORMATS });

export async function inspectTimelineVideo(file: File): Promise<TimelineVideoInfo> {
  const input = openInput(file);
  try {
    const vt = await input.getPrimaryVideoTrack();
    if (!vt || !(await vt.canDecode())) throw new LocalError('BAD_VIDEO');
    const at = await input.getPrimaryAudioTrack();
    const duration = await input.computeDuration();
    return {
      width: vt.displayWidth,
      height: vt.displayHeight,
      duration: Number.isFinite(duration) ? duration : 0,
      hasAudio: Boolean(at),
      fileSize: file.size,
    };
  } catch (error) {
    throw error instanceof LocalError ? error : new LocalError('BAD_VIDEO');
  } finally {
    input.dispose();
  }
}

async function decodeStereoAudio(file: File): Promise<{ left: Float32Array; right: Float32Array; sampleRate: number } | null> {
  const input = openInput(file);
  try {
    const at = await input.getPrimaryAudioTrack();
    if (!at || !(await at.canDecode())) return null;
    const sink = new AudioSampleSink(at);
    const leftParts: Float32Array[] = [];
    const rightParts: Float32Array[] = [];
    let sr = 48_000;
    for await (const sample of sink.samples()) {
      sr = sample.sampleRate;
      const frames = sample.numberOfFrames;
      const l = new Float32Array(frames);
      sample.copyTo(l, { planeIndex: 0, format: 'f32-planar' });
      const r = new Float32Array(frames);
      if (sample.numberOfChannels > 1) sample.copyTo(r, { planeIndex: 1, format: 'f32-planar' });
      else r.set(l);
      leftParts.push(l);
      rightParts.push(r);
      sample.close();
    }
    const total = leftParts.reduce((s, a) => s + a.length, 0);
    if (!total) return null;
    const left = new Float32Array(total);
    const right = new Float32Array(total);
    let off = 0;
    for (let i = 0; i < leftParts.length; i++) {
      left.set(leftParts[i], off);
      right.set(rightParts[i], off);
      off += leftParts[i].length;
    }
    return { left, right, sampleRate: sr };
  } finally {
    input.dispose();
  }
}

function drawOverlay(ctx: OffscreenCanvasRenderingContext2D, overlay: TextOverlay, width: number, height: number) {
  const size = Math.max(14, Math.round(overlay.fontSize * (width / 720)));
  ctx.save();
  ctx.font = `700 ${size}px sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const text = overlay.text.trim();
  const metrics = ctx.measureText(text);
  const padX = Math.round(size * 0.55);
  const padY = Math.round(size * 0.35);
  const boxW = Math.min(width - 24, metrics.width + padX * 2);
  const boxH = size + padY * 2;
  const cx = width / 2;
  const cy =
    overlay.position === 'top'
      ? Math.max(boxH / 2 + 24, height * 0.12)
      : overlay.position === 'center'
        ? height * 0.5
        : Math.min(height - boxH / 2 - 24, height * 0.86);

  if (overlay.bgColor !== 'transparent') {
    ctx.fillStyle = overlay.bgColor || 'rgba(0, 0, 0, 0.6)';
    ctx.fillRect(cx - boxW / 2, cy - boxH / 2, boxW, boxH);
  }
  ctx.fillStyle = overlay.color || '#ffffff';
  ctx.fillText(text, cx, cy, width - 36);
  ctx.restore();
}

/** Renders text overlays, optional music mix, and smooth fade in/out into a new MP4/WebM. */
export async function renderVideoTimeline(videoFile: File, job: VideoTimelineJob): Promise<ToolOutput> {
  const info = await inspectTimelineVideo(videoFile);
  let width = even(info.width);
  let height = even(info.height);
  if (job.maxHeight && height > job.maxHeight) {
    height = even(job.maxHeight);
    width = even((info.width / info.height) * height);
  }

  const mp4 = await canEncodeVideo('avc', { width, height });
  if (!mp4 && !(await canEncodeVideo('vp9', { width, height }))) {
    throw new LocalError('NO_VIDEO_ENCODER');
  }

  const wantsAudio = (info.hasAudio && job.videoVolume > 0.01) || (Boolean(job.musicFile) && job.musicVolume > 0.01);
  const audioCodec = wantsAudio && (await canEncodeAudio(mp4 ? 'aac' : 'opus')) ? (mp4 ? 'aac' : 'opus') : null;

  const target = new BufferTarget();
  const output = new Output({
    format: mp4 ? new Mp4OutputFormat({ fastStart: 'in-memory' }) : new WebMOutputFormat(),
    target,
  });

  const canvas = new OffscreenCanvas(width, height);
  const ctx = canvas.getContext('2d')!;
  const videoSource = new CanvasSource(canvas, { codec: mp4 ? 'avc' : 'vp9', bitrate: QUALITY_HIGH });
  output.addVideoTrack(videoSource);

  let audioSource: AudioSampleSource | null = null;
  if (audioCodec) {
    audioSource = new AudioSampleSource({ codec: audioCodec, bitrate: 128_000 });
    output.addAudioTrack(audioSource);
  }

  await output.start();

  const input = openInput(videoFile);
  const fps = 30;
  const frameStep = 1 / fps;
  const duration = Math.max(0.1, info.duration);
  const frameCount = Math.max(1, Math.floor(duration * fps));

  try {
    const vt = await input.getPrimaryVideoTrack();
    if (!vt) throw new LocalError('BAD_VIDEO');
    const sink = new CanvasSink(vt);

    const timestamps = Array.from({ length: frameCount }, (_, f) => f * frameStep);
    let f = 0;
    for await (const wrapped of sink.canvasesAtTimestamps(timestamps)) {
      const ts = timestamps[f++] ?? duration;
      if (!wrapped) continue;
      ctx.clearRect(0, 0, width, height);
      ctx.drawImage(wrapped.canvas, 0, 0, width, height);

      for (const overlay of activeOverlaysAt(job.overlays, ts)) {
        drawOverlay(ctx, overlay, width, height);
      }

      const fade = fadeFactor(ts, duration, job.fadeInSec, job.fadeOutSec);
      if (fade < 0.999) {
        ctx.fillStyle = `rgba(0, 0, 0, ${(1 - fade).toFixed(3)})`;
        ctx.fillRect(0, 0, width, height);
      }

      await videoSource.add(ts, frameStep);
      job.onProgress?.(Math.min(0.8, (f / frameCount) * 0.8));
    }

    if (audioSource) {
      const baseAudio = info.hasAudio ? await decodeStereoAudio(videoFile) : null;
      const musicAudio = job.musicFile ? await decodeStereoAudio(job.musicFile) : null;
      const sr = baseAudio?.sampleRate ?? musicAudio?.sampleRate ?? 48_000;
      const totalSamples = baseAudio?.left.length ?? Math.round(duration * sr);
      const baseLeft = baseAudio?.left ?? new Float32Array(totalSamples);
      const baseRight = baseAudio?.right ?? new Float32Array(totalSamples);

      const musicLeft = musicAudio ? resamplePcmRate(musicAudio.left, musicAudio.sampleRate, sr) : null;
      const musicRight = musicAudio ? resamplePcmRate(musicAudio.right, musicAudio.sampleRate, sr) : null;
      const mixedLeft = mixAudioTracks(
        baseLeft,
        musicLeft,
        job.videoVolume,
        job.musicVolume,
        sr,
        job.fadeInSec,
        job.fadeOutSec,
        job.loopMusic ?? true,
      );
      const mixedRight = mixAudioTracks(
        baseRight,
        musicRight,
        job.videoVolume,
        job.musicVolume,
        sr,
        job.fadeInSec,
        job.fadeOutSec,
        job.loopMusic ?? true,
      );

      const chunkFrames = 4096;
      for (let pos = 0; pos < mixedLeft.length; pos += chunkFrames) {
        const len = Math.min(chunkFrames, mixedLeft.length - pos);
        const planar = new Float32Array(len * 2);
        planar.set(mixedLeft.subarray(pos, pos + len), 0);
        planar.set(mixedRight.subarray(pos, pos + len), len);
        const sample = new AudioSample({
          data: planar,
          format: 'f32-planar',
          numberOfChannels: 2,
          numberOfFrames: len,
          sampleRate: sr,
          timestamp: pos / sr,
        });
        await audioSource.add(sample);
        sample.close();
      }
    }

    job.onProgress?.(0.95);
    await output.finalize();
    job.onProgress?.(1);

    const ext = mp4 ? 'mp4' : 'webm';
    const blob = new Blob([target.buffer!], { type: mp4 ? 'video/mp4' : 'video/webm' });
    const mb = (blob.size / (1024 * 1024)).toFixed(2);
    const parts = [`${width}×${height}`, `${duration.toFixed(1)}s`, `${mb} MB`];
    const activeCount = job.overlays.filter((o) => o.text.trim()).length;
    if (activeCount) parts.push(`${activeCount} text ${activeCount === 1 ? 'overlay' : 'overlays'}`);
    if (job.musicFile) parts.push('music mixed');
    if (job.fadeInSec > 0 || job.fadeOutSec > 0) parts.push('fade');
    return {
      blob,
      name: `${baseName(videoFile)}-timeline.${ext}`,
      summary: parts.join(' · '),
    };
  } finally {
    input.dispose();
  }
}
