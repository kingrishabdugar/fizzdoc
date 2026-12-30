// Lossless cutting and joining for MP3, M4A, Opus and WAV. MP3 is cut at frame boundaries; M4A (AAC or ALAC in
// an MP4 box structure) is re-packaged sample by sample, Opus (in an Ogg file) packet by packet, and WAV in
// 20 ms blocks.
// Nothing is re-encoded, so quality is untouched and it works the same in every browser. Tags (title,
// artist, cover art) are not carried over.

export class AudioError extends Error {
  constructor(
    readonly code: 'AUDIO_UNSUPPORTED' | 'AUDIO_MIXED' | 'AUDIO_MISMATCH' | 'AUDIO_CHANNELS' | 'AUDIO_EMPTY' | 'AUDIO_WAV_SIZE',
    readonly detail = '',
  ) {
    super(code);
  }
}

export interface Frame {
  offset: number;
  size: number;
  /** Start time in seconds. */
  time: number;
  duration: number;
  /** M4A only: duration in the track's timescale, as written back to the file. */
  units?: number;
  /** Opus only: where the packet starts in the decoded stream, in 48 kHz samples (pre-skip included). */
  start?: number;
}

export interface Track {
  kind: 'mp3' | 'm4a' | 'opus' | 'wav';
  bytes: Uint8Array;
  frames: Frame[];
  duration: number;
  sampleRate: number;
  channels: number;
  /** M4A only: the sample description box, its timescale and a codec fingerprint for joining. */
  m4a?: { stsd: Uint8Array; timescale: number; codec: string };
  /** Opus only: the OpusHead packet, and the part of the decoded stream that is meant to be heard. */
  opus?: { head: Uint8Array; preSkip: number; end: number };
  /** WAV only: the format chunk, the bytes in one sample of every channel, and what must match for joining. */
  wav?: { fmt: Uint8Array; align: number; codec: string };
}

// ---------------------------------------------------------------------------------------------
// MP3
// ---------------------------------------------------------------------------------------------

const KBPS: Record<string, number[]> = {
  v1l1: [0, 32, 64, 96, 128, 160, 192, 224, 256, 288, 320, 352, 384, 416, 448],
  v1l2: [0, 32, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 384],
  v1l3: [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320],
  v2l1: [0, 32, 48, 56, 64, 80, 96, 112, 128, 144, 160, 176, 192, 224, 256],
  v2l23: [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160],
};
const RATES = [[11025, 12000, 8000], [], [22050, 24000, 16000], [44100, 48000, 32000]];

/** Decodes the MPEG audio frame header at `i`, or null when there isn't one. */
export function mp3Header(b: Uint8Array, i: number) {
  if (i + 4 > b.length || b[i] !== 0xff || (b[i + 1] & 0xe0) !== 0xe0) return null;
  const version = (b[i + 1] >> 3) & 3; // 0: MPEG 2.5, 2: MPEG 2, 3: MPEG 1
  const layer = (b[i + 1] >> 1) & 3; // 1: III, 2: II, 3: I
  const index = b[i + 2] >> 4;
  const rateIndex = (b[i + 2] >> 2) & 3;
  if (version === 1 || layer === 0 || index === 0 || index === 15 || rateIndex === 3) return null;
  const v1 = version === 3;
  const table = v1 ? ['', 'v1l3', 'v1l2', 'v1l1'][layer] : layer === 3 ? 'v2l1' : 'v2l23';
  const bitrate = KBPS[table][index] * 1000;
  const sampleRate = RATES[version][rateIndex];
  const samples = layer === 3 ? 384 : layer === 2 || v1 ? 1152 : 576;
  const padding = (b[i + 2] >> 1) & 1;
  const size = layer === 3 ? (Math.floor((12 * bitrate) / sampleRate) + padding) * 4 : Math.floor((samples / 8) * bitrate / sampleRate) + padding;
  return { size, samples, sampleRate, channels: b[i + 3] >> 6 === 3 ? 1 : 2 };
}

const ascii = (b: Uint8Array, at: number, length: number) => String.fromCharCode(...b.subarray(at, at + length));

function parseMp3(bytes: Uint8Array): Track | null {
  let start = 0;
  // ID3v2 tags (possibly several) sit in front of the audio.
  while (ascii(bytes, start, 3) === 'ID3' && start + 10 <= bytes.length) {
    const size = ((bytes[start + 6] & 0x7f) << 21) | ((bytes[start + 7] & 0x7f) << 14) | ((bytes[start + 8] & 0x7f) << 7) | (bytes[start + 9] & 0x7f);
    start += 10 + size + (bytes[start + 5] & 0x10 ? 10 : 0);
  }
  const end = bytes.length >= 128 && ascii(bytes, bytes.length - 128, 3) === 'TAG' ? bytes.length - 128 : bytes.length;
  const frames: Frame[] = [];
  let time = 0;
  let sampleRate = 0;
  let channels = 0;
  for (let i = start; i < end; ) {
    const h = mp3Header(bytes, i);
    // A real frame is followed by another one (or the end), which rules out stray 0xFF bytes.
    if (!h || h.size < 5 || i + h.size > end || (i + h.size < end - 4 && !mp3Header(bytes, i + h.size))) {
      i++;
      continue;
    }
    // The first frame may be a Xing/Info/VBRI header describing the old file: drop it.
    const info = !frames.length && (/Xing|Info/.test(ascii(bytes, i + 4, 40)) || ascii(bytes, i + 36, 4) === 'VBRI');
    if (!info && (!sampleRate || h.sampleRate === sampleRate)) {
      sampleRate ||= h.sampleRate;
      channels ||= h.channels;
      frames.push({ offset: i, size: h.size, time, duration: h.samples / h.sampleRate });
      time += h.samples / h.sampleRate;
    }
    i += h.size;
  }
  return frames.length > 3 ? { kind: 'mp3', bytes, frames, duration: time, sampleRate, channels } : null;
}

// ---------------------------------------------------------------------------------------------
// M4A (MP4 box structure)
// ---------------------------------------------------------------------------------------------

interface Box {
  type: string;
  /** First byte after the header. */
  start: number;
  end: number;
  /** First byte of the header, for copying whole boxes. */
  at: number;
}

function children(b: Uint8Array, start: number, end: number): Box[] {
  const view = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const list: Box[] = [];
  for (let at = start; at + 8 <= end; ) {
    let size = view.getUint32(at);
    let header = 8;
    if (size === 1) {
      size = Number(view.getBigUint64(at + 8));
      header = 16;
    } else if (size === 0) size = end - at;
    if (size < header || at + size > end) break;
    list.push({ type: ascii(b, at + 4, 4), start: at + header, end: at + size, at });
    at += size;
  }
  return list;
}

const child = (b: Uint8Array, box: Box | undefined, type: string) => (box ? children(b, box.start, box.end).find((c) => c.type === type) : undefined);

/** Walks a path of box types, e.g. ['mdia', 'minf', 'stbl']. */
const path = (b: Uint8Array, box: Box | undefined, types: string[]) => types.reduce<Box | undefined>((at, type) => child(b, at, type), box);

/** The AudioSpecificConfig inside an esds box (the bytes that must match for two files to be joined). */
function codecOf(b: Uint8Array, stsd: Box): string {
  const entry = children(b, stsd.start + 8, stsd.end)[0];
  if (!entry) return '';
  const fourcc = entry.type;
  const view = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const channels = view.getUint16(entry.start + 16);
  const rate = view.getUint32(entry.start + 24) >>> 16;
  let config = '';
  const esds = children(b, entry.start + 28, entry.end).find((c) => c.type === 'esds');
  if (esds) {
    // ES_Descriptor (3) > DecoderConfigDescriptor (4) > DecoderSpecificInfo (5); lengths are 7-bit varints.
    for (let i = esds.start + 4; i < esds.end - 1; ) {
      const tag = b[i++];
      let length = 0;
      for (let n = 0; n < 4; n++) {
        const byte = b[i++];
        length = (length << 7) | (byte & 0x7f);
        if (!(byte & 0x80)) break;
      }
      if (tag === 3) i += 3; // ES_ID + flags
      else if (tag === 4) i += 13; // objectType, streamType, buffer size, bitrates
      else if (tag === 5) {
        config = [...b.subarray(i, i + length)].map((x) => x.toString(16).padStart(2, '0')).join('');
        break;
      } else i += length;
    }
  }
  return `${fourcc}/${channels}/${rate}/${config}`;
}

function parseM4a(bytes: Uint8Array): Track | null {
  const top = children(bytes, 0, bytes.length);
  if (top[0]?.type !== 'ftyp') return null;
  const moov = top.find((box) => box.type === 'moov');
  if (!moov) throw new AudioError('AUDIO_UNSUPPORTED');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const trak = children(bytes, moov.start, moov.end)
    .filter((box) => box.type === 'trak')
    .find((box) => {
      const hdlr = path(bytes, box, ['mdia', 'hdlr']);
      return hdlr && ascii(bytes, hdlr.start + 8, 4) === 'soun';
    });
  const mdhd = path(bytes, trak, ['mdia', 'mdhd']);
  const stbl = path(bytes, trak, ['mdia', 'minf', 'stbl']);
  const box = (type: string) => child(bytes, stbl, type);
  const [stsd, stts, stsc, stsz] = ['stsd', 'stts', 'stsc', 'stsz'].map(box);
  const stco = box('stco') ?? box('co64');
  // Fragmented files (some recorders write these) keep their samples elsewhere.
  if (!mdhd || !stsd || !stts || !stsc || !stsz || !stco) throw new AudioError('AUDIO_UNSUPPORTED');
  const timescale = view.getUint32(mdhd.start + (bytes[mdhd.start] === 1 ? 20 : 12));

  const durations: number[] = [];
  for (let i = 0, n = view.getUint32(stts.start + 4); i < n; i++) {
    const count = view.getUint32(stts.start + 8 + i * 8);
    const delta = view.getUint32(stts.start + 12 + i * 8);
    for (let k = 0; k < count; k++) durations.push(delta);
  }
  const fixedSize = view.getUint32(stsz.start + 4);
  const count = view.getUint32(stsz.start + 8);
  const sizes = Array.from({ length: count }, (_, i) => fixedSize || view.getUint32(stsz.start + 12 + i * 4));
  const wide = stco.type === 'co64';
  const offsets = Array.from({ length: view.getUint32(stco.start + 4) }, (_, i) =>
    wide ? Number(view.getBigUint64(stco.start + 8 + i * 8)) : view.getUint32(stco.start + 8 + i * 4),
  );
  const runs = Array.from({ length: view.getUint32(stsc.start + 4) }, (_, i) => ({
    first: view.getUint32(stsc.start + 8 + i * 12) - 1,
    perChunk: view.getUint32(stsc.start + 12 + i * 12),
  }));
  if (!count || !offsets.length || !runs.length) throw new AudioError('AUDIO_UNSUPPORTED');

  const frames: Frame[] = [];
  let sample = 0;
  let time = 0;
  for (let chunk = 0; chunk < offsets.length && sample < count; chunk++) {
    const run = runs.findLast((r) => r.first <= chunk) ?? runs[0];
    let offset = offsets[chunk];
    for (let k = 0; k < run.perChunk && sample < count; k++, sample++) {
      const units = durations[sample] ?? durations[durations.length - 1];
      if (offset + sizes[sample] > bytes.length) throw new AudioError('AUDIO_UNSUPPORTED');
      frames.push({ offset, size: sizes[sample], time, duration: units / timescale, units });
      offset += sizes[sample];
      time += units / timescale;
    }
  }
  const codec = codecOf(bytes, stsd);
  const [, channels, rate] = codec.split('/');
  return {
    kind: 'm4a',
    bytes,
    frames,
    duration: time,
    sampleRate: Number(rate) || timescale,
    channels: Number(channels) || 2,
    m4a: { stsd: bytes.slice(stsd.at, stsd.end), timescale, codec },
  };
}

// ---------------------------------------------------------------------------------------------
// Opus in Ogg (RFC 3533 pages, RFC 7845 mapping). Positions always count 48 kHz samples.
// ---------------------------------------------------------------------------------------------

const PAGE = { continued: 1, first: 2, last: 4 };
/** An Opus decoder needs 80 ms of sound to settle after a jump. */
const PRE_ROLL = 3840;

const CRC = Uint32Array.from({ length: 256 }, (_, i) => {
  let crc = i << 24;
  for (let bit = 0; bit < 8; bit++) crc = (crc << 1) ^ (crc < 0 ? 0x04c11db7 : 0);
  return crc;
});
/** The checksum of a page, counting its own checksum field (bytes 22 to 25) as zero. */
function pageCrc(page: Uint8Array) {
  let crc = 0;
  for (let i = 0; i < page.length; i++) crc = (crc << 8) ^ CRC[(crc >>> 24) ^ (i >= 22 && i < 26 ? 0 : page[i])];
  return crc >>> 0;
}

/** How many samples a packet decodes to, or 0 when it isn't a valid Opus packet (RFC 6716, section 3.1). */
function opusSamples(packet: Uint8Array) {
  if (!packet.length) return 0;
  const config = packet[0] >> 3;
  const size = config < 12 ? [480, 960, 1920, 2880][config & 3] : config < 16 ? [480, 960][config & 1] : [120, 240, 480, 960][config & 3];
  const code = packet[0] & 3;
  const total = size * (code === 0 ? 1 : code < 3 ? 2 : packet[1] & 63);
  return total <= 5760 ? total : 0;
}

function parseOpus(bytes: Uint8Array): Track | null {
  if (ascii(bytes, 0, 4) !== 'OggS') return null;
  // Vorbis or FLAC in Ogg, several streams in one file, or damage: say so rather than write a broken file.
  const check = (ok: boolean) => {
    if (!ok) throw new AudioError('AUDIO_UNSUPPORTED');
  };
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const packets: Uint8Array[] = [];
  let pending: Uint8Array[] = []; // the packet being read, which can run over several pages
  let total = 0; // samples in the packets so far
  let origin: number | undefined; // a recording of a live stream doesn't start at position 0
  let end = 0;
  let at = 0;
  let done = false;
  for (let sequence = 0; !done && ascii(bytes, at, 4) === 'OggS' && at + 27 <= bytes.length; sequence++) {
    const table = bytes.subarray(at + 27, at + 27 + bytes[at + 26]);
    let from = at + 27 + table.length;
    const next = table.reduce((sum, n) => sum + n, from);
    if (next > bytes.length) break;
    const flags = bytes[at + 5];
    check(bytes[at + 4] === 0 && view.getUint32(at + 22, true) === pageCrc(bytes.subarray(at, next)));
    check(view.getUint32(at + 14, true) === view.getUint32(14, true) && view.getUint32(at + 18, true) === view.getUint32(18, true) + sequence);
    check(!!(flags & PAGE.first) === !sequence && !!(flags & PAGE.continued) === !!pending.length);
    const before = total;
    for (const size of table) {
      pending.push(bytes.subarray(from, from + size));
      from += size;
      if (size === 255) continue;
      const packet = concat(pending);
      pending = [];
      if (packets.length > 1) {
        const samples = opusSamples(packet);
        check(samples > 0);
        total += samples;
      } else check(ascii(packet, 0, 8) === ['OpusHead', 'OpusTags'][packets.length]);
      packets.push(packet);
    }
    done = !!(flags & PAGE.last);
    end = total;
    if (total > before) {
      const position = Number(view.getBigInt64(at + 6, true));
      origin ??= done ? 0 : Math.max(0, position - total);
      // Only the last page may end early: that trims the encoder's padding.
      const padding = total - (position - origin);
      if (done && padding > 0 && padding <= total - before) end -= padding;
    }
    at = next;
  }
  // Another page further on means a damaged page here, or a second stream after the first.
  for (let i = done ? at : at + 1; i < bytes.length; i++) check(bytes[i] !== 0x4f || ascii(bytes, i, 4) !== 'OggS');

  const head = packets[0];
  check(packets.length > 2 && head.length >= 19 && head[8] >> 4 === 0 && head[9] > 0 && (head[18] ? head.length >= 21 + head[9] : head[9] < 3));
  const preSkip = head[10] | (head[11] << 8);
  check(end > preSkip);
  const frames: Frame[] = [];
  let offset = head.length + packets[1].length;
  let start = 0;
  for (const packet of packets.slice(2)) {
    if (start >= end) break;
    const samples = opusSamples(packet);
    // Times cover only what is heard, so parts add up exactly.
    const [heard, stop] = [Math.max(start, preSkip), Math.max(Math.min(start + samples, end), preSkip)];
    frames.push({ offset, size: packet.length, time: (heard - preSkip) / 48000, duration: (stop - heard) / 48000, start });
    offset += packet.length;
    start += samples;
  }
  // Packets can be split over pages, so the track holds them joined up instead of the file as it was.
  return { kind: 'opus', bytes: concat(packets), frames, duration: (end - preSkip) / 48000, sampleRate: 48000, channels: head[9], opus: { head, preSkip, end } };
}

function writeOpus(selected: { track: Track; frames: Frame[] }[]) {
  // Packets that are all pre-skip are never heard; joined on, they would repeat 80 ms of an earlier cut.
  const parts = selected.map(({ track, frames }) => ({ track, frames: frames.filter((f) => f.duration) })).filter((p) => p.frames.length);
  const packets: Uint8Array[] = [];
  const add = ({ bytes }: Track, frames: Frame[]) => frames.forEach((f) => packets.push(bytes.subarray(f.offset, f.offset + f.size)));
  const [first, last] = [parts[0], parts[parts.length - 1]];
  // Start a little early and hide that in the pre-skip, so the decoder has settled when the cut begins.
  // Only the start of a file can hide sound, so later parts follow on without it.
  const { head, preSkip } = first.track.opus!;
  const all = first.track.frames;
  const heard = Math.max(first.frames[0].start!, preSkip);
  const index = all.indexOf(first.frames[0]);
  let from = index;
  while (from > 0 && heard - all[from].start! < PRE_ROLL) from--;
  const skip = heard - all[from].start!;
  add(first.track, all.slice(from, index));
  for (const { track, frames } of parts) add(track, frames);
  const final = last.frames[last.frames.length - 1];
  const padding = Math.max(0, final.start! + opusSamples(packets[packets.length - 1]) - last.track.opus!.end);

  const header = head.slice();
  header.set([skip & 255, skip >> 8], 10);

  const pages: Uint8Array[] = [];
  const serial = Math.floor(Math.random() * 2 ** 32);
  let table: number[] = [];
  let body: Uint8Array[] = [];
  let flags = PAGE.first;
  let position = -1; // -1: no packet ends on this page
  const flush = () => {
    const page = concat([text('OggS'), zeros(23), new Uint8Array(table), ...body]);
    const view = new DataView(page.buffer);
    page[5] = flags;
    page[26] = table.length;
    view.setBigInt64(6, BigInt(position), true);
    view.setUint32(14, serial, true);
    view.setUint32(18, pages.length, true);
    view.setUint32(22, pageCrc(page), true);
    pages.push(page);
    [table, body, flags, position] = [[], [], 0, -1];
  };
  const put = (packet: Uint8Array, end: number) => {
    for (let at = 0; at <= packet.length; at += 255) {
      if (table.length === 255) {
        flush();
        if (at) flags = PAGE.continued;
      }
      const piece = packet.subarray(at, at + 255);
      table.push(piece.length);
      body.push(piece);
    }
    position = end;
  };
  put(header, 0);
  flush();
  put(concat([text('OpusTags'), new Uint8Array([7, 0, 0, 0]), text('fizzdoc'), zeros(4)]), 0);
  flush();
  let total = 0;
  let pageStart = 0;
  packets.forEach((packet, i) => {
    // About a second to a page, and no packet split over two pages unless it has to be.
    if (table.length && (total - pageStart >= 48000 || table.length + packet.length / 255 >= 255)) {
      flush();
      pageStart = total;
    }
    total += opusSamples(packet);
    put(packet, i === packets.length - 1 ? total - padding : total);
  });
  flags |= PAGE.last;
  flush();
  return concat(pages);
}

// ---------------------------------------------------------------------------------------------
// WAV (RIFF chunks around uncompressed samples)
// ---------------------------------------------------------------------------------------------

function parseWav(bytes: Uint8Array): Track | null {
  if (ascii(bytes, 0, 4) !== 'RIFF' || ascii(bytes, 8, 4) !== 'WAVE') return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let fmt = new Uint8Array();
  let offset = 0;
  let length = 0;
  for (let at = 12; at + 8 <= bytes.length && !offset; ) {
    const type = ascii(bytes, at, 4);
    const size = view.getUint32(at + 4, true);
    at += 8;
    if (type === 'fmt ') fmt = bytes.slice(at, at + size - (size % 2));
    if (type === 'data') {
      offset = at;
      // A recorder that was stopped short leaves 0 or a size past the end: the sound is the rest of the file.
      length = Math.min(size || Infinity, bytes.length - at);
    }
    at += size + (size % 2);
  }
  if (fmt.length < 16) throw new AudioError('AUDIO_UNSUPPORTED');
  const f = new DataView(fmt.buffer);
  const [tag, channels, sampleRate, align, bits] = [f.getUint16(0, true), f.getUint16(2, true), f.getUint32(4, true), f.getUint16(12, true), f.getUint16(14, true)];
  if (tag === 0x50 || tag === 0x55) return null; // MPEG frames in a WAV wrapper: parseMp3 reads those
  // The extensible header holds the real format further on, and says which speaker each channel is for.
  const extensible = tag === 0xfffe && fmt.length >= 40;
  const format = extensible ? f.getUint16(24, true) : tag;
  const speakers = extensible && channels > 2 ? f.getUint32(20, true) : 0;
  const count = Math.floor(length / align);
  // PCM, float, A-law and mu-law. Compressed kinds (ADPCM, GSM) pack many samples into a block, so they can't be cut this way.
  const plain = [1, 3, 6, 7].includes(format) && align > 0 && align === channels * Math.ceil(bits / 8);
  if (!plain || !sampleRate || !count) throw new AudioError('AUDIO_UNSUPPORTED');
  const block = Math.ceil(sampleRate / 50);
  const frames: Frame[] = [];
  for (let i = 0; i < count; i += block) {
    const samples = Math.min(block, count - i);
    frames.push({ offset: offset + i * align, size: samples * align, time: i / sampleRate, duration: samples / sampleRate });
  }
  return { kind: 'wav', bytes, frames, duration: count / sampleRate, sampleRate, channels, wav: { fmt, align, codec: [format, sampleRate, bits, speakers].join('/') } };
}

function writeWav({ fmt, align, codec }: NonNullable<Track['wav']>, data: Uint8Array[]) {
  const size = data.reduce((sum, d) => sum + d.length, 0);
  // The sizes in the header are 32-bit; past that the file would say it is much shorter than it is.
  if (size > 0xffffff00) throw new AudioError('AUDIO_WAV_SIZE');
  const le = (n: number) => u32(n).reverse();
  // Formats other than PCM also need their length in a "fact" chunk.
  const fact = codec.startsWith('1/') ? [] : [text('fact'), le(4), le(size / align)];
  const chunks = concat([text('WAVEfmt '), le(fmt.length), fmt, ...fact, text('data'), le(size)]);
  return [text('RIFF'), le(chunks.length + size + (size % 2)), chunks, ...data, zeros(size % 2)];
}

// ---- writing ----

const u32 = (n: number) => new Uint8Array([n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]);
const u16 = (n: number) => new Uint8Array([n >>> 8, n & 255]);
const text = (s: string) => new TextEncoder().encode(s);
const zeros = (n: number) => new Uint8Array(n);

function concat(parts: Uint8Array[]) {
  const out = new Uint8Array(parts.reduce((sum, p) => sum + p.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

const box = (type: string, ...parts: Uint8Array[]) => {
  const body = concat(parts);
  return concat([u32(body.length + 8), text(type), body]);
};
const full = (type: string, flags: number, ...parts: Uint8Array[]) => box(type, u32(flags), ...parts);
const MATRIX = concat([u32(0x10000), u32(0), u32(0), u32(0), u32(0x10000), u32(0), u32(0), u32(0), u32(0x40000000)]);

/** A plain (non-fragmented) M4A with every sample in one chunk and the index up front. */
function writeM4a(stsd: Uint8Array, timescale: number, samples: { data: Uint8Array; duration: number }[]) {
  const total = samples.reduce((sum, s) => sum + s.duration, 0);
  const stts: Uint8Array[] = [];
  let runs = 0;
  for (let i = 0; i < samples.length; ) {
    let j = i;
    while (j < samples.length && samples[j].duration === samples[i].duration) j++;
    stts.push(u32(j - i), u32(samples[i].duration));
    runs++;
    i = j;
  }
  const moov = (offset: number) =>
    box(
      'moov',
      full('mvhd', 0, u32(0), u32(0), u32(timescale), u32(total), u32(0x10000), u16(0x100), zeros(10), MATRIX, zeros(24), u32(2)),
      box(
        'trak',
        full('tkhd', 3, u32(0), u32(0), u32(1), u32(0), u32(total), zeros(8), u16(0), u16(0), u16(0x100), u16(0), MATRIX, u32(0), u32(0)),
        box(
          'mdia',
          full('mdhd', 0, u32(0), u32(0), u32(timescale), u32(total), u16(0x55c4), u16(0)),
          full('hdlr', 0, u32(0), text('soun'), zeros(12), text('SoundHandler\0')),
          box(
            'minf',
            full('smhd', 0, u16(0), u16(0)),
            box('dinf', full('dref', 0, u32(1), full('url ', 1))),
            box(
              'stbl',
              stsd,
              full('stts', 0, u32(runs), ...stts),
              full('stsc', 0, u32(1), u32(1), u32(samples.length), u32(1)),
              full('stsz', 0, u32(0), u32(samples.length), ...samples.map((s) => u32(s.data.length))),
              full('stco', 0, u32(1), u32(offset)),
            ),
          ),
        ),
      ),
    );
  const ftyp = box('ftyp', text('M4A '), u32(0), text('M4A '), text('mp42'), text('isom'));
  const size = moov(0).length;
  const mdat = samples.map((s) => s.data);
  const mdatSize = mdat.reduce((sum, d) => sum + d.length, 0) + 8;
  return concat([ftyp, moov(ftyp.length + size + 8), u32(mdatSize), text('mdat'), ...mdat]);
}

// ---------------------------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------------------------

export function parseAudio(bytes: Uint8Array): Track {
  const track = parseM4a(bytes) ?? parseOpus(bytes) ?? parseWav(bytes) ?? parseMp3(bytes);
  if (!track) throw new AudioError('AUDIO_UNSUPPORTED');
  return track;
}

/** The frames of several tracks (or parts of them), written as one file of the tracks' kind. */
export function write(parts: { track: Track; frames: Frame[] }[]): Blob {
  const first = parts[0]?.track;
  if (!first || !parts.some((p) => p.frames.length)) throw new AudioError('AUDIO_EMPTY');
  if (parts.some((p) => p.track.kind !== first.kind)) throw new AudioError('AUDIO_MIXED');
  if ((first.opus || first.wav) && parts.some((p) => p.track.channels !== first.channels)) throw new AudioError('AUDIO_CHANNELS');
  // One Opus header has one volume and one channel layout (byte 16 on) for the whole file.
  const key = (t: Track) => (t.m4a ? t.m4a.codec : t.opus ? t.opus.head.subarray(16).join() : (t.wav?.codec ?? `${t.sampleRate}`));
  const odd = parts.find((p) => key(p.track) !== key(first));
  if (odd) throw new AudioError('AUDIO_MISMATCH', `${first.sampleRate / 1000} kHz / ${odd.track.sampleRate / 1000} kHz`);
  if (first.kind === 'opus') return new Blob([writeOpus(parts) as Uint8Array<ArrayBuffer>], { type: 'audio/ogg' });
  const samples = parts.flatMap(({ track, frames }) =>
    frames.map((f) => ({ data: track.bytes.subarray(f.offset, f.offset + f.size), duration: f.units ?? 0 })),
  );
  if (first.wav) return new Blob(writeWav(first.wav, samples.map((s) => s.data)) as Uint8Array<ArrayBuffer>[], { type: 'audio/wav' });
  if (first.kind === 'mp3') return new Blob(samples.map((s) => s.data as Uint8Array<ArrayBuffer>), { type: 'audio/mpeg' });
  const { stsd, timescale } = first.m4a!;
  return new Blob([writeM4a(stsd, timescale, samples) as Uint8Array<ArrayBuffer>], { type: 'audio/mp4' });
}

/** Frames that start inside [start, end) seconds. */
export const framesBetween = (track: Track, start: number, end: number) =>
  track.frames.filter((f) => f.time + f.duration / 2 > start && f.time + f.duration / 2 <= end);

export const extension = (track: Track) => track.kind;

/** "3 min" or "1 hr, 20 min" in the page's language, rounded the way people say it. */
export function sayTime(seconds: number) {
  const unit = (value: number, name: string) =>
    new Intl.NumberFormat(document.documentElement.lang, { style: 'unit', unit: name, unitDisplay: 'short' }).format(value);
  if (seconds < 55) return unit(Math.max(5, Math.ceil(seconds / 5) * 5), 'second');
  const minutes = Math.ceil(seconds / 60);
  if (minutes < 60) return unit(minutes, 'minute');
  return [unit(Math.floor(minutes / 60), 'hour'), ...(minutes % 60 ? [unit(minutes % 60, 'minute')] : [])].join(' ');
}

/** "1:05:03.2", "4:07.5" — how durations and cut points are shown and typed. */
export function formatTime(seconds: number, tenths = true) {
  const s = Math.max(0, seconds);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const secText = tenths ? sec.toFixed(1).padStart(4, '0') : String(Math.floor(sec)).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${secText}` : `${m}:${secText}`;
}

/** Reads "1:05:03.2", "4:07", "90" or "90.5" as seconds; NaN when it isn't a time. */
export function parseTime(value: string) {
  const parts = value.trim().replace(',', '.').split(':');
  if (parts.length > 3 || parts.some((p) => !/^\d+(\.\d+)?$/.test(p))) return NaN;
  return parts.reduce((sum, p) => sum * 60 + Number(p), 0);
}

/** Loudness peaks (0..1) at `perSecond` resolution, decoded ~15 s at a time so long files stay light. */
export async function peaks(track: Track, perSecond = 20, onProgress?: (fraction: number) => void): Promise<Float32Array> {
  const out = new Float32Array(Math.ceil(track.duration * perSecond) + 1);
  const context = new OfflineAudioContext(1, 1, 44100);
  for (let start = 0; start < track.duration; start += 15) {
    const frames = framesBetween(track, start, start + 15);
    if (!frames.length) continue;
    try {
      const buffer = await context.decodeAudioData(await write([{ track, frames }]).arrayBuffer());
      const data = buffer.getChannelData(0);
      const step = buffer.sampleRate / perSecond;
      const base = Math.round(frames[0].time * perSecond);
      for (let bin = 0; bin * step < data.length && base + bin < out.length; bin++) {
        let max = 0;
        for (let i = Math.floor(bin * step), stop = Math.min(data.length, (bin + 1) * step); i < stop; i++) max = Math.max(max, Math.abs(data[i]));
        out[base + bin] = max;
      }
    } catch {
      // A chunk the browser can't decode just shows as flat; cutting still works.
    }
    onProgress?.(Math.min(1, (start + 15) / track.duration));
  }
  return out;
}
