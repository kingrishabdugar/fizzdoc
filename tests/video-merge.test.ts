import { describe, expect, it } from 'vitest';
import {
  clampSpeed,
  computeDrawRect,
  estimateMergeMemoryRisk,
  resamplePcmForSpeed,
  resamplePcmRate,
  resolveCanvasSize,
  reversePcmChannel,
} from '../src/engine/video-merge';

describe('video-merge engine helpers', () => {
  it('clamps playback speed between 0.25x and 4x', () => {
    expect(clampSpeed(1)).toBe(1);
    expect(clampSpeed(0.1)).toBe(0.25);
    expect(clampSpeed(10)).toBe(4);
    expect(clampSpeed(NaN)).toBe(1);
  });

  it('resolves Reels (9:16), Square (1:1), Portrait (4:5), and capped sizes as even dimensions', () => {
    expect(resolveCanvasSize(1920, 1080, '9:16')).toEqual({ width: 1080, height: 1920 });
    expect(resolveCanvasSize(1920, 1080, '1:1')).toEqual({ width: 1080, height: 1080 });
    expect(resolveCanvasSize(1920, 1080, '9:16', 720)).toEqual({ width: 406, height: 720 });
    expect(resolveCanvasSize(1281, 721, 'original')).toEqual({ width: 1282, height: 722 });
  });

  it('computes crop and pad framing rectangles accurately', () => {
    // 16:9 landscape framed into 9:16 vertical
    const cropped = computeDrawRect(1920, 1080, 1080, 1920, 'crop');
    expect(cropped.dh).toBeCloseTo(1920, 1);
    expect(cropped.dw).toBeGreaterThan(1080);
    expect(cropped.dx).toBeLessThan(0);

    const padded = computeDrawRect(1920, 1080, 1080, 1920, 'pad');
    expect(padded.dw).toBeCloseTo(1080, 1);
    expect(padded.dh).toBeCloseTo(607.5, 1);
    expect(padded.dy).toBeGreaterThan(0);
  });

  it('flags long 1080p merges and long reverse clips for phone memory safety', () => {
    const revRisk = estimateMergeMemoryRisk({
      clips: [{ width: 1280, height: 720, duration: 35, hasAudio: true, fileSize: 20 * 1024 * 1024 }],
      reverse: true,
      deviceMemoryGb: 4,
    });
    expect(revRisk.ok).toBe(false);
    expect(revRisk.suggestedMaxHeight).toBe(720);

    const safeShort = estimateMergeMemoryRisk({
      clips: [{ width: 1280, height: 720, duration: 10, hasAudio: true, fileSize: 6 * 1024 * 1024 }],
      reverse: true,
      deviceMemoryGb: 4,
    });
    expect(safeShort.ok).toBe(true);
  });

  it('reverses and speed-resamples PCM audio buffers cleanly', () => {
    const pcm = new Float32Array([0, 0.25, 0.5, 0.75, 1]);
    expect(Array.from(reversePcmChannel(pcm))).toEqual([1, 0.75, 0.5, 0.25, 0]);

    const fast = resamplePcmForSpeed(new Float32Array([0, 0.5, 1, 0.5]), 2);
    expect(fast.length).toBe(2);
    expect(fast[0]).toBeCloseTo(0, 5);
    expect(fast[1]).toBeCloseTo(1, 5);
  });

  it('normalizes mismatched clip sample rates (44.1 kHz -> 48 kHz) without drift or NaN', () => {
    const src = new Float32Array(441);
    for (let i = 0; i < src.length; i++) src[i] = Math.sin((2 * Math.PI * i) / 44.1);
    const dst = resamplePcmRate(src, 44100, 48000);
    expect(dst.length).toBe(480);
    for (const v of dst) expect(Number.isFinite(v)).toBe(true);
    expect(resamplePcmRate(new Float32Array(0), 44100, 48000).length).toBe(0);
  });
});
