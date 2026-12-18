import { describe, expect, it } from 'vitest';
import { checkDuration, clampBitrate, outputName, pickBitrate, pickSampleRate } from '../src/engine/audio-convert';

describe('convert audio helpers', () => {
  it('keeps offered bitrates and falls back otherwise', () => {
    expect(pickBitrate(96_000)).toBe(96_000);
    expect(pickBitrate(256_000)).toBe(256_000);
    expect(pickBitrate(123_456)).toBe(192_000);
    expect(pickBitrate(Number.NaN)).toBe(192_000);
  });

  it('clamps bitrate to what the rate and channels can carry', () => {
    expect(clampBitrate(192_000, 1, 16000)).toBe(96_000);
    expect(clampBitrate(256_000, 1, 8000)).toBe(48_000);
    expect(clampBitrate(256_000, 2, 44100)).toBe(256_000);
    expect(clampBitrate(96_000, 1, 48000)).toBe(96_000);
  });

  it('keeps AAC rates and resamples the rest to 44.1 kHz', () => {
    expect(pickSampleRate(48000)).toBe(48000);
    expect(pickSampleRate(16000)).toBe(16000);
    expect(pickSampleRate(96000)).toBe(44100);
    expect(pickSampleRate(0)).toBe(44100);
  });

  it('rejects empty and over-long recordings with plain codes', () => {
    expect(checkDuration(3)).toBe(3);
    expect(() => checkDuration(0)).toThrow('AUDIO_DECODE');
    expect(() => checkDuration(Number.NaN)).toThrow('AUDIO_DECODE');
    expect(() => checkDuration(2 * 60 * 60 + 1)).toThrow('AUDIO_TOO_LONG');
  });

  it('names the output after the input', () => {
    expect(outputName('voice note.opus', 'm4a')).toBe('voice note.m4a');
    expect(outputName('no-extension', 'm4a')).toBe('no-extension.m4a');
    expect(outputName('.opus', 'm4a')).toBe('audio.m4a');
    expect(outputName('voice.', 'm4a')).toBe('voice.m4a');
  });
});
