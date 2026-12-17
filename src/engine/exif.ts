// Zero-dependency JPEG EXIF/GPS reader and lossless metadata stripper (APP1 EXIF/XMP, APP13 IPTC, COM,
// MPF and other non-essential APPn segments, plus data after EOI).
// Pure byte parsing so unit tests run directly in Node without browser globals.
import { zipSync } from 'fflate';
import { LocalError, baseName, type Output } from './local';

export interface ExifInfo {
  make?: string;
  model?: string;
  date?: string;
  software?: string;
  orientation?: number;
  gps?: { lat: number; lon: number };
  hasMetadata: boolean;
}

function readAscii(view: DataView, start: number, len: number): string {
  let out = '';
  for (let i = 0; i < len && start + i < view.byteLength; i++) {
    const ch = view.getUint8(start + i);
    if (ch === 0) break;
    out += String.fromCharCode(ch);
  }
  return out.trim();
}

function readRational(view: DataView, offset: number, le: boolean): number {
  if (offset + 8 > view.byteLength) return 0;
  const num = view.getUint32(offset, le);
  const den = view.getUint32(offset + 4, le);
  return den ? num / den : 0;
}

function parseIfd(view: DataView, tiffStart: number, ifdOffset: number, le: boolean): Map<number, { type: number; count: number; valueOffset: number }> {
  const map = new Map<number, { type: number; count: number; valueOffset: number }>();
  const pos = tiffStart + ifdOffset;
  if (pos + 2 > view.byteLength) return map;
  const count = view.getUint16(pos, le);
  for (let i = 0; i < count; i++) {
    const entry = pos + 2 + i * 12;
    if (entry + 12 > view.byteLength) break;
    const tag = view.getUint16(entry, le);
    const type = view.getUint16(entry + 2, le);
    const cnt = view.getUint32(entry + 4, le);
    const sizes: Record<number, number> = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 7: 1, 9: 4, 10: 8 };
    const total = (sizes[type] ?? 1) * cnt;
    const valueOffset = total <= 4 ? entry + 8 : tiffStart + view.getUint32(entry + 8, le);
    map.set(tag, { type, count: cnt, valueOffset });
  }
  return map;
}

/** One structural piece of a JPEG: a marker segment, or the entropy-coded bytes after an SOS. */
interface JpegPiece {
  /** Marker code, or -1 for entropy-coded scan data. */
  marker: number;
  start: number;
  end: number;
  /** First payload byte after the segment length; -1 for markers without one. */
  payloadStart: number;
}

interface JpegLayout {
  pieces: JpegPiece[];
  /** Byte directly after EOI, or -1 when there is no complete EOI marker. */
  eoiEnd: number;
  complete: boolean;
}

/** Walks SOI-to-EOI, skipping byte-stuffed entropy data so multi-scan JPEGs parse correctly. */
function jpegLayout(bytes: Uint8Array): JpegLayout | undefined {
  if (bytes.length < 2 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return undefined;
  const pieces: JpegPiece[] = [{ marker: 0xd8, start: 0, end: 2, payloadStart: -1 }];
  let pos = 2;
  while (pos < bytes.length) {
    if (bytes[pos] !== 0xff) return { pieces, eoiEnd: -1, complete: false };
    let m = pos;
    while (m < bytes.length && bytes[m] === 0xff) m++;
    if (m >= bytes.length) return { pieces, eoiEnd: -1, complete: false };
    const marker = bytes[m];
    if (marker === 0x00 || marker === 0xff || marker === 0xd8) return { pieces, eoiEnd: -1, complete: false };
    const markerEnd = m + 1;
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      pieces.push({ marker, start: pos, end: markerEnd, payloadStart: -1 });
      pos = markerEnd;
      continue;
    }
    if (marker === 0xd9) {
      pieces.push({ marker, start: pos, end: markerEnd, payloadStart: -1 });
      return { pieces, eoiEnd: markerEnd, complete: true };
    }
    if (markerEnd + 2 > bytes.length) return { pieces, eoiEnd: -1, complete: false };
    const segLen = (bytes[markerEnd] << 8) | bytes[markerEnd + 1];
    if (segLen < 2) return { pieces, eoiEnd: -1, complete: false };
    const segEnd = markerEnd + segLen;
    if (segEnd > bytes.length) return { pieces, eoiEnd: -1, complete: false };
    pieces.push({ marker, start: pos, end: segEnd, payloadStart: markerEnd + 2 });
    pos = segEnd;
    if (marker === 0xda) {
      // Entropy-coded scan: FF 00 is a stuffed data byte, FF D0-D7 are restart markers;
      // the first other marker ends the scan (another SOS in progressive files, or EOI).
      const scanStart = pos;
      let p = pos;
      let nextMarker = -1;
      while (p < bytes.length) {
        if (bytes[p] !== 0xff) { p++; continue; }
        let q = p;
        while (q < bytes.length && bytes[q] === 0xff) q++;
        if (q >= bytes.length) return { pieces, eoiEnd: -1, complete: false };
        const code = bytes[q];
        if (code === 0x00 || code === 0x01 || (code >= 0xd0 && code <= 0xd7)) {
          p = q + 1;
          continue;
        }
        // DNL may sit inside entropy-coded scan data; skip its segment and keep scanning.
        if (code === 0xdc) {
          const lenPos = q + 1;
          if (lenPos + 2 > bytes.length) return { pieces, eoiEnd: -1, complete: false };
          const dnlLen = (bytes[lenPos] << 8) | bytes[lenPos + 1];
          if (dnlLen < 2 || lenPos + dnlLen > bytes.length) return { pieces, eoiEnd: -1, complete: false };
          p = lenPos + dnlLen;
          continue;
        }
        nextMarker = p;
        break;
      }
      if (nextMarker < 0) return { pieces, eoiEnd: -1, complete: false };
      if (nextMarker > scanStart) pieces.push({ marker: -1, start: scanStart, end: nextMarker, payloadStart: -1 });
      pos = nextMarker;
    }
  }
  return { pieces, eoiEnd: -1, complete: false };
}

function hasAsciiPrefix(bytes: Uint8Array, piece: JpegPiece, prefix: string): boolean {
  if (piece.payloadStart < 0 || piece.end - piece.payloadStart < prefix.length) return false;
  for (let i = 0; i < prefix.length; i++) {
    if (bytes[piece.payloadStart + i] !== prefix.charCodeAt(i)) return false;
  }
  return true;
}

function isExifSegment(bytes: Uint8Array, piece: JpegPiece): boolean {
  if (piece.payloadStart < 0) return false;
  let name = '';
  for (let i = 0; i < 6 && piece.payloadStart + i < piece.end; i++) {
    const ch = bytes[piece.payloadStart + i];
    if (ch === 0) break;
    name += String.fromCharCode(ch);
  }
  return name.trim() === 'Exif';
}

type SegmentKind = 'jfif' | 'exif' | 'xmp' | 'icc' | 'app2' | 'iptc' | 'com' | 'adobe' | 'appn' | 'other';

/** Classifies a sequential marker; APP0/JFIF, ICC APP2 and Adobe APP14 are the only kept APPn kinds. */
function segmentKind(bytes: Uint8Array, piece: JpegPiece): SegmentKind {
  const marker = piece.marker;
  if (marker === 0xfe) return 'com';
  if (marker < 0xe0 || marker > 0xef) return 'other';
  if (marker === 0xe0) return hasAsciiPrefix(bytes, piece, 'JFIF\0') ? 'jfif' : 'appn';
  if (marker === 0xe1) return isExifSegment(bytes, piece) ? 'exif' : 'xmp';
  if (marker === 0xe2) return hasAsciiPrefix(bytes, piece, 'ICC_PROFILE\0') ? 'icc' : 'app2';
  if (marker === 0xed) return 'iptc';
  if (marker === 0xee) return hasAsciiPrefix(bytes, piece, 'Adobe') ? 'adobe' : 'appn';
  return 'appn';
}

function readExifLayout(bytes: Uint8Array, layout: JpegLayout): ExifInfo {
  const info: ExifInfo = { hasMetadata: false };
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  const parseExif = (piece: JpegPiece) => {
    const tiff = piece.payloadStart + 6;
    if (tiff + 8 > piece.end) {
      info.hasMetadata = true;
      return;
    }
    const order = readAscii(view, tiff, 2);
    const le = order === 'II';
    if (order !== 'II' && order !== 'MM') {
      info.hasMetadata = true;
      return;
    }
    const ifd0Offset = view.getUint32(tiff + 4, le);
    const ifd0 = parseIfd(view, tiff, ifd0Offset, le);
    const ifdPos = tiff + ifd0Offset;
    let hasOtherTags = false;
    for (const tag of ifd0.keys()) if (tag !== 0x0112) hasOtherTags = true;
    if (ifdPos + 2 > view.byteLength) hasOtherTags = true;
    else {
      const count = view.getUint16(ifdPos, le);
      const nextIfd = ifdPos + 2 + count * 12;
      if (nextIfd + 4 > view.byteLength || view.getUint32(nextIfd, le) !== 0) hasOtherTags = true;
    }
    if (hasOtherTags) info.hasMetadata = true;

    const str = (m: typeof ifd0, tag: number) => {
      const e = m.get(tag);
      return e ? readAscii(view, e.valueOffset, e.count) : undefined;
    };
    info.make = str(ifd0, 0x010f) || undefined;
    info.model = str(ifd0, 0x0110) || undefined;
    info.software = str(ifd0, 0x0131) || undefined;
    info.date = str(ifd0, 0x0132) || undefined;
    const orient = ifd0.get(0x0112);
    if (orient && orient.valueOffset + 2 <= view.byteLength) info.orientation = view.getUint16(orient.valueOffset, le);

    const exifPtr = ifd0.get(0x8769);
    if (exifPtr && exifPtr.valueOffset + 4 <= view.byteLength) {
      const exifIfd = parseIfd(view, tiff, view.getUint32(exifPtr.valueOffset, le), le);
      info.date = str(exifIfd, 0x9003) || info.date;
    }

    const gpsPtr = ifd0.get(0x8825);
    if (gpsPtr && gpsPtr.valueOffset + 4 <= view.byteLength) {
      const gpsIfd = parseIfd(view, tiff, view.getUint32(gpsPtr.valueOffset, le), le);
      const latRef = str(gpsIfd, 0x0001);
      const latTag = gpsIfd.get(0x0002);
      const lonRef = str(gpsIfd, 0x0003);
      const lonTag = gpsIfd.get(0x0004);
      if (latTag && lonTag && latTag.count >= 3 && lonTag.count >= 3) {
        const dms = (off: number) =>
          readRational(view, off, le) + readRational(view, off + 8, le) / 60 + readRational(view, off + 16, le) / 3600;
        let lat = dms(latTag.valueOffset);
        let lon = dms(lonTag.valueOffset);
        if (latRef === 'S') lat = -lat;
        if (lonRef === 'W') lon = -lon;
        if (Number.isFinite(lat) && Number.isFinite(lon)) {
          info.gps = { lat: Number(lat.toFixed(6)), lon: Number(lon.toFixed(6)) };
        }
      }
    }
  };

  for (const piece of layout.pieces) {
    if (piece.marker === -1) continue;
    const kind = segmentKind(bytes, piece);
    if (kind === 'exif') parseExif(piece);
    else if (kind === 'xmp' || kind === 'app2' || kind === 'iptc' || kind === 'com' || kind === 'appn') info.hasMetadata = true;
  }
  if (layout.complete && layout.eoiEnd >= 0) {
    for (let i = layout.eoiEnd; i < bytes.length; i++) {
      if (bytes[i] !== 0) {
        info.hasMetadata = true;
        break;
      }
    }
  }
  return info;
}

/** Reads common camera, date and GPS tags from a JPEG's EXIF APP1 segment. */
export function readExif(bytes: Uint8Array): ExifInfo {
  const layout = jpegLayout(bytes);
  if (!layout) return { hasMetadata: false };
  return readExifLayout(bytes, layout);
}

export interface StripOptions {
  /** Strip EXIF/GPS APP1 segment (camera, date, location). Default true. */
  exif?: boolean;
  /** Strip XMP APP1 segment (editing history). Default true. */
  xmp?: boolean;
  /** Strip IPTC/Photoshop (APP13) and JPEG comments (COM). Default true. */
  iptcAndComments?: boolean;
}

/** A tiny EXIF block holding only the rotation (Orientation tag). */
const orientationOnly = (turn: number) =>
  new Uint8Array([0xff, 0xe1, 0, 34, 0x45, 0x78, 0x69, 0x66, 0, 0, 0x4d, 0x4d, 0, 0x2a, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, turn, 0, 0, 0, 0, 0, 0]);

/** Losslessly strips all or selected metadata segments from a JPEG. */
export function stripJpegMetadata(bytes: Uint8Array, opts: StripOptions = {}): Uint8Array {
  const dropExif = opts.exif ?? true;
  const dropXmp = opts.xmp ?? true;
  const dropOther = opts.iptcAndComments ?? true;
  const layout = jpegLayout(bytes);
  // A damaged or cut-off file can't be walked safely, and returning it as-is would hand back its GPS
  // and camera data labelled "clean". Fail instead, so the person is told the photo can't be read.
  if (!layout || !layout.complete || layout.eoiEnd < 0) throw new LocalError('BAD_IMAGE');
  // Phone photos are often stored sideways with a rotation tag; keep just that tag so they stay upright.
  const turn = dropExif ? readExifLayout(bytes, layout).orientation : undefined;
  const chunks: Uint8Array[] = [];
  let keptTurn = false;
  for (const piece of layout.pieces) {
    const kind = segmentKind(bytes, piece);
    let drop = false;
    switch (kind) {
      case 'exif':
        if (dropExif) {
          drop = true;
          if (!keptTurn && turn && turn > 1 && turn <= 8) {
            chunks.push(orientationOnly(turn));
            keptTurn = true;
          }
        }
        break;
      case 'xmp':
        drop = dropXmp;
        break;
      case 'iptc':
      case 'com':
        drop = dropOther;
        break;
      case 'jfif':
      case 'icc':
      case 'adobe':
      case 'other':
        break;
      case 'app2':
      case 'appn':
        drop = true;
        break;
    }
    if (!drop) chunks.push(bytes.subarray(piece.start, piece.end));
  }
  const total = chunks.reduce((sum, c) => sum + c.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.length;
  }
  return out;
}

async function cleanOneImage(file: File, opts: StripOptions = {}): Promise<{ name: string; bytes: Uint8Array; type: string }> {
  const raw = new Uint8Array(await file.arrayBuffer());
  if (raw.length >= 2 && raw[0] === 0xff && raw[1] === 0xd8) {
    return { name: `${baseName(file)}-clean.jpg`, bytes: stripJpegMetadata(raw, opts), type: 'image/jpeg' };
  }
  const bmp = await createImageBitmap(file);
  const c = new OffscreenCanvas(bmp.width, bmp.height);
  c.getContext('2d')!.drawImage(bmp, 0, 0);
  bmp.close();
  const type = file.type === 'image/webp' ? 'image/webp' : 'image/png';
  const ext = type === 'image/webp' ? 'webp' : 'png';
  const blob = await c.convertToBlob({ type });
  return { name: `${baseName(file)}-clean.${ext}`, bytes: new Uint8Array(await blob.arrayBuffer()), type };
}

/** Strips metadata from one image or a batch (returned as a ZIP when more than one file is given). */
export async function stripImageMetadata(files: File[], opts: StripOptions = {}): Promise<Output> {
  if (files.length === 1) {
    const cleaned = await cleanOneImage(files[0], opts);
    const blob = new Blob([cleaned.bytes.buffer as ArrayBuffer], { type: cleaned.type });
    return { blob, name: cleaned.name, summary: 'Metadata removed' };
  }
  const entries: Record<string, Uint8Array> = {};
  for (const f of files) {
    const cleaned = await cleanOneImage(f, opts);
    let key = cleaned.name;
    let i = 2;
    while (entries[key]) key = `${baseName(f)}-clean-${i++}${cleaned.name.slice(cleaned.name.lastIndexOf('.'))}`;
    entries[key] = cleaned.bytes;
  }
  const zipped = zipSync(entries, { level: 0 });
  const blob = new Blob([zipped.buffer as ArrayBuffer], { type: 'application/zip' });
  return { blob, name: 'fizzdoc-clean-images.zip', summary: `${files.length} images · Metadata removed` };
}
