import { describe, expect, it } from 'vitest';
import { pickMp3Bitrate, pickMp3Rate } from '../src/engine/audio-mp3';

describe('mp3 encoder settings', () => {
  it('keeps MP3 rates and resamples the rest to 44.1 kHz', () => {
    expect(pickMp3Rate(48000)).toBe(48000);
    expect(pickMp3Rate(16000)).toBe(16000);
    expect(pickMp3Rate(96000)).toBe(44100);
    expect(pickMp3Rate(0)).toBe(44100);
  });

  it('clamps bitrate to what the sample rate can carry', () => {
    expect(pickMp3Bitrate(256_000, 44100)).toBe(256_000);
    expect(pickMp3Bitrate(256_000, 16000)).toBe(160_000);
    expect(pickMp3Bitrate(192_000, 8000)).toBe(64_000);
    expect(pickMp3Bitrate(96_000, 16000)).toBe(96_000);
  });
});
