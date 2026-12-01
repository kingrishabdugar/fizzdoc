import { describe, expect, it } from 'vitest';
import {
  activeOverlaysAt,
  estimateTimelineMemoryRisk,
  fadeFactor,
  mixAudioTracks,
  type TextOverlay,
} from '../src/engine/video-timeline';
import { resamplePcmRate } from '../src/engine/video-merge';

describe('video-timeline engine helpers', () => {
  it('filters active non-empty text overlays by timestamp', () => {
    const overlays: TextOverlay[] = [
      { text: 'Intro', startSec: 0, endSec: 3, position: 'center', fontSize: 36, color: '#fff' },
      { text: '   ', startSec: 0, endSec: 5, position: 'bottom', fontSize: 32, color: '#fff' },
      { text: 'Outro', startSec: 4, endSec: 8, position: 'bottom', fontSize: 32, color: '#fff' },
    ];
    expect(activeOverlaysAt(overlays, 1.5).map((o) => o.text)).toEqual(['Intro']);
    expect(activeOverlaysAt(overlays, 3.5)).toEqual([]);
    expect(activeOverlaysAt(overlays, 5).map((o) => o.text)).toEqual(['Outro']);
  });

  it('computes smooth fade-in and fade-out curves in [0, 1]', () => {
    expect(fadeFactor(0, 10, 2, 2)).toBe(0);
    expect(fadeFactor(1, 10, 2, 2)).toBeCloseTo(0.5, 5);
    expect(fadeFactor(5, 10, 2, 2)).toBe(1);
    expect(fadeFactor(9, 10, 2, 2)).toBeCloseTo(0.5, 5);
    expect(fadeFactor(10, 10, 2, 2)).toBe(0);
  });

  it('mixes video audio and looped background music with per-track volumes, fade, and soft clipping', () => {
    const video = new Float32Array([0.4, 0.4, 0.4, 0.4, 0.4, 0.4]);
    const music = new Float32Array([0.2, 0.5]);
    const mixed = mixAudioTracks(video, music, 1.0, 0.5, 10, 0, 0, true);
    expect(mixed[0]).toBeCloseTo(0.5, 3);
    expect(mixed[1]).toBeCloseTo(0.65, 3);
    expect(mixed[2]).toBeCloseTo(0.5, 3); // looped

    const hot = mixAudioTracks(new Float32Array([0.9, -0.9]), new Float32Array([0.9, -0.9]), 2, 2, 10, 0, 0, true);
    for (const v of hot) {
      expect(v).toBeGreaterThanOrEqual(-1);
      expect(v).toBeLessThanOrEqual(1);
    }
  });

  it('flags 1080p 2-minute clips on 4 GB phones with a clear memory warning', () => {
    const risk = estimateTimelineMemoryRisk({
      width: 1920,
      height: 1080,
      duration: 120,
      fileSize: 90 * 1024 * 1024,
      deviceMemoryGb: 4,
    });
    expect(risk.ok).toBe(false);
    expect(risk.suggestedMaxHeight).toBe(720);
  });

  it('resamples 44.1 kHz music onto 48 kHz video and handles overlapping fades cleanly', () => {
    const music44 = new Float32Array(441).fill(0.5);
    const music48 = resamplePcmRate(music44, 44100, 48000);
    expect(music48.length).toBe(480);
    // Overlapping fadeIn=6s and fadeOut=6s on a 10s clip stays bounded in [0, 1]
    expect(fadeFactor(5, 10, 6, 6)).toBeGreaterThan(0);
    expect(fadeFactor(5, 10, 6, 6)).toBeLessThanOrEqual(1);
  });
});
