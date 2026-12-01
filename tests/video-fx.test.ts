import { describe, expect, it } from 'vitest';
import {
  applyVoiceEffect,
  computePipRect,
  estimateFxMemoryRisk,
  filterCss,
  transitionProgress,
} from '../src/engine/video-fx';
import { resamplePcmRate } from '../src/engine/video-merge';

describe('video-fx engine helpers', () => {
  it('maps filter presets to Canvas 2D CSS filter strings', () => {
    expect(filterCss('none')).toBe('none');
    expect(filterCss('bw')).toContain('grayscale');
    expect(filterCss('vintage')).toContain('sepia');
    expect(filterCss('cinematic')).toContain('contrast');
  });

  it('computes entry and exit transition progress smoothly in [0, 1]', () => {
    expect(transitionProgress(0, 10, 1)).toBe(0);
    expect(transitionProgress(0.5, 10, 1)).toBeCloseTo(0.5, 5);
    expect(transitionProgress(5, 10, 1)).toBe(1);
    expect(transitionProgress(9.5, 10, 1)).toBeCloseTo(0.5, 5);
    expect(transitionProgress(10, 10, 1)).toBe(0);
  });

  it('computes picture-in-picture corner rectangles inside frame bounds', () => {
    const br = computePipRect(1280, 720, 640, 360, 'bottom-right', 0.25);
    expect(br.w).toBe(320);
    expect(br.h).toBe(180);
    expect(br.x + br.w).toBeLessThan(1280);
    expect(br.y + br.h).toBeLessThan(720);

    const tl = computePipRect(1280, 720, 640, 360, 'top-left', 0.25);
    expect(tl.x).toBeGreaterThan(0);
    expect(tl.y).toBeGreaterThan(0);
  });

  it('applies chipmunk, deep, robot, and echo voice effects preserving buffer length and [-1, 1] bounds', () => {
    const pcm = new Float32Array(2048);
    for (let i = 0; i < pcm.length; i++) pcm[i] = 0.5 * Math.sin((2 * Math.PI * 220 * i) / 16000);

    for (const fx of ['chipmunk', 'deep', 'robot', 'echo'] as const) {
      const out = applyVoiceEffect(pcm, 16000, fx);
      expect(out.length).toBe(pcm.length);
      for (const v of out) {
        expect(Number.isFinite(v)).toBe(true);
        expect(v).toBeGreaterThanOrEqual(-1);
        expect(v).toBeLessThanOrEqual(1);
      }
    }
  });

  it('flags 1080p PiP jobs on 4 GB mobile browsers with a clear memory warning', () => {
    const risk = estimateFxMemoryRisk({
      width: 1920,
      height: 1080,
      duration: 60,
      fileSize: 60 * 1024 * 1024,
      hasPip: true,
      deviceMemoryGb: 4,
    });
    expect(risk.ok).toBe(false);
    expect(risk.suggestedMaxHeight).toBe(720);
  });

  it('resamples mismatched voice-over sample rates cleanly without NaN', () => {
    const vo48 = new Float32Array(480).fill(0.4);
    const vo44 = resamplePcmRate(vo48, 48000, 44100);
    expect(vo44.length).toBe(441);
    for (const v of vo44) expect(Number.isFinite(v)).toBe(true);
  });
});
