import { describe, expect, it } from 'vitest';
import { PACKS, PIECE, SPEECH_LANGUAGES, pieces, type Pack } from '../src/engine/speech-packs';
import { captions, joinWords, stamp, timeLeft, toCues, write } from '../src/engine/transcribe';
import { SITE_LANGS, SPEECH_MB } from '../src/seo';

const cues = [
  { start: 0, end: 2.5, text: 'Hello there.' },
  { start: 2.5, end: 3725.5, text: 'A long pause.' },
];

describe('captions', () => {
  it('formats SRT and VTT timestamps', () => {
    expect(stamp(3725.5, ',')).toBe('01:02:05,500');
    expect(stamp(0.0004, '.')).toBe('00:00:00.000');
    expect(stamp(-1, ',')).toBe('00:00:00,000');
  });

  it('writes numbered SRT cues', () => {
    expect(captions(cues, 'srt')).toBe('1\n00:00:00,000 --> 00:00:02,500\nHello there.\n\n2\n00:00:02,500 --> 01:02:05,500\nA long pause.\n');
  });

  it('writes WebVTT with its header and no numbers', () => {
    expect(captions(cues, 'vtt')).toBe('WEBVTT\n\n00:00:00.000 --> 00:00:02.500\nHello there.\n\n00:00:02.500 --> 01:02:05.500\nA long pause.\n');
  });
});

describe('words into text and captions', () => {
  const words = [
    { text: 'Hello', start: 0, end: 0.4 },
    { text: 'there.', start: 0.4, end: 1.5 },
    { text: '\n\n', start: 1.5, end: 1.5, join: true },
    { text: 'New', start: 3, end: 3.2 },
    { text: 'part', start: 3.2, end: 3.5 },
  ];

  it('keeps spaces, joins and paragraphs', () => {
    expect(joinWords(words)).toBe('Hello there.\n\nNew part');
    expect(joinWords([{ text: '你', start: 0, end: 1 }, { text: '好', start: 1, end: 2, join: true }])).toBe('你好');
  });

  it('ends a caption at a sentence, a pause, six seconds or two short lines', () => {
    expect(toCues(words)).toEqual([{ start: 0, end: 1.5, text: 'Hello there.' }, { start: 3, end: 3.5, text: 'New part' }]);
    const long = Array.from({ length: 60 }, (_, i) => ({ text: 'word', start: i, end: i + 1 }));
    for (const cue of toCues(long)) expect(cue.end - cue.start).toBeLessThanOrEqual(6);
    const fast = Array.from({ length: 60 }, (_, i) => ({ text: 'words', start: i / 10, end: (i + 1) / 10 }));
    for (const cue of toCues(fast)) expect(cue.text.length).toBeLessThanOrEqual(80);
  });

  it('cuts a long stretch of Japanese, which has no spaces, where its words end', () => {
    const text = '最初のレースはスラロームでしたが、彼女は最初の滑走でリタイアとなりました。このレースでは116人の選手のうち36人が同じ結果となりました。';
    const cues = toCues([{ text, start: 2, end: 14 }]);
    expect(cues.length).toBeGreaterThan(1);
    expect(cues.map((cue) => cue.text).join('')).toBe(text);
    expect([cues[0].start, Math.round(cues.at(-1)!.end)]).toEqual([2, 14]);
    for (const cue of cues) {
      expect(cue.text.length).toBeLessThanOrEqual(40);
      expect(cue.end - cue.start).toBeLessThanOrEqual(6);
      expect(cue.text).not.toMatch(/^[、。]/);
    }
  });

  it('counts words in languages written without spaces', () => {
    const file = new File([], 'a.mp3');
    expect(write(file, words, 'txt').summary).toBe('TXT · 4 words');
    expect(write(file, [{ text: '今日は天気がいいです。', start: 0, end: 2 }], 'txt').summary).not.toContain(' 1 words');
  });

  it('tells the time left only once it has something to go by', () => {
    expect(timeLeft(1, 10, 100)).toBeUndefined();
    expect(timeLeft(10, 20, 100)).toBe(40);
    expect(timeLeft(10, 100, 100)).toBe(0);
  });
});

describe('speech packs', () => {
  it('offers every site language, each with a pack', () => {
    const codes = SPEECH_LANGUAGES.map(([code]) => code.split('-')[0]);
    for (const lang of SITE_LANGS) expect(codes).toContain(lang);
    expect(new Set(SPEECH_LANGUAGES.map(([code]) => code)).size).toBe(40);
  });

  it('cuts each pack into pieces that add up, all under the static hosting limit', () => {
    expect(PIECE).toBeLessThan(25 * 1024 * 1024);
    for (const [pack, [size]] of Object.entries(PACKS)) expect(pieces(pack as Pack), pack).toHaveLength(Math.ceil(size / PIECE));
  });

  it('states the download size truthfully on the page', () => {
    expect(SPEECH_MB).toBe(46);
  });
});
