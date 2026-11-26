import { describe, expect, it } from 'vitest';
import { DPI, ID_PRESETS, mmToPx, setJpegDpi, sheetLayout } from '../src/engine/id-photo';

describe('id-photo presets and sheet layouts', () => {
  it('computes exact 300 DPI pixel dimensions for India, US, UK/Schengen, OCI and PAN presets', () => {
    const byId = Object.fromEntries(ID_PRESETS.map((p) => [p.id, p]));
    expect(byId['india-passport']).toMatchObject({ widthPx: 413, heightPx: 531 });
    expect(byId['us-passport']).toMatchObject({ widthPx: 600, heightPx: 600 });
    expect(byId['uk-schengen']).toMatchObject({ widthPx: 413, heightPx: 531 });
    expect(byId['oci']).toMatchObject({ widthPx: 600, heightPx: 600 });
    expect(byId['pan-form']).toMatchObject({ widthPx: 295, heightPx: 413 });
    expect(mmToPx(25.4, DPI)).toBe(300);
  });

  it('lays out non-overlapping 4x6 and A4 print sheets inside bounds', () => {
    for (const preset of ID_PRESETS) {
      for (const kind of ['4x6', 'a4'] as const) {
        const layout = sheetLayout(preset, kind);
        expect(layout.cells.length).toBeGreaterThanOrEqual(2);
        for (let i = 0; i < layout.cells.length; i++) {
          const [x, y, w, h] = layout.cells[i];
          expect(w).toBe(preset.widthPx);
          expect(h).toBe(preset.heightPx);
          expect(x).toBeGreaterThanOrEqual(0);
          expect(y).toBeGreaterThanOrEqual(0);
          expect(x + w).toBeLessThanOrEqual(layout.sheetW);
          expect(y + h).toBeLessThanOrEqual(layout.sheetH);
          for (let j = i + 1; j < layout.cells.length; j++) {
            const [x2, y2, w2, h2] = layout.cells[j];
            const separated = x + w <= x2 || x2 + w2 <= x || y + h <= y2 || y2 + h2 <= y;
            expect(separated).toBe(true);
          }
        }
      }
    }
  });

  it('stamps a valid 300 DPI JFIF APP0 header into a JPEG', () => {
    const minimalJpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
    const stamped = setJpegDpi(minimalJpeg, 300);
    expect(stamped[0]).toBe(0xff);
    expect(stamped[1]).toBe(0xd8);
    expect(stamped[2]).toBe(0xff);
    expect(stamped[3]).toBe(0xe0);
    expect(stamped[13]).toBe(1); // inches
    expect((stamped[14] << 8) | stamped[15]).toBe(300);
    expect((stamped[16] << 8) | stamped[17]).toBe(300);
    // Re-stamping an existing JFIF header updates in place without growing the buffer.
    const restamped = setJpegDpi(stamped, 600);
    expect(restamped.length).toBe(stamped.length);
    expect((restamped[14] << 8) | restamped[15]).toBe(600);
  });
});
