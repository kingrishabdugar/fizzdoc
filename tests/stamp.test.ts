import { readFileSync } from 'node:fs';
import { PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { PDFArray, PDFDocument as Doc, PDFName, PDFNumber, decodePDFRawStream, degrees } from 'pdf-lib';
import {
  WATERMARK_COLORS,
  addImageStamp,
  addPageNumbers,
  fromDisplayed,
  numberAt,
  stampBox,
  stampImageInfo,
  watermarkLayout,
  watermarkPdf,
  winAnsiSafe,
  withFixedPngCrc,
} from '../src/engine/stamp';

const file = (name: string) => new File([readFileSync(new URL(`./fixtures/${name}`, import.meta.url))], name, { type: 'application/pdf' });
const contents = async (blob: Blob) => {
  const pdf = await PDFDocument.load(new Uint8Array(await blob.arrayBuffer()));
  return { pdf, pages: pdf.getPages().length };
};

describe('numberAt', () => {
  const box = { x: 0, y: 0, width: 600, height: 800 };
  it('centres at the bottom, and hugs the right margin otherwise', () => {
    expect(numberAt('bottom-center', box, 20, 10)).toEqual({ x: 290, y: 24 });
    expect(numberAt('bottom-right', box, 20, 10).x).toBe(556);
    expect(numberAt('top-right', box, 20, 10).y).toBe(766);
  });
  it('respects a CropBox that does not start at 0,0', () => {
    expect(numberAt('bottom-center', { ...box, x: 100, y: 50 }, 20, 10)).toEqual({ x: 390, y: 74 });
  });
});

describe('fromDisplayed', () => {
  const box = { x: 0, y: 0, width: 600, height: 800 };
  it('maps the displayed bottom-left corner back onto the page for every rotation', () => {
    expect(fromDisplayed(0, box, 0, 0)).toEqual({ x: 0, y: 0 });
    expect(fromDisplayed(90, box, 0, 0)).toEqual({ x: 600, y: 0 });
    expect(fromDisplayed(180, box, 0, 0)).toEqual({ x: 600, y: 800 });
    expect(fromDisplayed(270, box, 0, 0)).toEqual({ x: 0, y: 800 });
  });
  it('keeps an offset CropBox', () => {
    expect(fromDisplayed(90, { ...box, x: 10, y: 20 }, 5, 7)).toEqual({ x: 603, y: 25 });
  });
});

describe('addPageNumbers', () => {
  it('numbers rotated pages', async () => {
    const pdf = await Doc.create();
    for (const r of [0, 90, 180, 270]) pdf.addPage([600, 800]).setRotation(degrees(r));
    const input = new File([Buffer.from(await pdf.save())], 'rotated.pdf', { type: 'application/pdf' });
    const out = await addPageNumbers(input);
    expect(out.summary).toBe('4 pages numbered');
    expect((await contents(out.blob)).pages).toBe(4);
  });
  it('numbers every page and keeps the page count', async () => {
    const out = await addPageNumbers(file('mixed.pdf'), { start: 5, style: 'page-of' });
    expect(out.name).toBe('mixed-numbered.pdf');
    expect(out.summary).toBe('3 pages numbered');
    expect((await contents(out.blob)).pages).toBe(3);
  });
  it('rejects an encrypted PDF with a clear code', async () => {
    await expect(addPageNumbers(file('user-password.pdf'))).rejects.toMatchObject({ code: 'PDF_PASSWORD' });
  });
});

describe('watermarkLayout', () => {
  const box = { x: 0, y: 0, width: 600, height: 800 };
  const metrics = { naturalWidth: 10, heightRatio: 1, image: false };

  it('draws the default diagonal at 70% of the diagonal, rotated along it', () => {
    const layout = watermarkLayout(box, metrics);
    const angle = Math.atan2(box.height, box.width);
    const size = Math.min(160, (Math.hypot(box.width, box.height) * 0.7) / metrics.naturalWidth);
    const width = metrics.naturalWidth * size;
    expect(layout.angle).toBeCloseTo(angle);
    expect(layout.size).toBeCloseTo(size);
    expect(layout.width).toBeCloseTo(width);
    expect(layout.x).toBeCloseTo(300 - (Math.cos(angle) * width) / 2 + (Math.sin(angle) * size) / 3);
    expect(layout.y).toBeCloseTo(400 - (Math.sin(angle) * width) / 2 - (Math.cos(angle) * size) / 3);
  });

  it('places horizontal watermarks at the centre, top and bottom', () => {
    const horizontalSize = Math.min(160, (box.width * 0.7) / metrics.naturalWidth);
    const center = watermarkLayout(box, metrics, { position: 'center' });
    const top = watermarkLayout(box, metrics, { position: 'top' });
    const bottom = watermarkLayout(box, metrics, { position: 'bottom' });
    const margin = 600 * 0.04;
    for (const layout of [center, top, bottom]) {
      expect(layout.angle).toBe(0);
      expect(layout.x).toBeCloseTo(300 - layout.width / 2);
      expect(layout.size).toBeCloseTo(horizontalSize);
    }
    expect(center.y).toBeCloseTo(400 - horizontalSize / 3);
    expect(top.y).toBeCloseTo(800 - margin - horizontalSize * 0.75);
    expect(bottom.y).toBeCloseTo(margin + horizontalSize * 0.25);
    expect(top.y).toBeGreaterThan(center.y);
    expect(center.y).toBeGreaterThan(bottom.y);
  });

  it('keeps an offset CropBox', () => {
    const offset = { ...box, x: 100, y: 50 };
    const center = watermarkLayout(offset, metrics, { position: 'center' });
    const top = watermarkLayout(offset, metrics, { position: 'top' });
    const bottom = watermarkLayout(offset, metrics, { position: 'bottom' });
    expect(center.x).toBeCloseTo(400 - center.width / 2);
    expect(center.y).toBeCloseTo(450 - center.size / 3);
    expect(top.y).toBeCloseTo(850 - 600 * 0.04 - center.size * 0.75);
    expect(bottom.y).toBeCloseTo(50 + 600 * 0.04 + center.size * 0.25);
  });

  it('scales small and large around auto without overflowing the page', () => {
    const auto = watermarkLayout(box, metrics);
    const small = watermarkLayout(box, metrics, { size: 'small' });
    const large = watermarkLayout(box, metrics, { size: 'large' });
    expect(small.size).toBeCloseTo(auto.size * 0.6);
    expect(large.size).toBeGreaterThan(auto.size);
    expect(large.width).toBeLessThanOrEqual(Math.hypot(box.width, box.height) * 0.95);
    // A long watermark already fills the 70% target: large is capped at 95% of the span.
    const long = watermarkLayout(box, { ...metrics, naturalWidth: 100 }, { position: 'center', size: 'large' });
    expect(long.width).toBeLessThanOrEqual(box.width * 0.95);
  });

  it('centres images by their height, not the text baseline', () => {
    const image = { naturalWidth: 10, heightRatio: 1.4, image: true };
    const center = watermarkLayout(box, image, { position: 'center' });
    const top = watermarkLayout(box, image, { position: 'top' });
    const bottom = watermarkLayout(box, image, { position: 'bottom' });
    expect(center.y).toBeCloseTo(400 - center.height / 2);
    expect(top.y).toBeCloseTo(800 - 600 * 0.04 - top.height);
    expect(bottom.y).toBeCloseTo(600 * 0.04);
  });

  it('falls back to today’s defaults for missing or unknown options', () => {
    const fallback = watermarkLayout(box, metrics, { position: 'sideways' as never, size: 'huge' as never });
    expect(fallback).toEqual(watermarkLayout(box, metrics));
  });
});

describe('watermarkPdf', () => {
  const blank = async () => {
    const pdf = await Doc.create();
    pdf.addPage([600, 800]);
    return new File([Buffer.from(await pdf.save())], 'blank.pdf', { type: 'application/pdf' });
  };
  const pageContent = async (blob: Blob) => {
    const pdf = await PDFDocument.load(new Uint8Array(await blob.arrayBuffer()));
    const page = pdf.getPages()[0];
    const contents = page.node.Contents()!;
    const refs = contents instanceof PDFArray ? contents.asArray() : [contents];
    let out = '';
    for (const ref of refs) out += Buffer.from(decodePDFRawStream(pdf.context.lookup(ref) as never).decode()).toString();
    return out;
  };

  it('stamps every page', async () => {
    const out = await watermarkPdf(file('mixed.pdf'), { text: 'CONFIDENTIAL', opacity: 0.3 });
    expect(out.summary).toBe('3 pages watermarked');
    expect((await contents(out.blob)).pages).toBe(3);
  });
  it('refuses empty text instead of producing a blank stamp', async () => {
    await expect(watermarkPdf(file('mixed.pdf'), { text: '  ' })).rejects.toMatchObject({ code: 'NO_WATERMARK' });
  });
  it('keeps the original diagonal grey look by default', async () => {
    const plain = await watermarkPdf(file('mixed.pdf'), { text: 'CONFIDENTIAL', opacity: 0.3 });
    const explicit = await watermarkPdf(file('mixed.pdf'), {
      text: 'CONFIDENTIAL',
      opacity: 0.3,
      position: 'diagonal',
      color: 'grey',
      size: 'auto',
    });
    const fallback = await watermarkPdf(file('mixed.pdf'), {
      text: 'CONFIDENTIAL',
      opacity: 0.3,
      position: 'sideways' as never,
      color: 'purple' as never,
      size: 'huge' as never,
    });
    const content = await pageContent(plain.blob);
    expect(content).toContain('0.55 0.55 0.55 rg');
    expect(await pageContent(explicit.blob)).toBe(content);
    expect(await pageContent(fallback.blob)).toBe(content);
  });
  it('draws the chosen colour, position and size', async () => {
    const input = await blank();
    const red = await watermarkPdf(input, { text: 'CONFIDENTIAL', color: 'red' });
    const blue = await watermarkPdf(input, { text: 'CONFIDENTIAL', color: 'blue' });
    expect(await pageContent(red.blob)).toContain('0.8 0.15 0.15 rg');
    expect(await pageContent(blue.blob)).toContain('0.15 0.32 0.8 rg');

    const top = await watermarkPdf(input, { text: 'CONFIDENTIAL', position: 'top', size: 'small' });
    const bottom = await watermarkPdf(input, { text: 'CONFIDENTIAL', position: 'bottom', size: 'large' });
    const topContent = await pageContent(top.blob);
    const bottomContent = await pageContent(bottom.blob);
    expect(topContent).not.toBe(bottomContent);

    // Top/bottom watermarks are horizontal; the default diagonal keeps its rotation.
    expect(topContent).toContain('1 0 0 1');
    const diagonal = await watermarkPdf(input, { text: 'CONFIDENTIAL' });
    expect(await pageContent(diagonal.blob)).not.toContain('1 0 0 1');
  });
  it('defines matching canvas colours for non-Latin text', () => {
    // The browser draws non-Latin text on a canvas; both renderers must agree on the colour.
    expect(WATERMARK_COLORS.grey.css).toBe('rgb(140, 140, 140)');
    expect(WATERMARK_COLORS.red.css).toBe('rgb(204, 38, 38)');
    expect(WATERMARK_COLORS.blue.css).toBe('rgb(38, 82, 204)');
  });
  // Text outside Latin-1 is drawn by the browser instead (covered in the e2e suite).
  it('knows which text the standard fonts can draw', () => {
    expect(winAnsiSafe('Café ✓ 2026')).toBe('Café  2026');
  });
});

describe('addImageStamp', () => {
  // 1x1 transparent PNG.
  const png = () => new File([Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=', 'base64')], 'seal.png', { type: 'image/png' });
  // The cm lines pdf-lib wrote for a page: where the image was put, and how big.
  const drawn = async (blob: Blob, index: number) => {
    const pdf = await PDFDocument.load(new Uint8Array(await blob.arrayBuffer()));
    const page = pdf.getPages()[index];
    let text = '';
    const contents = page.node.Contents()!;
    const refs = contents instanceof PDFArray ? contents.asArray() : [contents];
    for (const ref of refs)
      text += Buffer.from(decodePDFRawStream(pdf.context.lookup(ref) as never).decode()).toString();
    return text;
  };
  it('stamps fixed coordinates on chosen pages only', async () => {
    const out = await addImageStamp(file('mixed.pdf'), png(), [
      { page: 0, x: 40, y: 50, width: 120, height: 60 },
      { page: 2, x: 40, y: 50, width: 120, height: 60 },
    ]);
    expect(out.name).toBe('mixed-stamped.pdf');
    expect(out.summary).toBe('Stamp added to 2 pages');
    const pdf = await PDFDocument.load(new Uint8Array(await out.blob.arrayBuffer()));
    expect(pdf.getPages().length).toBe(3);
  });
  it('keeps the image ratio on a page of a different shape', async () => {
    // Placed on mixed.pdf page 1 (420x595), applied to page 2 (595x420) as well.
    // A square logo a quarter of the page wide stays square on both.
    const at = { x: 0.1, y: 0.1, width: 0.25 };
    expect(stampBox(at, { width: 420, height: 595 }, 1)).toEqual({ x: 42, y: 59.5, width: 105, height: 105 });
    const second = stampBox(at, { width: 595, height: 420 }, 1);
    expect(second).toEqual({ x: 59.5, y: 42, width: 148.75, height: 148.75 });
    const out = await addImageStamp(file('mixed.pdf'), png(), [{ page: 1, ...second }]);
    // Drawn at that spot and size, measured from the bottom of the page.
    const text = await drawn(out.blob, 1);
    expect(text).toContain('1 0 0 1 59.5 229.25 cm');
    expect(text).toContain('148.75 0 0 148.75 0 0 cm');
  });
  it('keeps a tall image inside the page', () => {
    // Half the page wide at ratio 1:2 would be taller than the page, so it shrinks to fit.
    expect(stampBox({ x: 0.9, y: 0.9, width: 0.5 }, { width: 595, height: 420 }, 0.5)).toEqual({
      x: 385,
      y: 0,
      width: 210,
      height: 420,
    });
  });
  it('puts the image at the right spot on a rotated page', async () => {
    const pdf = await Doc.create();
    pdf.addPage([600, 800]).setRotation(degrees(90));
    const input = new File([Buffer.from(await pdf.save())], 'rotated.pdf', { type: 'application/pdf' });
    // Displayed page is 800x600. Top-left box at 40,50, size 120x60.
    const out = await addImageStamp(input, png(), [{ page: 0, x: 40, y: 50, width: 120, height: 60 }]);
    const text = await drawn(out.blob, 0);
    expect(text).toContain('1 0 0 1 110 40 cm');
    expect(text).toContain('120 0 0 60 0 0 cm');
  });
  it('draws in page points on a /UserUnit page, not viewport units', async () => {
    // Large-format PDFs carry /UserUnit: pdf.js scales its viewport by it, but
    // placements are page points. The editor divides it back out; the engine
    // must draw exactly the points it was given.
    const pdf = await Doc.create();
    const page = pdf.addPage([420, 595]);
    page.node.set(PDFName.of('UserUnit'), PDFNumber.of(2));
    const input = new File([Buffer.from(await pdf.save())], 'drawing.pdf', { type: 'application/pdf' });
    const out = await addImageStamp(input, png(), [{ page: 0, x: 42, y: 59.5, width: 105, height: 105 }]);
    const text = await drawn(out.blob, 0);
    expect(text).toContain('1 0 0 1 42 430.5 cm');
    expect(text).toContain('105 0 0 105 0 0 cm');
  });
  it('refuses no placement and non-image files', async () => {
    await expect(addImageStamp(file('mixed.pdf'), png(), [])).rejects.toMatchObject({ code: 'NO_STAMP' });
    const bad = new File(['hello'], 'x.txt', { type: 'text/plain' });
    await expect(addImageStamp(file('mixed.pdf'), bad, [{ page: 0, x: 0, y: 0, width: 10, height: 10 }])).rejects.toMatchObject({ code: 'BAD_IMAGE' });
  });
  it('refuses a corrupt image with a clear code, not a pdf-lib error', async () => {
    // Right magic bytes, broken body: pdf-lib would throw its own raw error.
    const corruptPng = new File([Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3, 4])], 'seal.png', { type: 'image/png' });
    const corruptJpg = new File([Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4])], 'seal.jpg', { type: 'image/jpeg' });
    const at = [{ page: 0, x: 0, y: 0, width: 10, height: 10 }];
    await expect(addImageStamp(file('mixed.pdf'), corruptPng, at)).rejects.toMatchObject({ code: 'BAD_IMAGE' });
    await expect(addImageStamp(file('mixed.pdf'), corruptJpg, at)).rejects.toMatchObject({ code: 'BAD_IMAGE' });
  });
  it('refuses truncated images instead of freezing or stamping blank', async () => {
    const at = [{ page: 0, x: 0, y: 0, width: 10, height: 10 }];
    const whole = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=', 'base64');
    const cutPng = new File([whole.subarray(0, whole.length - 20)], 'seal.png', { type: 'image/png' });
    const jpg = readFileSync(new URL('./fixtures/exif.jpg', import.meta.url));
    const cutJpg = new File([jpg.subarray(0, Math.floor(jpg.length / 2))], 'seal.jpg', { type: 'image/jpeg' });
    expect(stampImageInfo(new Uint8Array(whole))).toMatchObject({ kind: 'png', width: 1, height: 1 });
    expect(stampImageInfo(new Uint8Array(jpg))).toMatchObject({ kind: 'jpg' });
    await expect(addImageStamp(file('mixed.pdf'), cutPng, at)).rejects.toMatchObject({ code: 'BAD_IMAGE' });
    await expect(addImageStamp(file('mixed.pdf'), cutJpg, at)).rejects.toMatchObject({ code: 'BAD_IMAGE' });
    // GIF/WebP are not stamp formats.
    const gif = new File([Buffer.from('R0lGODlhAQABAAAAACw=', 'base64')], 'seal.gif', { type: 'image/gif' });
    await expect(addImageStamp(file('mixed.pdf'), gif, at)).rejects.toMatchObject({ code: 'BAD_IMAGE' });
  });
  it('embeds a JPEG with fill bytes, which pdf-lib rejects as they are', async () => {
    const jpg = readFileSync(new URL('./fixtures/photo.jpg', import.meta.url));
    // Extra 0xFFs before the first marker and before the end marker.
    const fill = Buffer.concat([
      jpg.subarray(0, 2),
      Buffer.from([0xff, 0xff]),
      jpg.subarray(2, jpg.length - 2),
      Buffer.from([0xff]),
      jpg.subarray(jpg.length - 2),
    ]);
    expect(stampImageInfo(new Uint8Array(fill))).toMatchObject({ kind: 'jpg', fillBytes: true });
    const out = await addImageStamp(file('mixed.pdf'), new File([fill], 'seal.jpg', { type: 'image/jpeg' }), [
      { page: 0, x: 0, y: 0, width: 10, height: 10 },
    ]);
    expect(out.summary).toBe('Stamp added to 1 page');
  });
  it('never throws on a truncated image, fill bytes included', async () => {
    const jpg = readFileSync(new URL('./fixtures/photo.jpg', import.meta.url));
    const fill = Buffer.concat([jpg.subarray(0, 2), Buffer.from([0xff, 0xff]), jpg.subarray(2)]);
    // Cut at every length: the validator answers, it does not blow up. Cut
    // inside the fill bytes and the first marker is where it used to throw.
    for (let n = 0; n < fill.length; n++) expect(() => stampImageInfo(new Uint8Array(fill.subarray(0, n)))).not.toThrow();
    const cut = new File([fill.subarray(0, 7)], 'seal.jpg', { type: 'image/jpeg' });
    await expect(
      addImageStamp(file('mixed.pdf'), cut, [{ page: 0, x: 0, y: 0, width: 10, height: 10 }]),
    ).rejects.toMatchObject({ code: 'BAD_IMAGE' });
  });
  it('accepts tiny valid images, 1x1 included', async () => {
    // The classic 1x1 transparent PNG (png() above) carries a wrong CRC:
    // createImageBitmap refuses it in the browser, so the editor repairs the
    // CRCs and retries. The engine side must keep accepting it and friends.
    const classic = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=', 'base64');
    const repaired = withFixedPngCrc(new Uint8Array(classic));
    expect(repaired).not.toEqual(new Uint8Array(classic)); // IDAT CRC was wrong
    expect(stampImageInfo(repaired)).toMatchObject({ kind: 'png', width: 1, height: 1 });
    expect(withFixedPngCrc(repaired)).toEqual(repaired); // already right: untouched
    const tiny: [string, string, string][] = [
      ['seal.png', 'image/png', 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII='], // 1x1 transparent
      ['seal.png', 'image/png', 'iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAFElEQVR42mNk+M/QwMDAwMDEAAUAFyYBg9/dvxMAAAAASUVORK5CYII='], // 2x2 RGBA
      ['seal.png', 'image/png', 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAA6fptVAAAACklEQVR42mNoAAAAggCB2kUIOwAAAABJRU5ErkJggg=='], // 1x1 grayscale
      ['seal.png', 'image/png', 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNoYAAAAQMAga3osnQAAAAASUVORK5CYII='], // 1x1 gray+alpha
      ['seal.jpg', 'image/jpeg', '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAYEBQYFBAYGBQYHBwYIChAKCgkJChQODwwQFxQYGBcUFhYaHSUfGhsjHBYWICwgIyYnKSopGR8tMC0oMCUoKSj/wAARCAABAAEDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAf/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFAEBAAAAAAAAAAAAAAAAAAAAB//EABQRAQAAAAAAAAAAAAAAAAAAAAD/2gAMAwEAAhEDEQA/ALoAfAr/2Q=='], // 1x1
      ['seal.jpg', 'image/jpeg', '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAYEBQYFBAYGBQYHBwYIChAKCgkJChQODwwQFxQYGBcUFhYaHSUfGhsjHBYWICwgIyYnKSopGR8tMC0oMCUoKSj/2wBDAQcHBwoIChMKChMoGhYaKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCj/wAARCAACAAIDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAX/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFAEBAAAAAAAAAAAAAAAAAAAAB//EABQRAQAAAAAAAAAAAAAAAAAAAAD/2gAMAwEAAhEDEQA/ALoAfAr/2Q=='], // 2x2
      ['seal.jpg', 'image/jpeg', '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAYEBQYFBAYGBQYHBwYIChAKCgkJChQODwwQFxQYGBcUFhYaHSUfGhsjHBYWICwgIyYnKSopGR8tMC0oMCUoKSj/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAAAP/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AP//Z'], // 1x1 grayscale
    ];
    for (const [name, type, data] of tiny) {
      const bytes = Buffer.from(data, 'base64');
      expect(stampImageInfo(new Uint8Array(bytes))).toBeDefined();
      const out = await addImageStamp(file('mixed.pdf'), new File([bytes], name, { type }), [
        { page: 0, x: 0, y: 0, width: 10, height: 10 },
      ]);
      expect(out.summary).toBe('Stamp added to 1 page');
    }
  });
  it('spots an animated PNG, so it can be flattened instead of failing at save', () => {
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=', 'base64');
    const actl = Buffer.alloc(20);
    actl.writeUInt32BE(8, 0);
    actl.write('acTL', 4);
    actl.writeUInt32BE(2, 8); // two frames
    const apng = Buffer.concat([png.subarray(0, 33), actl, png.subarray(33)]);
    expect(stampImageInfo(new Uint8Array(apng))).toMatchObject({ kind: 'png', animated: true });
    expect(stampImageInfo(new Uint8Array(png))).toMatchObject({ kind: 'png', animated: false });
  });
  it('ignores a PNG eXIf chunk after IDAT, like browsers do', () => {
    // 40x20 PNG, eXIf orientation 6. Before IDAT it counts; after IDAT browsers
    // ignore it, so reading it would swap the stamp ratio against the preview.
    const before = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAACgAAAAUCAIAAABwJOjsAAAAGmVYSWZJSSoACAAAAAEAEgEDAAEAAAAGAAAAAAAAALdIESkAAAAqSURBVHicY/zPQD5gZCBfNxMF9lIERi0etXjU4lGLRy0etXjU4lGL6Q8AZjACJxMMYDUAAAAASUVORK5CYII=',
      'base64',
    );
    expect(stampImageInfo(new Uint8Array(before))).toMatchObject({ kind: 'png', orientation: 6 });
    const exif = before.subarray(33, 33 + 8 + 26 + 4);
    const after = Buffer.concat([before.subarray(0, 33), before.subarray(33 + exif.length, before.length - 12), exif, before.subarray(before.length - 12)]);
    expect(stampImageInfo(new Uint8Array(after))?.orientation).toBeUndefined();
  });
  it('draws inside the visible page when CropBox is bigger than MediaBox', async () => {
    // pdf.js clips the CropBox to the MediaBox, so the editor shows 420x595.
    // The stamp must land in those coordinates, not the raw 620x795 CropBox.
    const pdf = await Doc.create();
    const page = pdf.addPage([420, 595]);
    page.node.set(PDFName.of('CropBox'), pdf.context.obj([-100, -100, 520, 695]));
    const input = new File([Buffer.from(await pdf.save())], 'crop.pdf', { type: 'application/pdf' });
    const out = await addImageStamp(input, png(), [{ page: 0, x: 42, y: 59.5, width: 105, height: 105 }]);
    const text = await drawn(out.blob, 0);
    expect(text).toContain('1 0 0 1 42 430.5 cm');
  });
});
