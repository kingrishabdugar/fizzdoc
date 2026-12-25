import { readFileSync } from 'node:fs';
import { PDFArray, PDFDocument, PDFName, PDFNumber, decodePDFRawStream, degrees } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { signPdf } from '../src/engine/sign';

const file = (name: string) => new File([readFileSync(new URL(`./fixtures/${name}`, import.meta.url))], name, { type: 'application/pdf' });
// 1x1 transparent PNG.
const png = () => new File([Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=', 'base64')], 'signature.png', { type: 'image/png' });

const drawn = async (blob: Blob, index: number) => {
  const pdf = await PDFDocument.load(new Uint8Array(await blob.arrayBuffer()));
  const page = pdf.getPages()[index];
  let text = '';
  const contents = page.node.Contents()!;
  const refs = contents instanceof PDFArray ? contents.asArray() : [contents];
  for (const ref of refs) text += Buffer.from(decodePDFRawStream(pdf.context.lookup(ref) as never).decode()).toString();
  return text;
};

describe('signPdf', () => {
  it('signs chosen pages and names the result -signed.pdf', async () => {
    const out = await signPdf(file('mixed.pdf'), png(), [
      { page: 0, x: 40, y: 50, width: 120, height: 60 },
      { page: 2, x: 40, y: 50, width: 120, height: 60 },
    ]);
    expect(out.name).toBe('mixed-signed.pdf');
    expect(out.summary).toBe('Signed 2 pages');
    const bytes = new Uint8Array(await out.blob.arrayBuffer());
    expect(Buffer.from(bytes.subarray(0, 5)).toString()).toBe('%PDF-');
    const pdf = await PDFDocument.load(bytes);
    expect(pdf.getPages().length).toBe(3);
    expect(pdf.getPages()[0].node.Resources()!.lookup(PDFName.of('XObject'))).toBeTruthy();
    expect(pdf.getPages()[2].node.Resources()!.lookup(PDFName.of('XObject'))).toBeTruthy();
    expect(pdf.getPages()[1].node.Resources()?.lookup(PDFName.of('XObject'))).toBeFalsy();
    expect(await drawn(out.blob, 0)).toContain('1 0 0 1 40 485 cm');
    expect(await drawn(out.blob, 2)).toContain('1 0 0 1 40 390 cm');
  });

  it('reports one signed page for a single placement', async () => {
    const out = await signPdf(file('mixed.pdf'), png(), [{ page: 0, x: 10, y: 20, width: 100, height: 40 }]);
    expect(out.summary).toBe('Signed 1 page');
  });

  it('places the signature on a rotated page', async () => {
    const pdf = await PDFDocument.create();
    pdf.addPage([600, 800]).setRotation(degrees(90));
    const input = new File([Buffer.from(await pdf.save())], 'rotated.pdf', { type: 'application/pdf' });
    const out = await signPdf(input, png(), [{ page: 0, x: 40, y: 50, width: 120, height: 60 }]);
    const text = await drawn(out.blob, 0);
    expect(text).toContain('1 0 0 1 110 40 cm');
    expect(text).toContain('120 0 0 60 0 0 cm');
  });

  it('draws in page points on a /UserUnit page and leaves the input untouched', async () => {
    const pdf = await PDFDocument.create();
    pdf.addPage([420, 595]).node.set(PDFName.of('UserUnit'), PDFNumber.of(2));
    const original = Buffer.from(await pdf.save());
    const input = new File([original], 'drawing.pdf', { type: 'application/pdf' });
    const out = await signPdf(input, png(), [{ page: 0, x: 42, y: 59.5, width: 105, height: 105 }]);
    const text = await drawn(out.blob, 0);
    expect(text).toContain('1 0 0 1 42 430.5 cm');
    expect(text).toContain('105 0 0 105 0 0 cm');
    expect(Buffer.from(await input.arrayBuffer()).equals(original)).toBe(true);
  });

  it('refuses an empty placement list with NO_SIGNATURE', async () => {
    await expect(signPdf(file('mixed.pdf'), png(), [])).rejects.toMatchObject({ code: 'NO_SIGNATURE' });
  });

  it('refuses a non-image signature with BAD_IMAGE', async () => {
    const bad = new File(['hello'], 'signature.txt', { type: 'text/plain' });
    await expect(signPdf(file('mixed.pdf'), bad, [{ page: 0, x: 0, y: 0, width: 10, height: 10 }])).rejects.toMatchObject({ code: 'BAD_IMAGE' });
  });
});
