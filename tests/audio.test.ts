import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { AudioError, formatTime, framesBetween, parseAudio, parseTime, write } from '../src/engine/audio';

const load = (name: string) => parseAudio(new Uint8Array(readFileSync(new URL(`./fixtures/${name}`, import.meta.url))));
const reparse = async (blob: Blob) => parseAudio(new Uint8Array(await blob.arrayBuffer()));

describe('parseAudio', () => {
  it('reads MP3 and M4A durations and formats', () => {
    const mp3 = load('tone.mp3');
    expect(mp3).toMatchObject({ kind: 'mp3', sampleRate: 44100, channels: 1 });
    expect(mp3.duration).toBeCloseTo(6, 0);
    const m4a = load('tone.m4a');
    expect(m4a).toMatchObject({ kind: 'm4a', sampleRate: 44100, channels: 1 });
    expect(m4a.duration).toBeCloseTo(6, 0);
    // Opus stores its exact length: the encoder's pre-skip and padding don't count.
    expect(load('tone.opus')).toMatchObject({ kind: 'opus', sampleRate: 48000, channels: 1, duration: 6 });
    expect(load('speech.wav')).toMatchObject({ kind: 'wav', sampleRate: 16000, channels: 1, duration: 11 });
  });

  it('rejects files that are not MP3, M4A, Opus or WAV', () => {
    expect(() => parseAudio(new TextEncoder().encode('just some text, not audio at all'))).toThrow(AudioError);
    expect(() => parseAudio(new Uint8Array(readFileSync(new URL('./fixtures/photo.jpg', import.meta.url))))).toThrow(AudioError);
  });
});

describe('cutting and joining', () => {
  for (const name of ['tone.mp3', 'tone.m4a', 'tone.opus', 'speech.wav']) {
    it(`cuts ${name} into pieces that add back up, without re-encoding`, async () => {
      const track = load(name);
      const first = await reparse(write([{ track, frames: framesBetween(track, 0, 2.5) }]));
      const rest = await reparse(write([{ track, frames: framesBetween(track, 2.5, track.duration) }]));
      expect(first.kind).toBe(track.kind);
      expect(first.duration).toBeCloseTo(2.5, 1);
      expect(first.duration + rest.duration).toBeCloseTo(track.duration, 2);
      // The first piece is byte-for-byte the original frames.
      const original = track.frames[0];
      expect(first.bytes.subarray(first.frames[0].offset, first.frames[0].offset + original.size)).toEqual(
        track.bytes.subarray(original.offset, original.offset + original.size),
      );
    });

    it(`joins ${name} files end to end`, async () => {
      const track = load(name);
      const joined = await reparse(write([{ track, frames: track.frames }, { track, frames: track.frames }]));
      // An Opus join keeps the first file's padding and the second one's pre-skip: under 30 ms, never lost audio.
      const extra = joined.duration - track.duration * 2;
      expect(Math.abs(extra)).toBeLessThan(name === 'tone.opus' ? 0.03 : 0.005);
      expect(extra).toBeGreaterThan(-0.005);
    });
  }

  it('explains why some files cannot be joined', () => {
    const mp3 = load('tone.mp3');
    expect(() => write([{ track: mp3, frames: mp3.frames }, { track: load('tone.m4a'), frames: [] }])).toThrow('AUDIO_MIXED');
    expect(() => write([{ track: mp3, frames: mp3.frames }, { track: load('tone-48k.mp3'), frames: [] }])).toThrow('AUDIO_MISMATCH');
    expect(() => write([{ track: mp3, frames: [] }])).toThrow('AUDIO_EMPTY');
  });
});

/** The page checksum from RFC 3533, bit by bit, so the engine's own version is checked against another one. */
function checksum(page: Uint8Array) {
  let crc = 0;
  for (const byte of page) {
    crc ^= byte << 24;
    for (let bit = 0; bit < 8; bit++) crc = crc & 0x80000000 ? (crc << 1) ^ 0x04c11db7 : crc << 1;
  }
  return crc >>> 0;
}

interface Page {
  flags: number;
  granule: number;
  serial: number;
  sequence: number;
  lacing: number[];
  body: Uint8Array;
}

function toBytes(pages: Page[]) {
  return new Uint8Array(
    pages.flatMap((p) => {
      const page = new Uint8Array([...Buffer.from('OggS'), 0, p.flags, ...new Uint8Array(20), p.lacing.length, ...p.lacing, ...p.body]);
      const view = new DataView(page.buffer);
      view.setBigInt64(6, BigInt(p.granule), true);
      view.setUint32(14, p.serial, true);
      view.setUint32(18, p.sequence, true);
      view.setUint32(22, checksum(page), true);
      return [...page];
    }),
  );
}

/** Reads the pages back, checking each checksum. */
function toPages(bytes: Uint8Array) {
  const pages: Page[] = [];
  for (let at = 0; at < bytes.length; ) {
    expect(Buffer.from(bytes.subarray(at, at + 4)).toString()).toBe('OggS');
    const view = new DataView(bytes.buffer, bytes.byteOffset + at);
    const lacing = [...bytes.subarray(at + 27, at + 27 + bytes[at + 26])];
    const start = at + 27 + lacing.length;
    const end = start + lacing.reduce((sum, n) => sum + n, 0);
    const page = bytes.slice(at, end);
    page.fill(0, 22, 26);
    expect(view.getUint32(22, true)).toBe(checksum(page));
    pages.push({
      flags: bytes[at + 5],
      granule: Number(view.getBigInt64(6, true)),
      serial: view.getUint32(14, true),
      sequence: view.getUint32(18, true),
      lacing,
      body: bytes.slice(start, end),
    });
    at = end;
  }
  return pages;
}

const head = ({ channels = 1, preSkip = 312, gain = 0 } = {}) =>
  new Uint8Array([...Buffer.from('OpusHead'), 1, channels, preSkip & 255, preSkip >> 8, 0x80, 0xbb, 0, 0, gain & 255, (gain >> 8) & 255, 0]);
const laces = (size: number) => [...Array<number>(Math.floor(size / 255)).fill(255), size % 255];

/** An Opus file of 20 ms packets, ten to a page. `trim` samples are cut off the end. */
function opusFile({ first = head(), packets = 50, size = 40, trim = 0 } = {}) {
  const page = (sequence: number, flags: number, granule: number, list: Uint8Array[]): Page => ({
    flags,
    granule,
    serial: 7,
    sequence,
    lacing: list.flatMap((p) => laces(p.length)),
    body: new Uint8Array(list.flatMap((p) => [...p])),
  });
  const pages = [page(0, 2, 0, [first]), page(1, 0, 0, [new Uint8Array([...Buffer.from('OpusTags'), 0, 0, 0, 0, 0, 0, 0, 0])])];
  for (let n = 0; n < packets; n += 10) {
    const list = Array.from({ length: Math.min(10, packets - n) }, (_, i) => new Uint8Array(size).fill(n + i, 1).fill(0xf8, 0, 1));
    const last = n + 10 >= packets;
    pages.push(page(pages.length, last ? 4 : 0, (n + list.length) * 960 - (last ? trim : 0), list));
  }
  return pages;
}
const opus = (options?: Parameters<typeof opusFile>[0]) => parseAudio(toBytes(opusFile(options)));
const written = async (blob: Blob) => toPages(new Uint8Array(await blob.arrayBuffer()));
const preSkipOf = (pages: Page[]) => pages[0].body[10] | (pages[0].body[11] << 8);

describe('Opus in Ogg', () => {
  it('leaves the pre-skip and the end padding out of the length', () => {
    expect(opus({ trim: 500 }).duration * 48000).toBeCloseTo(50 * 960 - 312 - 500, 5);
  });

  it('keeps every sample when a file is cut, wherever the cuts fall', async () => {
    for (const preSkip of [0, 312, 3840, 5000]) {
      const track = opus({ first: head({ preSkip }), trim: 700 });
      const edges = [0, 0.013, 0.2, 0.21, 0.5, track.duration];
      let total = 0;
      for (let i = 1; i < edges.length; i++) {
        const frames = framesBetween(track, edges[i - 1], edges[i]);
        if (frames.length) total += (await reparse(write([{ track, frames }]))).duration;
      }
      expect(total).toBeCloseTo(track.duration, 6);
    }
  });

  it('starts a cut 80 ms early and hides that part in the pre-skip', async () => {
    const track = opus();
    const frames = framesBetween(track, 0.5, 0.7);
    const blob = write([{ track, frames }]);
    expect(blob.type).toBe('audio/ogg');
    const pages = await written(blob);
    expect(preSkipOf(pages)).toBe(3840);
    const cut = await reparse(blob);
    expect(cut.frames.length).toBe(frames.length + 4);
    expect(cut.duration).toBeCloseTo(0.2, 6);
    const packet = (t: typeof track, i: number) => t.bytes.subarray(t.frames[i].offset, t.frames[i].offset + t.frames[i].size);
    expect(packet(cut, 4)).toEqual(packet(track, track.frames.indexOf(frames[0])));
  });

  it('puts a file that was cut back together without repeating anything', async () => {
    const track = opus({ trim: 100 });
    const parts = [0, 0.3, 0.6].map((start, i) => write([{ track, frames: framesBetween(track, start, [0.3, 0.6, track.duration][i]) }]));
    const again = await Promise.all(parts.map(reparse));
    const whole = await reparse(write(again.map((t) => ({ track: t, frames: t.frames }))));
    expect(whole.duration).toBe(track.duration);
    expect(whole.frames.map((f) => whole.bytes[f.offset + 1])).toEqual(track.frames.map((_, i) => i));
  });

  it('writes well-formed pages: flags, order, one serial and positions that only grow', async () => {
    const track = opus({ packets: 300, trim: 100 });
    const pages = await written(write([{ track, frames: track.frames }]));
    expect(pages.map((p) => p.sequence)).toEqual(pages.map((_, i) => i));
    expect(new Set(pages.map((p) => p.serial)).size).toBe(1);
    expect(pages.map((p) => p.flags)).toEqual(pages.map((_, i) => (i === 0 ? 2 : i === pages.length - 1 ? 4 : 0)));
    expect(pages[0].lacing).toEqual([19]);
    expect(pages.slice(0, 2).map((p) => p.granule)).toEqual([0, 0]);
    const positions = pages.slice(2).map((p) => p.granule);
    expect(positions).toEqual([...positions].sort((a, b) => a - b));
    expect(positions.at(-1)).toBe(300 * 960 - 100);
  });

  it('reads and writes packets that run over several pages', async () => {
    // A page holds at most 65,025 bytes, so two packets of 70,000 need four pages.
    const track = opus({ packets: 2 });
    track.bytes = new Uint8Array(140_000);
    track.frames.forEach((f, i) => Object.assign(f, { offset: i * 70_000, size: 70_000 }));
    track.bytes[0] = track.bytes[70_000] = 0xf8;
    const blob = write([{ track, frames: track.frames }]);
    const pages = await written(blob);
    expect(pages.slice(2).map((p) => p.flags & 1)).toEqual([0, 1, 0, 1]);
    expect(pages.slice(2).map((p) => p.granule)).toEqual([-1, 960, -1, 1920]);
    expect((await reparse(blob)).frames.map((f) => f.size)).toEqual([70_000, 70_000]);
  });

  it('reads a stream whose positions do not start at zero', () => {
    const pages = opusFile({ trim: 100 }).map((p, i) => (i > 1 ? { ...p, granule: p.granule + 480_000 } : p));
    expect(parseAudio(toBytes(pages)).duration * 48000).toBeCloseTo(50 * 960 - 312 - 100, 5);
  });

  it('keeps what is there when the last page was cut short', () => {
    const bytes = toBytes(opusFile());
    expect(parseAudio(bytes.subarray(0, bytes.length - 20)).frames).toHaveLength(40);
  });

  it('joins files with the same channels, volume and layout, and says why others can’t be joined', async () => {
    const [mono, stereo] = [opus(), opus({ first: head({ channels: 2 }) })];
    const join = (...tracks: (typeof mono)[]) => write(tracks.map((track) => ({ track, frames: track.frames })));
    const pages = await written(join(mono, opus({ first: head({ preSkip: 400 }) })));
    expect(new Set(pages.map((p) => p.serial)).size).toBe(1);
    expect(pages.filter((p) => p.flags & 6).map((p) => p.sequence)).toEqual([0, pages.length - 1]);
    expect(parseAudio(toBytes(pages)).frames).toHaveLength(100);
    expect((await reparse(join(stereo, stereo))).channels).toBe(2);
    expect(() => join(mono, stereo)).toThrow('AUDIO_CHANNELS');
    expect(() => join(stereo, mono)).toThrow('AUDIO_CHANNELS');
    expect(() => join(mono, opus({ first: head({ gain: -256 }) }))).toThrow('AUDIO_MISMATCH');
    const layout = head({ channels: 2 });
    layout[18] = 1;
    expect(() => join(stereo, opus({ first: new Uint8Array([...layout, 1, 1, 0, 1]) }))).toThrow('AUDIO_MISMATCH');
    expect(() => join(mono, load('tone.mp3'))).toThrow('AUDIO_MIXED');
  });

  it('refuses other Ogg files and damaged ones instead of writing something wrong', () => {
    const good = opusFile();
    const edit = (change: (pages: Page[]) => Page[] | void) => {
      const pages = good.map((p) => ({ ...p, body: p.body.slice(), lacing: [...p.lacing] }));
      return toBytes(change(pages) ?? pages);
    };
    const flipped = toBytes(good);
    flipped[300] ^= 1;
    const cases: Record<string, Uint8Array> = {
      vorbis: edit((p) => void p[0].body.set([1, ...Buffer.from('vorbis')])),
      'flac in ogg': edit((p) => void p[0].body.set([0x7f, ...Buffer.from('FLAC')])),
      'a second stream inside': edit((p) => void (p[3].serial = 8)),
      'two files one after the other': new Uint8Array([...toBytes(good), ...toBytes(good)]),
      'a failed checksum': flipped,
      'a missing page': edit((p) => p.filter((_, i) => i !== 3)),
      'a missing header': edit((p) => p.filter((_, i) => i !== 1)),
      'headers only': edit((p) => p.slice(0, 2)),
      'a continued packet with no beginning': edit((p) => void (p[3].flags = 1)),
      'an empty packet': edit((p) => void ((p[3].lacing[0] = 0), (p[3].body = p[3].body.slice(40)))),
      'a packet with no frames': edit((p) => void p[3].body.set([0xfb, 0])),
      'a packet over 120 ms': edit((p) => void p[3].body.set([0xfb, 7])),
      'an unknown version': edit((p) => void (p[0].body[8] = 0x10)),
      'no channels': edit((p) => void (p[0].body[9] = 0)),
      'only a page header': toBytes(good).subarray(0, 27),
      'only the magic word': toBytes(good).subarray(0, 4),
    };
    for (const [name, bytes] of Object.entries(cases)) expect(() => parseAudio(bytes), name).toThrow('AUDIO_UNSUPPORTED');
  });
});

interface WavOptions {
  tag?: number;
  channels?: number;
  rate?: number;
  bits?: number;
  /** For the extensible header: the real format and the speaker mask. */
  real?: [number, number];
  samples?: number;
  /** What the data chunk says its size is, when that isn't true. */
  says?: number;
  before?: number[];
  after?: number[];
}

/** A WAV file whose bytes count up, so a cut in the wrong place shows. */
function wavFile({ tag = 1, channels = 1, rate = 8000, bits = 16, real, samples = 8000, says, before = [], after = [] }: WavOptions = {}) {
  const le = (n: number, size: number) => Array.from({ length: size }, (_, i) => Math.floor(n / 256 ** i) % 256);
  const align = channels * Math.ceil(bits / 8);
  const guid = [0, 0, 0, 0, 0x10, 0, 0x80, 0, 0, 0xaa, 0, 0x38, 0x9b, 0x71];
  const fmt = [...le(tag, 2), ...le(channels, 2), ...le(rate, 4), ...le(rate * align, 4), ...le(align, 2), ...le(bits, 2)];
  if (real) fmt.push(...le(22, 2), ...le(bits, 2), ...le(real[1], 4), ...le(real[0], 2), ...guid);
  const data = Array.from({ length: samples * align }, (_, i) => i % 251);
  const body = [...Buffer.from('WAVE'), ...before, ...Buffer.from('fmt '), ...le(fmt.length, 4), ...fmt, ...Buffer.from('data'), ...le(says ?? data.length, 4), ...data, ...after];
  return new Uint8Array([...Buffer.from('RIFF'), ...le(body.length, 4), ...body]);
}
const wav = (options?: WavOptions) => parseAudio(wavFile(options));
const sound = (track: ReturnType<typeof wav>) => track.frames.flatMap((f) => [...track.bytes.subarray(f.offset, f.offset + f.size)]);

describe('WAV', () => {
  const kinds: Record<string, WavOptions> = {
    '8-bit': { bits: 8 },
    '16-bit stereo at 44.1 kHz': { channels: 2, rate: 44100 },
    '20-bit in 3 bytes': { bits: 20 },
    '24-bit extensible stereo': { tag: 0xfffe, real: [1, 3], channels: 2, bits: 24 },
    '32-bit float': { tag: 3, bits: 32 },
    'A-law': { tag: 6, bits: 8 },
    'mu-law': { tag: 7, bits: 8 },
    '5.1 at 11,025 Hz': { tag: 0xfffe, real: [1, 0x3f], channels: 6, bits: 24, rate: 11025 },
  };
  for (const [name, options] of Object.entries(kinds)) {
    it(`cuts and rejoins ${name} without losing or moving a sample`, async () => {
      // An odd number of samples, so 8-bit and 24-bit data ends on an odd byte.
      const track = wav({ ...options, samples: 8001 });
      const edges = [0, 0.013, 0.1, 0.333, track.duration];
      const parts = [];
      for (let i = 1; i < edges.length; i++) {
        const frames = framesBetween(track, edges[i - 1], edges[i]);
        if (frames.length) parts.push(await reparse(write([{ track, frames }])));
      }
      expect(parts.length).toBeGreaterThan(2);
      const whole = await reparse(write(parts.map((t) => ({ track: t, frames: t.frames }))));
      expect(whole).toMatchObject({ duration: track.duration, sampleRate: track.sampleRate, channels: track.channels });
      expect(sound(whole)).toEqual(sound(track));
    });
  }

  it('writes the plain header back exactly, and pads and counts where the format asks for it', async () => {
    const bytes = async (options: WavOptions) => {
      const track = wav(options);
      const blob = write([{ track, frames: track.frames }]);
      expect(blob.type).toBe('audio/wav');
      return Buffer.from(await blob.arrayBuffer());
    };
    expect(await bytes({})).toEqual(Buffer.from(wavFile()));
    const odd = await bytes({ bits: 8, samples: 801 });
    expect(odd.length).toBe(44 + 801 + 1);
    expect([odd.readUInt32LE(4), odd.readUInt32LE(40)]).toEqual([odd.length - 8, 801]);
    const float = await bytes({ tag: 3, bits: 32, channels: 2, samples: 500 });
    expect(float.toString('latin1', 36, 40)).toBe('fact');
    expect(float.readUInt32LE(44)).toBe(500);
  });

  it('skips other chunks, and reads recordings that were stopped short', () => {
    const list = [...Buffer.from('LIST'), 3, 0, 0, 0, 1, 2, 3, 0]; // an odd size, so one byte of padding
    const plain = sound(wav());
    expect(sound(wav({ before: list, after: list }))).toEqual(plain);
    for (const says of [0, 0xffffffff, 999_999]) expect(sound(wav({ says })), `${says}`).toEqual(plain);
    // Half a sample at the end is dropped.
    expect(parseAudio(wavFile({ says: 0 }).subarray(0, -1)).duration).toBe(7999 / 8000);
  });

  it('joins files with the same format, and says why others can’t be joined', async () => {
    const join = (...tracks: ReturnType<typeof wav>[]) => write(tracks.map((track) => ({ track, frames: track.frames })));
    // The same sound format, written with the plain and the extensible header.
    expect((await reparse(join(wav(), wav({ tag: 0xfffe, real: [1, 4] })))).duration).toBe(2);
    expect(() => join(wav(), wav({ channels: 2 }))).toThrow('AUDIO_CHANNELS');
    expect(() => join(wav(), wav({ rate: 16000 }))).toThrow('AUDIO_MISMATCH');
    expect(() => join(wav(), wav({ bits: 24 }))).toThrow('AUDIO_MISMATCH');
    expect(() => join(wav({ bits: 32 }), wav({ bits: 32, tag: 3 }))).toThrow('AUDIO_MISMATCH');
    const four = (speakers: number) => wav({ tag: 0xfffe, real: [1, speakers], channels: 4 });
    expect(() => join(four(0x33), four(0x107))).toThrow('AUDIO_MISMATCH');
    expect(() => join(wav(), load('tone.mp3'))).toThrow('AUDIO_MIXED');
    // 4 GB, as the same 64 MB block 64 times.
    const track = { ...wav(), bytes: new Uint8Array(2 ** 26) };
    expect(() => write([{ track, frames: Array(64).fill({ ...track.frames[0], offset: 0, size: 2 ** 26 }) }])).toThrow('AUDIO_WAV_SIZE');
  });

  it('still reads MP3 sound in a WAV wrapper', () => {
    const mp3 = [...readFileSync(new URL('./fixtures/tone.mp3', import.meta.url))];
    const wrapped = new Uint8Array([...wavFile({ tag: 0x55, bits: 0, samples: 0 }), ...mp3]);
    expect(parseAudio(wrapped)).toMatchObject({ kind: 'mp3', duration: load('tone.mp3').duration });
  });

  it('refuses compressed and damaged files instead of writing something wrong', () => {
    const cases: Record<string, Uint8Array> = {
      adpcm: wavFile({ tag: 2, bits: 4 }),
      'adpcm in the extensible header': wavFile({ tag: 0xfffe, real: [2, 4], bits: 4 }),
      'an extensible header cut short': wavFile({ tag: 0xfffe }),
      'no channels': wavFile({ channels: 0 }),
      'no sample rate': wavFile({ rate: 0 }),
      'no bits': wavFile({ bits: 0 }),
      'no sound': wavFile({ samples: 0 }),
      'no format': new Uint8Array([...wavFile().subarray(0, 12), ...wavFile().subarray(36)]),
      'only the format': wavFile().subarray(0, 36),
      'only the magic words': wavFile().subarray(0, 12),
    };
    for (const [name, bytes] of Object.entries(cases)) expect(() => parseAudio(bytes), name).toThrow('AUDIO_UNSUPPORTED');
  });
});

describe('times', () => {
  it('formats and reads timestamps the way people type them', () => {
    expect(formatTime(0)).toBe('0:00.0');
    expect(formatTime(247.5)).toBe('4:07.5');
    expect(formatTime(3903.2)).toBe('1:05:03.2');
    expect(parseTime('4:07.5')).toBe(247.5);
    expect(parseTime('1:05:03')).toBe(3903);
    expect(parseTime('90')).toBe(90);
    expect(parseTime('1,5')).toBe(1.5);
    expect(parseTime('abc')).toBeNaN();
    expect(parseTime('1:2:3:4')).toBeNaN();
  });
});
