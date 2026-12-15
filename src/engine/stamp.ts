// Page numbers and text watermarks, drawn onto existing pages with pdf-lib. The original page
// content is kept as it is; the stamp is added on top.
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
    const box = page.getCropBox();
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
    const box = page.getCropBox();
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

/**
 * Embeds the stamp image. A JPEG with an EXIF orientation (most phone photos) is turned
 * upright first: the preview shows it upright, but pdf-lib embeds the raw pixels, so
 * without this the stamp would land sideways and stretched. PNGs are embedded as they are.
 */
async function embedStamp(pdf: Awaited<ReturnType<typeof load>>, bytes: Uint8Array, isPng: boolean) {
  if (!isPng) {
    const orientation = readExif(bytes).orientation;
    if (orientation && orientation > 1 && orientation <= 8 && typeof createImageBitmap === 'function' && typeof OffscreenCanvas === 'function') {
      try {
        const bitmap = await createImageBitmap(new Blob([bytes as Uint8Array<ArrayBuffer>], { type: 'image/jpeg' }), {
          imageOrientation: 'from-image',
        });
        const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
        canvas.getContext('2d')!.drawImage(bitmap, 0, 0);
        bitmap.close();
        bytes = new Uint8Array(await (await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.92 })).arrayBuffer());
      } catch {
        throw new LocalError('BAD_IMAGE');
      }
    }
  }
  try {
    return isPng ? await pdf.embedPng(bytes) : await pdf.embedJpg(bytes);
  } catch {
    // Magic bytes looked right but the image itself is broken.
    throw new LocalError('BAD_IMAGE');
  }
}

/** Adds a PNG/JPG image (logo, seal, signature) onto the given pages at fixed positions. */
export async function addImageStamp(file: File, image: File, placements: StampPlacement[]): Promise<Output> {
  if (!placements.length) throw new LocalError('NO_STAMP');
  const bytes = new Uint8Array(await image.arrayBuffer());
  const isPng = bytes[0] === 0x89 && bytes[1] === 0x50;
  const isJpg = bytes[0] === 0xff && bytes[1] === 0xd8;
  if (!isPng && !isJpg) throw new LocalError('BAD_IMAGE');
  const pdf = await load(file);
  const { degrees } = await import('pdf-lib');
  const embedded = await embedStamp(pdf, bytes, isPng);
  const pages = pdf.getPages();
  for (const at of placements) {
    const page = pages[at.page];
    if (!page) continue;
    const box = page.getCropBox();
    const rotation = ((page.getRotation().angle % 360) + 360) % 360;
    const sideways = rotation === 90 || rotation === 270;
    const shownHeight = sideways ? box.width : box.height;
    // Displayed top-left box -> displayed bottom-left point, then back into page coordinates.
    const { x, y } = fromDisplayed(rotation, box, at.x, shownHeight - at.y - at.height);
    page.drawImage(embedded, { x, y, width: at.width, height: at.height, rotate: degrees(rotation) });
  }
  return save(pdf, `${baseName(file)}-stamped.pdf`, `Stamp added to ${placements.length} ${placements.length === 1 ? 'page' : 'pages'}`);
}
