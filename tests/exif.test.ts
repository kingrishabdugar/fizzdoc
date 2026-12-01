import { describe, expect, it } from 'vitest';
import { readExif, stripJpegMetadata } from '../src/engine/exif';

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
  const sos = new Uint8Array([0xff, 0xda, 0x00, 0x04, 0x11, 0x22, 0xff, 0xd9]);

  const out = new Uint8Array(2 + 2 + app1Len + 2 + comLen + sos.length);
  let o = 0;
  out[o++] = 0xff; out[o++] = 0xd8; // SOI
  out[o++] = 0xff; out[o++] = 0xe1; out[o++] = (app1Len >> 8) & 0xff; out[o++] = app1Len & 0xff;
  out.set([0x45, 0x78, 0x69, 0x66, 0x00, 0x00], o); o += 6;
  out.set(tiffBytes, o); o += tiffBytes.length;
  out[o++] = 0xff; out[o++] = 0xfe; out[o++] = (comLen >> 8) & 0xff; out[o++] = comLen & 0xff;
  out.set(comPayload, o); o += comPayload.length;
  out.set(sos, o);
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
