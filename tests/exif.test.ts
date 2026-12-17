import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { readExif, stripJpegMetadata } from '../src/engine/exif';
import { LocalError } from '../src/engine/local';

const ascii = (text: string) => new TextEncoder().encode(text);

const concat = (...parts: (Uint8Array | number[])[]) => {
  const arrays = parts.map((p) => (p instanceof Uint8Array ? p : Uint8Array.from(p)));
  const out = new Uint8Array(arrays.reduce((sum, a) => sum + a.length, 0));
  let offset = 0;
  for (const a of arrays) {
    out.set(a, offset);
    offset += a.length;
  }
  return out;
};

const segment = (marker: number, payload: Uint8Array) => {
  const out = new Uint8Array(payload.length + 4);
  out[0] = 0xff;
  out[1] = marker;
  out[2] = ((payload.length + 2) >> 8) & 0xff;
  out[3] = (payload.length + 2) & 0xff;
  out.set(payload, 4);
  return out;
};

const soi = new Uint8Array([0xff, 0xd8]);
const eoi = new Uint8Array([0xff, 0xd9]);
const sos = new Uint8Array([0xff, 0xda, 0x00, 0x04, 0x11, 0x22]);
const scan = new Uint8Array([0x01, 0x02, 0x03]);
const minimalJpeg = (...parts: (Uint8Array | number[])[]) => concat(soi, ...parts, eoi);
const sameBytes = (a: Uint8Array, b: Uint8Array) => {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
};
const containsText = (bytes: Uint8Array, text: string) => Buffer.from(bytes).includes(text);

/** A tiny EXIF block holding only Orientation 6 (stored sideways). */
const rotationOnlyExif = new Uint8Array([0xff, 0xe1, 0, 34, 0x45, 0x78, 0x69, 0x66, 0, 0, 0x4d, 0x4d, 0, 0x2a, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, 6, 0, 0, 0, 0, 0, 0]);

/** Builds a minimal valid JPEG containing an EXIF APP1 block (Make, Model, DateTime, GPS) and a COM block. */
function makeJpegWithExif(): Uint8Array {
  const buf = new ArrayBuffer(256);
  const view = new DataView(buf);
  const u8 = new Uint8Array(buf);
  const putStr = (off: number, str: string) => {
    for (let i = 0; i < str.length; i++) u8[off + i] = str.charCodeAt(i);
    u8[off + str.length] = 0;
  };
  // Little-endian TIFF header at offset 0
  u8[0] = 0x49; u8[1] = 0x49; // 'II'
  view.setUint16(2, 42, true);
  view.setUint32(4, 8, true); // IFD0 at 8

  // IFD0: 4 entries (Make, Model, DateTime, GPSInfo pointer)
  view.setUint16(8, 4, true);
  let e = 10;
  // Make (0x010f) -> "Canon\0" at 80
  view.setUint16(e, 0x010f, true); view.setUint16(e + 2, 2, true); view.setUint32(e + 4, 6, true); view.setUint32(e + 8, 80, true); e += 12;
  putStr(80, 'Canon');
  // Model (0x0110) -> "EOS R6\0" at 90
  view.setUint16(e, 0x0110, true); view.setUint16(e + 2, 2, true); view.setUint32(e + 4, 7, true); view.setUint32(e + 8, 90, true); e += 12;
  putStr(90, 'EOS R6');
  // DateTime (0x0132) -> "2026:10:18 14:30:00\0" at 100
  view.setUint16(e, 0x0132, true); view.setUint16(e + 2, 2, true); view.setUint32(e + 4, 20, true); view.setUint32(e + 8, 100, true); e += 12;
  putStr(100, '2026:10:18 14:30:00');
  // GPSInfo pointer (0x8825) -> 130
  view.setUint16(e, 0x8825, true); view.setUint16(e + 2, 4, true); view.setUint32(e + 4, 1, true); view.setUint32(e + 8, 130, true);

  // GPS IFD at 130: 4 entries (N, lat 22°37'12", E, lon 88°25'12")
  view.setUint16(130, 4, true);
  let g = 132;
  // LatRef 'N' inline
  view.setUint16(g, 1, true); view.setUint16(g + 2, 2, true); view.setUint32(g + 4, 2, true); u8[g + 8] = 0x4e; g += 12;
  // Lat 3 rationals at 190
  view.setUint16(g, 2, true); view.setUint16(g + 2, 5, true); view.setUint32(g + 4, 3, true); view.setUint32(g + 8, 190, true); g += 12;
  view.setUint32(190, 22, true); view.setUint32(194, 1, true);
  view.setUint32(198, 37, true); view.setUint32(202, 1, true);
  view.setUint32(206, 12, true); view.setUint32(210, 1, true);
  // LonRef 'E' inline
  view.setUint16(g, 3, true); view.setUint16(g + 2, 2, true); view.setUint32(g + 4, 2, true); u8[g + 8] = 0x45; g += 12;
  // Lon 3 rationals at 220
  view.setUint16(g, 4, true); view.setUint16(g + 2, 5, true); view.setUint32(g + 4, 3, true); view.setUint32(g + 8, 220, true);
  view.setUint32(220, 88, true); view.setUint32(224, 1, true);
  view.setUint32(228, 25, true); view.setUint32(232, 1, true);
  view.setUint32(236, 12, true); view.setUint32(240, 1, true);

  const tiffBytes = u8.subarray(0, 248);
  const app1Len = 2 + 6 + tiffBytes.length;
  const comPayload = new TextEncoder().encode('secret comment');
  const comLen = 2 + comPayload.length;
  const sosTail = new Uint8Array([0xff, 0xda, 0x00, 0x04, 0x11, 0x22, 0xff, 0xd9]);

  const out = new Uint8Array(2 + 2 + app1Len + 2 + comLen + sosTail.length);
  let o = 0;
  out[o++] = 0xff; out[o++] = 0xd8; // SOI
  out[o++] = 0xff; out[o++] = 0xe1; out[o++] = (app1Len >> 8) & 0xff; out[o++] = app1Len & 0xff;
  out.set([0x45, 0x78, 0x69, 0x66, 0x00, 0x00], o); o += 6;
  out.set(tiffBytes, o); o += tiffBytes.length;
  out[o++] = 0xff; out[o++] = 0xfe; out[o++] = (comLen >> 8) & 0xff; out[o++] = comLen & 0xff;
  out.set(comPayload, o); o += comPayload.length;
  out.set(sosTail, o);
  return out;
}

describe('exif reader and lossless JPEG stripper', () => {
  it('reads camera make, model, date and GPS coordinates accurately', () => {
    const jpeg = makeJpegWithExif();
    const info = readExif(jpeg);
    expect(info.hasMetadata).toBe(true);
    expect(info.make).toBe('Canon');
    expect(info.model).toBe('EOS R6');
    expect(info.date).toBe('2026:10:18 14:30:00');
    expect(info.gps?.lat).toBeCloseTo(22.62, 3);
    expect(info.gps?.lon).toBeCloseTo(88.42, 3);
  });

  it('strips APP1 and COM metadata losslessly while keeping JPEG image data intact', () => {
    const jpeg = makeJpegWithExif();
    const clean = stripJpegMetadata(jpeg);
    expect(clean.length).toBeLessThan(jpeg.length);
    expect(clean[0]).toBe(0xff);
    expect(clean[1]).toBe(0xd8);
    expect(clean[clean.length - 2]).toBe(0xff);
    expect(clean[clean.length - 1]).toBe(0xd9);
    const after = readExif(clean);
    expect(after.hasMetadata).toBe(false);
    expect(after.make).toBeUndefined();
    expect(after.gps).toBeUndefined();
  });

  it('supports selective segment stripping (EXIF vs comments)', () => {
    // SOI + COM("hello") + EOI
    const withCom = new Uint8Array([0xff, 0xd8, 0xff, 0xfe, 0x00, 0x07, 0x68, 0x65, 0x6c, 0x6c, 0x6f, 0xff, 0xd9]);
    const keptCom = stripJpegMetadata(withCom, { exif: true, xmp: true, iptcAndComments: false });
    expect(keptCom.length).toBe(withCom.length);
    const strippedCom = stripJpegMetadata(withCom, { exif: false, xmp: false, iptcAndComments: true });
    expect(strippedCom.length).toBe(4);
  });
});

describe('stripJpegMetadata rotation', () => {
  it('keeps only the rotation tag, so cleaned phone photos stay upright', () => {
    // SOI, an EXIF block with Orientation 6 (stored sideways), a comment, then image data.
    const exif = [0xff, 0xe1, 0, 34, 0x45, 0x78, 0x69, 0x66, 0, 0, 0x4d, 0x4d, 0, 0x2a, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, 6, 0, 0, 0, 0, 0, 0];
    const jpeg = new Uint8Array([0xff, 0xd8, ...exif, 0xff, 0xfe, 0, 4, 0x68, 0x69, 0xff, 0xda, 0, 4, 1, 2, 0xff, 0xd9]);
    const out = stripJpegMetadata(jpeg);
    expect(readExif(out).orientation).toBe(6);
    expect(out.includes(0xfe)).toBe(false);
    expect(readExif(stripJpegMetadata(jpeg, { exif: false })).orientation).toBe(6);
  });
});

describe('stripJpegMetadata metadata segment coverage', () => {
  it('removes MPF and other unknown APP2 segments while keeping ICC profile chunks intact', () => {
    const icc1 = segment(0xe2, concat(ascii('ICC_PROFILE\0'), [1, 1, 0, 0, 0, 2, 0xaa, 0xbb]));
    const icc2 = segment(0xe2, concat(ascii('ICC_PROFILE\0'), [2, 2, 0, 0, 0, 2, 0xcc, 0xdd]));
    const mpf = segment(0xe2, concat(ascii('MPF\0'), ascii('HIDDEN-MPF')));
    const unknown = segment(0xe2, ascii('HIDDEN-APP2-GPS'));
    const jpeg = minimalJpeg(mpf, icc1, unknown, icc2, sos, scan);
    const clean = stripJpegMetadata(jpeg);
    expect(sameBytes(clean, minimalJpeg(icc1, icc2, sos, scan))).toBe(true);
    expect(containsText(clean, 'HIDDEN-MPF')).toBe(false);
    expect(containsText(clean, 'HIDDEN-APP2-GPS')).toBe(false);
    expect(readExif(jpeg).hasMetadata).toBe(true);
    expect(readExif(clean).hasMetadata).toBe(false);
  });

  it('removes other APPn segments and keeps only Adobe APP14', () => {
    const adobe = segment(0xee, concat(ascii('Adobe'), [0, 100, 0, 0, 0, 0, 0]));
    const app3 = segment(0xe3, ascii('HIDDEN-APP3'));
    const app4 = segment(0xe4, ascii('HIDDEN-APP4'));
    const otherApp14 = segment(0xee, ascii('HIDDEN-APP14'));
    const app15 = segment(0xef, ascii('HIDDEN-APP15'));
    const jpeg = minimalJpeg(app3, adobe, app4, otherApp14, app15, sos, scan);
    const clean = stripJpegMetadata(jpeg);
    expect(sameBytes(clean, minimalJpeg(adobe, sos, scan))).toBe(true);
    expect(containsText(clean, 'HIDDEN-')).toBe(false);
    expect(readExif(jpeg).hasMetadata).toBe(true);
    expect(readExif(clean).hasMetadata).toBe(false);
  });

  it('keeps JFIF APP0 and drops JFXX APP0', () => {
    const jfif = segment(0xe0, concat(ascii('JFIF\0'), [1, 1, 0, 0, 1, 0, 1, 0, 0]));
    const jfxx = segment(0xe0, concat(ascii('JFXX\0'), [0x10, 0xaa, 0xbb]));
    const jpeg = minimalJpeg(jfxx, jfif, sos, scan);
    const clean = stripJpegMetadata(jpeg);
    expect(sameBytes(clean, minimalJpeg(jfif, sos, scan))).toBe(true);
    expect(readExif(jpeg).hasMetadata).toBe(true);
    expect(readExif(clean).hasMetadata).toBe(false);
  });

  it('stops at EOI and discards all trailing data', () => {
    const base = minimalJpeg(sos, scan);
    const jpeg = concat(base, ascii('HIDDEN-AFTER-EOI'));
    const clean = stripJpegMetadata(jpeg);
    expect(sameBytes(clean, base)).toBe(true);
    expect(clean[clean.length - 2]).toBe(0xff);
    expect(clean[clean.length - 1]).toBe(0xd9);
    expect(readExif(jpeg).hasMetadata).toBe(true);
    expect(readExif(clean).hasMetadata).toBe(false);
  });

  it('discards zero-only padding after EOI without flagging it as metadata', () => {
    const base = minimalJpeg(sos, scan);
    const padded = concat(base, new Uint8Array(16));
    expect(readExif(padded).hasMetadata).toBe(false);
    expect(sameBytes(stripJpegMetadata(padded), base)).toBe(true);
  });

  it('removes metadata between scans while preserving both scan payloads', () => {
    const scan1 = new Uint8Array([0x01, 0xff, 0x00, 0x02]);
    const scan2 = new Uint8Array([0x03, 0xff, 0xd0, 0x04]);
    const hidden = segment(0xe2, ascii('HIDDEN-BETWEEN-SCANS'));
    const jpeg = concat(soi, sos, scan1, hidden, sos, scan2, eoi);
    const expected = concat(soi, sos, scan1, sos, scan2, eoi);
    const clean = stripJpegMetadata(jpeg);
    expect(sameBytes(clean, expected)).toBe(true);
    expect(containsText(clean, 'HIDDEN-BETWEEN-SCANS')).toBe(false);
    expect(readExif(jpeg).hasMetadata).toBe(true);
    expect(readExif(clean).hasMetadata).toBe(false);
  });

  it('handles DNL and TEM markers inside scan data', () => {
    const dnl = new Uint8Array([0xff, 0xdc, 0x00, 0x04, 0x00, 0x10]);
    const tem = new Uint8Array([0xff, 0x01]);
    const scanData = new Uint8Array([0x01, 0x02]);
    const hidden = segment(0xe3, ascii('HIDDEN-DNL'));
    const jpeg = concat(soi, hidden, sos, scanData, dnl, scanData, tem, scanData, eoi);
    const expected = concat(soi, sos, scanData, dnl, scanData, tem, scanData, eoi);
    const clean = stripJpegMetadata(jpeg);
    expect(sameBytes(clean, expected)).toBe(true);
    expect(containsText(clean, 'HIDDEN-DNL')).toBe(false);
    expect(readExif(jpeg).hasMetadata).toBe(true);
    expect(readExif(clean).hasMetadata).toBe(false);
  });

  it('is idempotent, and refuses truncated or malformed JPEGs instead of returning their metadata', () => {
    const jpeg = concat(
      minimalJpeg(rotationOnlyExif, segment(0xe2, concat(ascii('MPF\0'), [1])), segment(0xe3, ascii('vendor')), sos, scan),
      ascii('trailer'),
    );
    const once = stripJpegMetadata(jpeg);
    expect(sameBytes(stripJpegMetadata(once), once)).toBe(true);

    const original = makeJpegWithExif();
    const truncated = original.subarray(0, original.length - 2);
    expect(() => stripJpegMetadata(truncated)).toThrow(LocalError);
    const malformed = concat(soi, ascii('not a jpeg marker'), eoi);
    expect(() => stripJpegMetadata(malformed)).toThrow(LocalError);
  });
});

describe('readExif detection parity', () => {
  it('reports hasMetadata for non-whitelisted segments and trailers, but not for kept ones', () => {
    const mpf = segment(0xe2, concat(ascii('MPF\0'), [1, 2, 3]));
    const app3 = segment(0xe3, ascii('vendor'));
    expect(readExif(minimalJpeg(mpf, sos, scan)).hasMetadata).toBe(true);
    expect(readExif(minimalJpeg(app3, sos, scan)).hasMetadata).toBe(true);
    expect(readExif(concat(minimalJpeg(sos, scan), ascii('x'))).hasMetadata).toBe(true);
    expect(readExif(minimalJpeg(sos, scan)).hasMetadata).toBe(false);
  });

  it('does not count an orientation-only EXIF block as metadata', () => {
    const jpeg = minimalJpeg(rotationOnlyExif, sos, scan);
    const info = readExif(jpeg);
    expect(info.orientation).toBe(6);
    expect(info.hasMetadata).toBe(false);
    const clean = stripJpegMetadata(jpeg);
    expect(readExif(clean).orientation).toBe(6);
    expect(readExif(clean).hasMetadata).toBe(false);
  });

  it('keeps scanning past EXIF so later metadata segments are still detected', () => {
    const mpf = segment(0xe2, concat(ascii('MPF\0'), [1]));
    const info = readExif(minimalJpeg(rotationOnlyExif, mpf, sos, scan));
    expect(info.orientation).toBe(6);
    expect(info.hasMetadata).toBe(true);
  });

  it('leaves progressive metadata-free fixtures byte-identical and cleans the EXIF fixture', () => {
    const photo = new Uint8Array(readFileSync(new URL('./fixtures/photo.jpg', import.meta.url)));
    expect(readExif(photo).hasMetadata).toBe(false);
    const same = stripJpegMetadata(photo);
    expect(sameBytes(same, photo)).toBe(true);

    const exif = new Uint8Array(readFileSync(new URL('./fixtures/exif.jpg', import.meta.url)));
    expect(readExif(exif).hasMetadata).toBe(true);
    const cleaned = stripJpegMetadata(exif);
    expect(containsText(cleaned, 'EOS R6')).toBe(false);
    expect(containsText(cleaned, 'Canon')).toBe(false);
    const after = readExif(cleaned);
    expect(after.hasMetadata).toBe(false);
    expect(after.orientation).toBe(6);
    expect(after.gps).toBeUndefined();
  });
});
