import { describe, expect, it } from 'vitest';
import {
  WHATSAPP_TARGET_BYTES,
  boostPcmSamples,
  clampTrim,
  computeTargetBitrate,
  estimateMemoryRisk,
  evenDimension,
  normalizeRotation,
} from '../src/engine/video-quick';

describe('video-quick engine helpers', () => {
  it('normalizes rotation angles to 0/90/180/270', () => {
    expect(normalizeRotation(0)).toBe(0);
    expect(normalizeRotation(90)).toBe(90);
    expect(normalizeRotation(270)).toBe(270);
    expect(normalizeRotation(-90)).toBe(270);
    expect(normalizeRotation(450)).toBe(90);
  });

  it('rounds video dimensions to even integers', () => {
    expect(evenDimension(1081)).toBe(1082);
    expect(evenDimension(720)).toBe(720);
    expect(evenDimension(1)).toBe(2);
  });

  it('clamps trim ranges and rejects empty or inverted ranges', () => {
    expect(clampTrim(0, 10, 10)).toBeUndefined();
    expect(clampTrim(1.5, 8.2, 10)).toEqual({ start: 1.5, end: 8.2 });
    expect(clampTrim(-2, 15, 10)).toBeUndefined();
    expect(() => clampTrim(6, 5, 10)).toThrow();
  });

  it('flags 1080p 2-minute clips on 4 GB phones with a clear memory warning', () => {
    const mobile1080p = estimateMemoryRisk({
      width: 1920,
      height: 1080,
      duration: 120,
      fileSize: 80 * 1024 * 1024,
      deviceMemoryGb: 4,
    });
    expect(mobile1080p.ok).toBe(false);
    expect(mobile1080p.suggestedMaxHeight).toBe(720);
    expect(mobile1080p.warning).toBeTruthy();

    const shortClip = estimateMemoryRisk({
      width: 1280,
      height: 720,
      duration: 20,
      fileSize: 12 * 1024 * 1024,
      deviceMemoryGb: 4,
    });
    expect(shortClip.ok).toBe(true);
  });

  it('computes safe bitrates for WhatsApp 16 MB target', () => {
    const plan = computeTargetBitrate({
      durationSec: 60,
      targetBytes: WHATSAPP_TARGET_BYTES,
      hasAudio: true,
    });
    const estimatedBytes = ((plan.videoBps + plan.audioBps) * 60) / 8;
    expect(estimatedBytes).toBeLessThan(WHATSAPP_TARGET_BYTES);
    expect(plan.videoBps).toBeGreaterThan(1_000_000);

    const longPlan = computeTargetBitrate({
      durationSec: 300,
      targetBytes: WHATSAPP_TARGET_BYTES,
      hasAudio: true,
    });
    expect(longPlan.maxHeight).toBe(480);
  });

  it('applies volume boost with soft clipping so samples stay within [-1, 1]', () => {
    const samples = new Float32Array([-0.8, -0.2, 0, 0.25, 0.9]);
    boostPcmSamples(samples, 2.5);
    expect(samples[2]).toBe(0);
    expect(samples[3]).toBeCloseTo(0.625, 3);
    for (const v of samples) {
      expect(v).toBeGreaterThanOrEqual(-1);
      expect(v).toBeLessThanOrEqual(1);
    }
  });
});
