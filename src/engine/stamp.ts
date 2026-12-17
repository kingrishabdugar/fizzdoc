// Page numbers, text watermarks and image stamps, drawn onto existing pages with pdf-lib.
// The original page content is kept as it is; the stamp is added on top.
import { LocalError, baseName, type Output } from './local';
import { readExif } from './exif';

export type NumberPosition = 'bottom-center' | 'bottom-right' | 'top-right';


async function load(file: File) {
  const { PDFDocument } = await import('pdf-lib');
  try {
    return await PDFDocument.load(new Uint8Array(await file.arrayBuffer()));
  } catch (error) {
    // pdf-lib's error classes lose instanceof after transpiling, so match the message.
    throw new LocalError(/encrypt/i.test(String(error)) ? 'PDF_PASSWORD' : 'INVALID_PDF');
  }
}

async function save(pdf: Awaited<ReturnType<typeof load>>, name: string, summary: string): Promise<Output> {
  const bytes = await pdf.save();
  return { blob: new Blob([bytes as Uint8Array<ArrayBuffer>], { type: 'application/pdf' }), name, summary };
}

/** Where a label of `width` sits on a page, in the page's visible (CropBox) coordinates. */
export function numberAt(position: NumberPosition, box: { x: number; y: number; width: number; height: number }, width: number, size: number) {
  const margin = Math.max(18, Math.min(box.width, box.height) * 0.04);
  const x = position === 'bottom-center' ? box.x + (box.width - width) / 2 : box.x + box.width - margin - width;
  const y = position === 'top-right' ? box.y + box.height - margin - size : box.y + margin;
  return { x, y };
}

/** Maps a point on a page as displayed (after its /Rotate, clockwise) back to the page's own coordinates. */
export function fromDisplayed(rotation: number, box: { x: number; y: number; width: number; height: number }, u: number, v: number) {
  switch (rotation) {
    case 90:
      return { x: box.x + box.width - v, y: box.y + u };
    case 180:
      return { x: box.x + box.width - u, y: box.y + box.height - v };
    case 270:
      return { x: box.x + v, y: box.y + box.height - u };
    default:
      return { x: box.x + u, y: box.y + v };
  }
}

/** The part of the page a viewer shows: CropBox clipped to MediaBox, as pdf.js does. */
function visibleBox(page: { getCropBox(): { x: number; y: number; width: number; height: number }; getMediaBox(): { x: number; y: number; width: number; height: number } }) {
  const crop = page.getCropBox();
  const media = page.getMediaBox();
  const x = Math.max(crop.x, media.x);
  const y = Math.max(crop.y, media.y);
  const width = Math.min(crop.x + crop.width, media.x + media.width) - x;
  const height = Math.min(crop.y + crop.height, media.y + media.height) - y;
  return width > 0 && height > 0 ? { x, y, width, height } : crop;
}

export async function addPageNumbers(
  file: File,
  options: { position?: NumberPosition; start?: number; style?: 'number' | 'page-of' } = {},
): Promise<Output> {
  const pdf = await load(file);
  const { StandardFonts, rgb, degrees } = await import('pdf-lib');
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const pages = pdf.getPages();
  const start = Number.isInteger(options.start) && options.start! > 0 ? options.start! : 1;
  const total = start + pages.length - 1;
  pages.forEach((page, i) => {
    const label = options.style === 'page-of' ? `Page ${start + i} of ${total}` : String(start + i);
    const box = visibleBox(page);
    const size = Math.max(8, Math.min(box.width, box.height) * 0.018);
    // Place the number on the page as it is displayed, then map it back into the page's own
    // coordinates and turn the text with the page, so /Rotate'd pages read upright too.
    const rotation = ((page.getRotation().angle % 360) + 360) % 360;
    const sideways = rotation === 90 || rotation === 270;
    const shown = { x: 0, y: 0, width: sideways ? box.height : box.width, height: sideways ? box.width : box.height };
    const at = numberAt(options.position ?? 'bottom-center', shown, font.widthOfTextAtSize(label, size), size);
    const { x, y } = fromDisplayed(rotation, box, at.x, at.y);
    page.drawText(label, { x, y, size, font, color: rgb(0.2, 0.2, 0.2), rotate: degrees(rotation) });
  });
  return save(pdf, `${baseName(file)}-numbered.pdf`, `${pages.length} ${pages.length === 1 ? 'page' : 'pages'} numbered`);
}

/** Characters the standard PDF fonts can draw; anything else would throw inside pdf-lib. */
export const winAnsiSafe = (text: string) => text.replace(/[^\x20-\x7E\xA0-\xFF]/g, '');

/**
 * The watermark drawn by the browser, for text the standard PDF fonts can't show (Hindi, Tamil,
 * Chinese, emoji…): the device's own fonts render it, so every script comes out as typed.
 */
async function textImage(text: string) {
  const font = 'bold 200px sans-serif';
  const probe = new OffscreenCanvas(1, 1).getContext('2d')!;
  probe.font = font;
  const width = Math.ceil(probe.measureText(text).width) + 40;
  const canvas = new OffscreenCanvas(width, 280);
  const context = canvas.getContext('2d')!;
  context.font = font;
  context.fillStyle = 'rgb(140, 140, 140)';
  context.textBaseline = 'middle';
  context.fillText(text, 20, 140);
  return { bytes: new Uint8Array(await (await canvas.convertToBlob({ type: 'image/png' })).arrayBuffer()), width, height: 280 };
}

export async function watermarkPdf(file: File, options: { text: string; opacity?: number }): Promise<Output> {
  const text = options.text.trim();
  if (!text) throw new LocalError('NO_WATERMARK');
  const pdf = await load(file);
  const { StandardFonts, rgb, degrees } = await import('pdf-lib');
  const opacity = Math.min(1, Math.max(0.05, options.opacity ?? 0.2));
  // Latin text stays real, crisp text; anything else is drawn by the browser so no character is lost.
  const vector = winAnsiSafe(text) === text;
  const font = vector ? await pdf.embedFont(StandardFonts.HelveticaBold) : undefined;
  const picture = vector ? undefined : await textImage(text);
  const image = picture && (await pdf.embedPng(picture.bytes));
  const pages = pdf.getPages();
  for (const page of pages) {
    const box = visibleBox(page);
    // Diagonal across the page, as wide as ~70% of the diagonal.
    const angle = Math.atan2(box.height, box.width);
    const diagonal = Math.hypot(box.width, box.height);
    const naturalWidth = font ? font.widthOfTextAtSize(text, 1) : picture!.width / 200;
    const size = Math.min(160, (diagonal * 0.7) / Math.max(1, naturalWidth));
    const width = naturalWidth * size;
    const height = font ? size : (picture!.height / 200) * size;
    const cx = box.x + box.width / 2;
    const cy = box.y + box.height / 2;
    const rotate = degrees((angle * 180) / Math.PI);
    if (font) {
      // drawText rotates around the text origin, so start half the text back along the diagonal.
      const x = cx - (Math.cos(angle) * width) / 2 + (Math.sin(angle) * size) / 3;
      const y = cy - (Math.sin(angle) * width) / 2 - (Math.cos(angle) * size) / 3;
      page.drawText(text, { x, y, size, font, color: rgb(0.55, 0.55, 0.55), opacity, rotate });
    } else {
      // drawImage rotates around its bottom-left corner: step back half the width and half the height.
      const x = cx - (Math.cos(angle) * width) / 2 + (Math.sin(angle) * height) / 2;
      const y = cy - (Math.sin(angle) * width) / 2 - (Math.cos(angle) * height) / 2;
      page.drawImage(image!, { x, y, width, height, opacity, rotate });
    }
  }
  return save(pdf, `${baseName(file)}-watermarked.pdf`, `${pages.length} ${pages.length === 1 ? 'page' : 'pages'} watermarked`);
}

/** One stamp placement: page index (0-based) and box in displayed page points, top-left origin. */
export interface StampPlacement { page: number; x: number; y: number; width: number; height: number }

/**
 * The stamp box on one page, in displayed points. The placement is saved as fractions of the
 * page it was put on, so the height is worked out again from the width and the image's ratio
 * (width / height) for each page. Copying the height fraction across would stretch the image
 * on pages of a different shape. The box is kept inside the page.
 */
export function stampBox(
  at: { x: number; y: number; width: number },
  size: { width: number; height: number },
  aspect: number,
) {
  let width = Math.min(at.width * size.width, size.width);
  let height = width / aspect;
  if (height > size.height) {
    height = size.height;
    width = height * aspect;
  }
  return {
    x: Math.min(size.width - width, Math.max(0, at.x * size.width)),
    y: Math.min(size.height - height, Math.max(0, at.y * size.height)),
    width,
    height,
  };
}

export interface StampImageInfo {
  kind: 'png' | 'jpg';
  width: number;
  height: number;
  orientation?: number;
  /** Animated PNG: pdf-lib cannot embed it, so it is flattened to its first frame. */
  animated?: boolean;
  /** JPEG fill bytes (extra 0xFF before a marker): pdf-lib rejects them, so they are stripped. */
  fillBytes?: boolean;
}


/**
 * The same PNG with every chunk CRC recomputed. Plenty of valid PNGs carry a
 * wrong one (the classic 1x1 transparent PNG does): pdf-lib and an <img> tag
 * shrug it off, but createImageBitmap refuses to decode the file at all.
 * Assumes stampImageInfo already accepted the structure.
 */
export function withFixedPngCrc(bytes: Uint8Array): Uint8Array {
  const out = new Uint8Array(bytes);
  const view = new DataView(out.buffer);
  const table = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c;
  }
  for (let pos = 8; pos + 12 <= out.length; ) {
    const length = view.getUint32(pos);
    let crc = -1;
    for (let i = pos + 4; i < pos + 8 + length; i++) crc = table[(crc ^ out[i]) & 0xff] ^ (crc >>> 8);
    view.setUint32(pos + 8 + length, crc ^ -1);
    pos += 12 + length;
  }
  return out;
}

/** Orientation tag from a TIFF block (a PNG eXIf chunk holds one directly). */
function tiffOrientation(bytes: Uint8Array, start: number, end: number): number | undefined {
  if (start + 8 > end) return undefined;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const order = String.fromCharCode(bytes[start], bytes[start + 1]);
  if (order !== 'II' && order !== 'MM') return undefined;
  const le = order === 'II';
  if (view.getUint16(start + 2, le) !== 42) return undefined;
  const ifd = start + view.getUint32(start + 4, le);
  if (ifd + 2 > end) return undefined;
  const count = view.getUint16(ifd, le);
  for (let i = 0; i < count; i++) {
    const entry = ifd + 2 + i * 12;
    if (entry + 12 > end) return undefined;
    if (view.getUint16(entry, le) === 0x0112) return view.getUint16(entry + 8, le);
  }
  return undefined;
}

/**
 * Checks a stamp image is whole before pdf-lib sees it. A PNG cut short (an interrupted
 * download) sends pdf-lib into a loop that freezes the tab, and a cut-short JPEG embeds
 * as a blank stamp, so both are walked chunk by chunk / marker by marker here.
 * Returns undefined for anything that is not a complete PNG or JPEG.
 */
export function stampImageInfo(bytes: Uint8Array): StampImageInfo | undefined {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length > 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    let pos = 8;
    let width = 0;
    let height = 0;
    let orientation: number | undefined;
    let animated = false;
    let sawData = false;
    while (pos + 12 <= bytes.length) {
      const length = view.getUint32(pos);
      const type = String.fromCharCode(bytes[pos + 4], bytes[pos + 5], bytes[pos + 6], bytes[pos + 7]);
      const end = pos + 12 + length;
      if (end > bytes.length) return undefined; // CRCs are not checked: plenty of valid PNGs carry a wrong one
      if (pos === 8 && (type !== 'IHDR' || length !== 13)) return undefined;
      if (type === 'IHDR') {
        width = view.getUint32(pos + 8);
        height = view.getUint32(pos + 12);
      } else if (type === 'acTL') animated = true;
      else if (type === 'IDAT') sawData = true;
      else if (type === 'eXIf' && !sawData) orientation = tiffOrientation(bytes, pos + 8, pos + 8 + length); // eXIf after IDAT is out of spec and browsers ignore it; reading it here would swap the ratio against the preview
      else if (type === 'IEND')
        return sawData && width > 0 && height > 0 ? { kind: 'png', width, height, orientation, animated } : undefined;
      pos = end;
    }
    return undefined;
  }
  if (bytes.length > 4 && bytes[0] === 0xff && bytes[1] === 0xd8) {
    let pos = 2;
    let width = 0;
    let height = 0;
    let fillBytes = false;
    while (pos + 2 <= bytes.length) {
      if (bytes[pos] !== 0xff) return undefined;
      // Fill bytes: extra 0xFFs before the marker byte. They can run right up to
      // the end of a truncated file, so every read after them is bounds-checked.
      let markerAt = pos + 1;
      while (markerAt < bytes.length && bytes[markerAt] === 0xff) {
        fillBytes = true;
        markerAt++;
      }
      if (markerAt >= bytes.length) return undefined;
      const marker = bytes[markerAt];
      pos = markerAt - 1; // the marker is FF xx at pos, pos + 1
      if (marker === 0x00 || marker === 0xd9) return undefined; // stuffed byte, or ended before any scan data
      if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
        pos += 2;
        continue;
      }
      if (pos + 4 > bytes.length) return undefined;
      const length = view.getUint16(pos + 2);
      if (length < 2 || pos + 2 + length > bytes.length) return undefined;
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
        if (length < 8) return undefined; // too short to hold the frame size
        height = view.getUint16(pos + 5);
        width = view.getUint16(pos + 7);
      }
      if (marker !== 0xda) {
        pos += 2 + length;
        continue;
      }
      // Scan data: stuffed FF00 and restart markers are data, fill bytes are extra
      // FFs before a marker, and any other marker (a progressive JPEG's next scan,
      // say) goes back through the segment walk above. FFD9 is the end.
      let i = pos + 2 + length;
      let resumed = false;
      for (; i + 1 < bytes.length; i++) {
        if (bytes[i] !== 0xff) continue;
        const next = bytes[i + 1];
        if (next === 0x00 || (next >= 0xd0 && next <= 0xd7)) i++; // stuffed byte / restart: skip both
        else if (next === 0xff) fillBytes = true; // fill byte: the real marker follows
        else if (next === 0xd9)
          return width > 0 && height > 0
            ? { kind: 'jpg', width, height, orientation: readExif(bytes).orientation, fillBytes }
            : undefined;
        else {
          pos = i;
          resumed = true;
          break;
        }
      }
      if (!resumed) return undefined;
    }
  }
  return undefined;
}

/**
 * The same JPEG with its fill bytes removed. Segment payloads (EXIF and its
 * thumbnail included) are copied byte for byte; only the extra 0xFFs before
 * markers go, which is the part pdf-lib's JPEG parser chokes on.
 */
function stripJpegFillBytes(bytes: Uint8Array): Uint8Array {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const out: number[] = [0xff, 0xd8];
  const copy = (from: number, to: number) => {
    for (let i = from; i < to; i++) out.push(bytes[i]);
  };
  let pos = 2;
  while (pos + 2 <= bytes.length) {
    let markerAt = pos + 1;
    while (markerAt < bytes.length && bytes[markerAt] === 0xff) markerAt++;
    if (markerAt >= bytes.length) break;
    const marker = bytes[markerAt];
    pos = markerAt - 1;
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd9)) {
      copy(pos, pos + 2);
      pos += 2;
      if (marker === 0xd9) break;
      continue;
    }
    if (pos + 4 > bytes.length) break;
    const length = view.getUint16(pos + 2);
    if (length < 2 || pos + 2 + length > bytes.length) break;
    copy(pos, pos + 2 + length);
    pos += 2 + length;
    if (marker !== 0xda) continue;
    // Scan data, up to the next real marker.
    let i = pos;
    for (; i + 1 < bytes.length; i++) {
      if (bytes[i] !== 0xff) continue;
      const next = bytes[i + 1];
      if (next === 0x00 || (next >= 0xd0 && next <= 0xd7)) i++;
      else if (next === 0xff) {
        copy(pos, i); // drop this fill byte, keep scanning from the next FF
        pos = i + 1;
      } else break;
    }
    copy(pos, i);
    pos = i;
  }
  copy(pos, bytes.length); // anything after the end marker, kept as it was
  return new Uint8Array(out);
}

/** Longest side kept when embedding; plenty for a stamp printed at page size. */
const MAX_STAMP_SIDE = 2048;

/**
 * Embeds the stamp image. A photo with an EXIF orientation (most phone photos, JPEG or
 * PNG) is turned upright first: the preview shows it upright, but pdf-lib embeds the raw
 * pixels, so without this the stamp would land sideways and stretched. Very large images
 * are shrunk first too, so a 48MP photo does not take seconds and bloat the PDF, and an
 * animated PNG is flattened to its first frame, the one the preview shows.
 */
async function embedStamp(pdf: Awaited<ReturnType<typeof load>>, bytes: Uint8Array, info: StampImageInfo) {
  if (info.fillBytes) bytes = stripJpegFillBytes(bytes);
  if (info.kind === 'png') bytes = withFixedPngCrc(bytes);
  const turned = info.orientation !== undefined && info.orientation > 1 && info.orientation <= 8;
  const huge = Math.max(info.width, info.height) > MAX_STAMP_SIDE;
  if (!turned && !huge && !info.animated && typeof createImageBitmap === 'function') {
    // Structure alone is not proof: a PNG with corrupt IDAT or a JPEG with garbage
    // scan data embeds happily and renders as a black box. Decode a small copy
    // first, like the editor does when the image is chosen.
    try {
      const type = info.kind === 'png' ? 'image/png' : 'image/jpeg';
      const bitmap = await createImageBitmap(new Blob([bytes as Uint8Array<ArrayBuffer>], { type }), {
        resizeWidth: 64,
        resizeHeight: 64,
        resizeQuality: 'low',
      });
      bitmap.close();
    } catch {
      throw new LocalError('BAD_IMAGE');
    }
  }
  if ((turned || huge || info.animated) && typeof createImageBitmap === 'function' && typeof OffscreenCanvas === 'function') {
    try {
      const type = info.kind === 'png' ? 'image/png' : 'image/jpeg';
      const blob = new Blob([bytes as Uint8Array<ArrayBuffer>], { type });
      // Shrink while decoding, not after: a huge photo decoded at full size first
      // can freeze or crash a phone tab. EXIF orientations 5-8 swap width/height.
      const sideways = info.orientation !== undefined && info.orientation >= 5 && info.orientation <= 8;
      const shown = { width: sideways ? info.height : info.width, height: sideways ? info.width : info.height };
      const scale = Math.min(1, MAX_STAMP_SIDE / Math.max(shown.width, shown.height));
      const bitmap = await createImageBitmap(blob, {
        imageOrientation: 'from-image',
        ...(scale < 1
          ? {
              resizeWidth: Math.max(1, Math.round(shown.width * scale)),
              resizeHeight: Math.max(1, Math.round(shown.height * scale)),
              resizeQuality: 'high' as const,
            }
          : {}),
      });
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
      canvas.getContext('2d')!.drawImage(bitmap, 0, 0);
      bitmap.close();
      bytes = new Uint8Array(await (await canvas.convertToBlob({ type, quality: 0.92 })).arrayBuffer());
    } catch {
      throw new LocalError('BAD_IMAGE');
    }
  }
  try {
    return info.kind === 'png' ? await pdf.embedPng(bytes) : await pdf.embedJpg(bytes);
  } catch {
    // Structure looked right but the image itself is broken.
    throw new LocalError('BAD_IMAGE');
  }
}

/** Adds a PNG/JPG image (logo, seal, signature) onto the given pages at fixed positions. */
export async function addImageStamp(file: File, image: File, placements: StampPlacement[]): Promise<Output> {
  if (!placements.length) throw new LocalError('NO_STAMP');
  const bytes = new Uint8Array(await image.arrayBuffer());
  const info = stampImageInfo(bytes);
  if (!info) throw new LocalError('BAD_IMAGE');
  const pdf = await load(file);
  const { degrees } = await import('pdf-lib');
  const embedded = await embedStamp(pdf, bytes, info);
  const pages = pdf.getPages();
  for (const at of placements) {
    const page = pages[at.page];
    if (!page) continue;
    const box = visibleBox(page);
    const rotation = ((page.getRotation().angle % 360) + 360) % 360;
    const sideways = rotation === 90 || rotation === 270;
    const shownHeight = sideways ? box.width : box.height;
    // Displayed top-left box -> displayed bottom-left point, then back into page coordinates.
    const { x, y } = fromDisplayed(rotation, box, at.x, shownHeight - at.y - at.height);
    page.drawImage(embedded, { x, y, width: at.width, height: at.height, rotate: degrees(rotation) });
  }
  return save(pdf, `${baseName(file)}-stamped.pdf`, `Stamp added to ${placements.length} ${placements.length === 1 ? 'page' : 'pages'}`);
}
