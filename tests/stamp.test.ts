import { readFileSync } from 'node:fs';
import { PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { PDFDocument as Doc, degrees } from 'pdf-lib';
import { addImageStamp, addPageNumbers, fromDisplayed, numberAt, watermarkPdf, winAnsiSafe } from '../src/engine/stamp';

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

describe('watermarkPdf', () => {
  it('stamps every page', async () => {
    const out = await watermarkPdf(file('mixed.pdf'), { text: 'CONFIDENTIAL', opacity: 0.3 });
    expect(out.summary).toBe('3 pages watermarked');
    expect((await contents(out.blob)).pages).toBe(3);
  });
  it('refuses empty text instead of producing a blank stamp', async () => {
    await expect(watermarkPdf(file('mixed.pdf'), { text: '  ' })).rejects.toMatchObject({ code: 'NO_WATERMARK' });
  });
  // Text outside Latin-1 is drawn by the browser instead (covered in the e2e suite).
  it('knows which text the standard fonts can draw', () => {
    expect(winAnsiSafe('Café ✓ 2026')).toBe('Café  2026');
  });
});

describe('addImageStamp', () => {
  // 1x1 transparent PNG.
  const png = () => new File([Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=', 'base64')], 'seal.png', { type: 'image/png' });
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
  it('refuses no placement and non-image files', async () => {
    await expect(addImageStamp(file('mixed.pdf'), png(), [])).rejects.toMatchObject({ code: 'NO_STAMP' });
    const bad = new File(['hello'], 'x.txt', { type: 'text/plain' });
    await expect(addImageStamp(file('mixed.pdf'), bad, [{ page: 0, x: 0, y: 0, width: 10, height: 10 }])).rejects.toMatchObject({ code: 'BAD_IMAGE' });
  });
});
