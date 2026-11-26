import { describe, expect, it } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import {
  applyScanFilter,
  buildScannedPdf,
  computeHomography,
  detectPageQuad,
  estimateOutputSize,
  orderCorners,
  warpPerspective,
  type Quad,
} from '../src/engine/doc-scanner';

describe('doc-scanner engine', () => {
  it('orders arbitrary 4 corners into [TL, TR, BR, BL]', () => {
    const ordered = orderCorners([
      { x: 90, y: 120 },
      { x: 10, y: 15 },
      { x: 12, y: 118 },
      { x: 88, y: 18 },
    ]);
    expect(ordered).toEqual([
      { x: 10, y: 15 },
      { x: 88, y: 18 },
      { x: 90, y: 120 },
      { x: 12, y: 118 },
    ]);
  });

  it('auto-detects a bright white page sitting on a dark background', () => {
    const w = 100;
    const h = 100;
    const rgba = new Uint8ClampedArray(w * h * 4);
    // Dark desk background (30, 30, 30)
    for (let i = 0; i < w * h; i++) {
      rgba[i * 4] = 30;
      rgba[i * 4 + 1] = 30;
      rgba[i * 4 + 2] = 30;
      rgba[i * 4 + 3] = 255;
    }
    // White sheet from (20, 15) to (80, 85)
    for (let y = 15; y <= 85; y++) {
      for (let x = 20; x <= 80; x++) {
        const i = (y * w + x) * 4;
        rgba[i] = rgba[i + 1] = rgba[i + 2] = 245;
      }
    }
    const quad = detectPageQuad(rgba, w, h);
    expect(quad[0].x).toBeGreaterThanOrEqual(18);
    expect(quad[0].x).toBeLessThanOrEqual(24);
    expect(quad[2].x).toBeGreaterThanOrEqual(76);
    expect(quad[2].y).toBeGreaterThanOrEqual(80);
  });

  it('computes homography and flattens a perspective quad cleanly', () => {
    const w = 64;
    const h = 64;
    const src = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        src[i] = x < 32 ? 240 : 40;
        src[i + 1] = y < 32 ? 200 : 80;
        src[i + 2] = 120;
        src[i + 3] = 255;
      }
    }
    const quad: Quad = [
      { x: 8, y: 8 },
      { x: 56, y: 8 },
      { x: 56, y: 56 },
      { x: 8, y: 56 },
    ];
    const H = computeHomography(quad, quad);
    expect(H[0]).toBeCloseTo(1, 5);
    expect(H[4]).toBeCloseTo(1, 5);

    const out = warpPerspective(src, w, h, quad, 32, 32);
    expect(out.length).toBe(32 * 32 * 4);
    // Top-left quadrant should stay bright red
    expect(out[(4 * 32 + 4) * 4]).toBeGreaterThan(200);
    // Bottom-right quadrant should stay dark red
    expect(out[(26 * 32 + 26) * 4]).toBeLessThan(60);
  });

  it('applies B&W adaptive threshold, grayscale, and magic colour filters', () => {
    const w = 32;
    const h = 32;
    const makeBuf = () => {
      const b = new Uint8ClampedArray(w * h * 4);
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const i = (y * w + x) * 4;
          const dark = x > 10 && x < 20 && y > 10 && y < 20;
          b[i] = dark ? 25 : 210;
          b[i + 1] = dark ? 30 : 205;
          b[i + 2] = dark ? 35 : 200;
          b[i + 3] = 255;
        }
      }
      return b;
    };

    const bw = applyScanFilter(makeBuf(), w, h, 'bw');
    for (let i = 0; i < w * h; i++) {
      expect(bw[i * 4] === 0 || bw[i * 4] === 255).toBe(true);
    }

    const gray = applyScanFilter(makeBuf(), w, h, 'gray');
    expect(gray[0]).toBe(gray[1]);
    expect(gray[1]).toBe(gray[2]);

    const magic = applyScanFilter(makeBuf(), w, h, 'magic');
    // Paper background is brightened close to white
    expect(magic[0]).toBeGreaterThan(235);
  });

  it('estimates aspect-preserving output dimensions and builds a multi-page PDF', async () => {
    const size = estimateOutputSize(
      [
        { x: 0, y: 0 },
        { x: 2000, y: 0 },
        { x: 2000, y: 3000 },
        { x: 0, y: 3000 },
      ],
      1800,
    );
    expect(size).toEqual({ width: 1200, height: 1800 });

    // Minimal valid 1x1 JPEG bytes
    const tinyJpeg = Uint8Array.from(
      Buffer.from(
        '/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=',
        'base64',
      ),
    );
    const pdfBytes = await buildScannedPdf([
      { jpeg: tinyJpeg, width: 600, height: 800 },
      { jpeg: tinyJpeg, width: 800, height: 600 },
    ]);
    const loaded = await PDFDocument.load(pdfBytes);
    expect(loaded.getPageCount()).toBe(2);
  });

  it('handles degenerate collinear quads and flat uniform images safely', () => {
    const collapsed: Quad = [
      { x: 10, y: 10 },
      { x: 10, y: 10 },
      { x: 50, y: 50 },
      { x: 50, y: 50 },
    ];
    expect(() => computeHomography(collapsed, collapsed)).toThrow();

    // Uniform gray image should fall back to safe 6% inset quad
    const flat = new Uint8ClampedArray(100 * 100 * 4).fill(128);
    const fallback = detectPageQuad(flat, 100, 100);
    expect(fallback[0]).toEqual({ x: 6, y: 6 });
    expect(fallback[2]).toEqual({ x: 94, y: 94 });
  });
});
