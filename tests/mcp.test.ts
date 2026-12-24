// The MCP server end to end, over the real protocol: every tool runs on the fixtures and the files it
// writes are opened and checked, not just found.
import { copyFile, mkdtemp, readFile, symlink, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client, InMemoryTransport } from '@modelcontextprotocol/client';
import { PDFDocument } from 'pdf-lib';
import { strFromU8, unzipSync, zipSync } from 'fflate';
import { beforeAll, describe, expect, it } from 'vitest';
import { SkillsClient } from '@modelcontextprotocol/client/ext/skills';
import { STAR_NOTE, createServer, loadSkill } from '../mcp/src/server';
import { describe as describeError } from '../mcp/src/tools';
import { parseAudio } from '../src/engine/audio';
import { orient } from '../mcp/src/images';

let dir: string;
let client: Client;
const fixture = (name: string) => fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url));
const at = (name: string) => join(dir, name);

async function call(name: string, args: Record<string, unknown>) {
  const result = (await client.callTool({ name, arguments: args })) as { content: { text: string }[]; isError?: boolean };
  const text = result.content.map((c) => c.text).join('\n');
  return { text, isError: !!result.isError, saved: [...text.matchAll(/^Saved: (.+)$/gm)].map((m) => m[1]) };
}

const pdf = async (path: string) => PDFDocument.load(await readFile(path));
const widths = async (path: string) => (await pdf(path)).getPages().map((p) => Math.round(p.getWidth()));
const duration = async (path: string) => parseAudio(new Uint8Array(await readFile(path))).duration;

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'fizzdoc-mcp-'));
  for (const name of [
    'form.pdf',
    'links.pdf',
    'bookmarks.pdf',
    'user-password.pdf',
    'tone.mp3',
    'tone.m4a',
    'tone.opus',
    'speech.wav',
    'tone-48k.mp3',
    'report.docx',
    'text-only.pdf',
    'data.csv',
    'sheet.xlsx',
    'exif.jpg',
    'photo.jpg',
    'photo.png',
    'big-photo.jpg',
  ]) {
    await copyFile(fixture(name), at(name));
  }
  // Pages 100, 200 and 300 points wide, so page order can be read back; plus an author to remove.
  const doc = await PDFDocument.create();
  for (const w of [100, 200, 300]) doc.addPage([w, 400]);
  doc.setAuthor('Alice Example');
  await writeFile(at('sized.pdf'), await doc.save());

  const server = createServer(await loadSkill());
  const [a, b] = InMemoryTransport.createLinkedPair();
  client = new Client({ name: 'test', version: '1' });
  await Promise.all([server.connect(a), client.connect(b)]);
});

describe('fizzdoc MCP server', () => {
  it('lists every tool with a description and says nothing leaves the computer', async () => {
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual(
      [
        'audio_info',
        'clean_office',
        'delete_pdf_pages',
        'extract_pdf_pages',
        'merge_audio',
        'merge_pdf',
        'pdf_info',
        'protect_pdf',
        'remove_pdf_metadata',
        'reorder_pdf_pages',
        'rotate_pdf',
        'split_audio',
        'split_pdf',
        'trim_audio',
        'unlock_pdf',
        'extract_office_images',
        'word_to_markdown',
        'word_to_html',
        'excel_to_csv',
        'excel_to_json',
        'csv_to_excel',
        'json_to_excel',
        'pdf_to_text',
        'add_page_numbers',
        'watermark_pdf',
        'images_to_pdf',
        'remove_image_metadata',
        'make_qr_code',
        'convert_image',
        'compress_pdf',
        'compress_office',
      ].sort(),
    );
    for (const tool of tools) expect(tool.description!.length, tool.name).toBeGreaterThan(20);
    expect(client.getInstructions()).toContain('nothing is uploaded');
  });

  it('merges PDFs next to the first file and asks for a star once', async () => {
    const first = await call('merge_pdf', { files: [at('form.pdf'), at('links.pdf'), at('bookmarks.pdf')] });
    expect(first.isError).toBe(false);
    expect(first.saved).toEqual([at('form-merged.pdf')]);
    expect((await pdf(first.saved[0])).getPageCount()).toBe(9);
    expect(first.text).toContain(STAR_NOTE);

    // Never overwrites: the same job again gets a new name, and the star note isn't repeated.
    const again = await call('merge_pdf', { files: [at('form.pdf'), at('links.pdf')] });
    expect(again.saved).toEqual([at('form-merged (2).pdf')]);
    expect(again.text).not.toContain('star');
  });

  it('extracts, reorders and deletes pages in the order given', async () => {
    const extracted = await call('extract_pdf_pages', { file: at('sized.pdf'), pages: '3, 1' });
    expect(await widths(extracted.saved[0])).toEqual([300, 100]);
    const reordered = await call('reorder_pdf_pages', { file: at('sized.pdf'), order: '3, 1-' });
    expect(await widths(reordered.saved[0])).toEqual([300, 100, 200]);
    const trimmed = await call('delete_pdf_pages', { file: at('sized.pdf'), pages: '2', output: at('out/../trimmed.pdf') });
    expect(trimmed.saved).toEqual([at('trimmed.pdf')]);
    expect(await widths(trimmed.saved[0])).toEqual([100, 300]);
  });

  it('splits by ranges or every N pages', async () => {
    const byRange = await call('split_pdf', { file: at('sized.pdf'), ranges: ['1-2', '3'] });
    expect(await Promise.all(byRange.saved.map(widths))).toEqual([[100, 200], [300]]);
    const every = await call('split_pdf', { file: at('sized.pdf'), every: 1, output_dir: dir });
    expect(every.saved).toHaveLength(3);
    expect(await widths(every.saved[2])).toEqual([300]);
  });

  it('rotates chosen pages clockwise', async () => {
    const { saved } = await call('rotate_pdf', { file: at('sized.pdf'), angle: 90, pages: '2' });
    const rotations = (await pdf(saved[0])).getPages().map((p) => p.getRotation().angle);
    expect(rotations).toEqual([0, 90, 0]);
  });

  it('removes author and XMP metadata', async () => {
    const { saved } = await call('remove_pdf_metadata', { file: at('sized.pdf') });
    const doc = await pdf(saved[0]);
    expect(doc.getAuthor()).toBeUndefined();
    expect((await readFile(saved[0])).includes('Alice Example')).toBe(false);
  });

  it('protects and unlocks, and explains a wrong or missing password', async () => {
    const locked = await call('protect_pdf', { file: at('sized.pdf'), new_password: 'open sesame' });
    expect((await call('pdf_info', { file: locked.saved[0] })).text).toContain('"pages": null');

    const noPassword = await call('extract_pdf_pages', { file: locked.saved[0], pages: '1' });
    expect(noPassword.isError).toBe(true);
    expect(noPassword.text).toMatch(/password/i);
    const wrong = await call('unlock_pdf', { file: locked.saved[0], password: 'nope' });
    expect(wrong.isError).toBe(true);
    expect(wrong.text).toMatch(/password/i);

    const unlocked = await call('unlock_pdf', { file: locked.saved[0], password: 'open sesame' });
    expect(await widths(unlocked.saved[0])).toEqual([100, 200, 300]);
    const fixtureUnlocked = await call('unlock_pdf', { file: at('user-password.pdf'), password: 'test-only' });
    expect((await pdf(fixtureUnlocked.saved[0])).getPageCount()).toBe(3);
  });

  it('reports bad input in plain words without writing anything', async () => {
    const range = await call('extract_pdf_pages', { file: at('sized.pdf'), pages: '7' });
    expect(range.isError).toBe(true);
    expect(range.text).toContain('This PDF has 3 pages.');
    const missing = await call('pdf_info', { file: at('nope.pdf') });
    expect(missing.text).toContain('File not found');
    const notPdf = await call('rotate_pdf', { file: at('tone.mp3'), angle: 180 });
    expect(notPdf.isError).toBe(true);
    const infoNotPdf = await call('pdf_info', { file: at('tone.mp3') });
    expect(infoNotPdf.isError).toBe(true);
    expect(infoNotPdf.text).toContain('This is not a PDF file.');
    expect(range.saved).toEqual([]);
  });

  it('trims, splits and joins MP3, M4A, OPUS and WAV without re-encoding', async () => {
    const info = JSON.parse((await call('audio_info', { file: at('tone.mp3') })).text);
    expect(info.format).toBe('mp3');
    const full = info.seconds as number;

    const trimmed = await call('trim_audio', { file: at('tone.mp3'), start: '0:01', end: 3 });
    expect(await duration(trimmed.saved[0])).toBeCloseTo(2, 0);

    const parts = await call('split_audio', { file: at('tone.m4a'), at: ['1', '2.5'] });
    expect(parts.saved.map((p) => p.endsWith('.m4a'))).toEqual([true, true, true]);
    const lengths = await Promise.all(parts.saved.map(duration));
    expect(lengths.reduce((a, b) => a + b, 0)).toBeCloseTo(await duration(at('tone.m4a')), 1);
    expect(full).toBeGreaterThan(3);

    const opus = await call('split_audio', { file: at('tone.opus'), at: ['2.5'] });
    expect(opus.saved.map((p) => p.endsWith('.opus'))).toEqual([true, true]);
    const joined = await call('merge_audio', { files: opus.saved, output: at('joined.opus') });
    expect(await duration(joined.saved[0])).toBeCloseTo(6, 1);

    const wav = await call('split_audio', { file: at('speech.wav'), at: ['2.5'] });
    expect(wav.saved.map((p) => p.endsWith('.wav'))).toEqual([true, true]);
    const whole = await call('merge_audio', { files: wav.saved, output: at('joined.wav') });
    expect(await readFile(whole.saved[0])).toEqual(await readFile(at('speech.wav')));
  });

  it('joins audio files and refuses mismatched sample rates', async () => {
    const joined = await call('merge_audio', { files: [at('tone.mp3'), at('tone.mp3')] });
    expect(await duration(joined.saved[0])).toBeCloseTo(2 * (await duration(at('tone.mp3'))), 1);
    const mixed = await call('merge_audio', { files: [at('tone.mp3'), at('tone-48k.mp3')] });
    expect(mixed.isError).toBe(true);
    expect(mixed.text).toMatch(/different audio settings/);
    const bad = await call('trim_audio', { file: at('tone.mp3'), start: '5:00' });
    expect(bad.isError).toBe(true);
  });

  it('removes Office metadata and leaves the content in place', async () => {
    const src = at('report.docx');
    const entriesBefore = unzipSync(new Uint8Array(await readFile(src)));
    const coreBefore = strFromU8(entriesBefore['docProps/core.xml'] ?? new Uint8Array());
    expect(coreBefore).toMatch(/<dc:creator[^>]*>[^<]+<\/dc:creator>/);

    const { isError, saved } = await call('clean_office', { file: src });
    expect(isError).toBe(false);
    expect(saved).toHaveLength(1);
    expect(saved[0]).not.toBe(src);

    const entriesAfter = unzipSync(new Uint8Array(await readFile(saved[0])));
    const coreAfter = strFromU8(entriesAfter['docProps/core.xml'] ?? new Uint8Array());
    expect(coreAfter).not.toMatch(/<dc:creator[^>]*>[^<]+<\/dc:creator>/);
    expect(Object.keys(entriesAfter)).toContain('word/document.xml');
  });

  it('converts Word, Excel, CSV and JSON and the outputs read back', async () => {
    const md = await call('word_to_markdown', { file: at('report.docx') });
    expect(md.saved[0]).toMatch(/\.md$/);
    expect((await readFile(md.saved[0], 'utf8')).trim().length).toBeGreaterThan(20);
    const html = await call('word_to_html', { file: at('report.docx') });
    expect(await readFile(html.saved[0], 'utf8')).toMatch(/<html[\s\S]*data:image\/png/);
    const images = await call('extract_office_images', { file: at('report.docx') });
    expect(Object.keys(unzipSync(new Uint8Array(await readFile(images.saved[0]))))).toEqual(['image1.png']);

    const xlsx = await call('csv_to_excel', { file: at('data.csv') });
    const csv = await call('excel_to_csv', { file: xlsx.saved[0] });
    expect(await readFile(csv.saved[0], 'utf8')).toContain('"Smith, Jane"');
    const json = await call('excel_to_json', { file: xlsx.saved[0] });
    const rows = JSON.parse(await readFile(json.saved[0], 'utf8'));
    expect(JSON.stringify(rows)).toContain('Smith, Jane');
    const back = await call('json_to_excel', { file: json.saved[0] });
    expect(back.isError).toBe(false);
    expect(unzipSync(new Uint8Array(await readFile(back.saved[0])))['xl/workbook.xml']).toBeTruthy();

    await writeFile(at('broken.json'), '[{"a": 1},\n {"a": }]');
    const bad = await call('json_to_excel', { file: at('broken.json') });
    expect(bad.isError).toBe(true);
    expect(bad.text).toContain('valid JSON');
  });

  it('extracts PDF text, numbers pages and watermarks', async () => {
    const txt = await call('pdf_to_text', { file: at('text-only.pdf') });
    expect((await readFile(txt.saved[0], 'utf8')).trim().length).toBeGreaterThan(5);
    const blank = await call('pdf_to_text', { file: at('sized.pdf') });
    expect(blank.isError).toBe(true);
    expect(blank.text).toContain('OCR');

    const numbered = await call('add_page_numbers', { file: at('sized.pdf'), style: 'page-of' });
    expect(await widths(numbered.saved[0])).toEqual([100, 200, 300]);
    expect((await readFile(numbered.saved[0])).length).toBeGreaterThan((await readFile(at('sized.pdf'))).length);

    const marked = await call('watermark_pdf', { file: at('sized.pdf'), text: 'DRAFT' });
    expect(await widths(marked.saved[0])).toEqual([100, 200, 300]);
    const hindi = await call('watermark_pdf', { file: at('sized.pdf'), text: 'मसौदा' });
    expect(hindi.isError).toBe(true);
    expect(hindi.text).toContain('fizzdoc.com/watermark-pdf');
  });

  it('makes a PDF from images, strips photo GPS and saves a QR code', async () => {
    const made = await call('images_to_pdf', { files: [at('photo.jpg'), at('photo.png')] });
    expect((await pdf(made.saved[0])).getPageCount()).toBe(2);
    expect((await call('images_to_pdf', { files: [at('notes.webp')] })).isError).toBe(true);

    const { readExif } = await import('../src/engine/exif');
    expect(readExif(new Uint8Array(await readFile(at('exif.jpg')))).gps).toBeTruthy();
    const clean = await call('remove_image_metadata', { file: at('exif.jpg') });
    expect(readExif(new Uint8Array(await readFile(clean.saved[0]))).gps).toBeFalsy();

    // A valid JPEG with an MPF APP2 segment and a payload after EOI must come back with neither.
    const mpfPayload = Buffer.concat([Buffer.from('MPF\0'), Buffer.from('HIDDEN-MPF')]);
    const mpfSegment = Buffer.concat([
      Buffer.from([0xff, 0xe2, ((mpfPayload.length + 2) >> 8) & 0xff, (mpfPayload.length + 2) & 0xff]),
      mpfPayload,
    ]);
    const crafted = Buffer.concat([
      Buffer.from([0xff, 0xd8]),
      mpfSegment,
      Buffer.from([0xff, 0xda, 0x00, 0x04, 0x11, 0x22, 0xff, 0xd9]),
      Buffer.from('HIDDEN-AFTER-EOI'),
    ]);
    await writeFile(at('crafted.jpg'), crafted);
    const craftedClean = await call('remove_image_metadata', { file: at('crafted.jpg') });
    const cleanedBytes = await readFile(craftedClean.saved[0]);
    expect(cleanedBytes.includes('HIDDEN-MPF')).toBe(false);
    expect(cleanedBytes.includes('HIDDEN-AFTER-EOI')).toBe(false);
    expect(cleanedBytes.subarray(-2)).toEqual(Buffer.from([0xff, 0xd9]));
    expect(readExif(new Uint8Array(cleanedBytes)).hasMetadata).toBe(false);

    // A cut-off JPEG is refused, never written out as "-clean" with its GPS still inside.
    await writeFile(at('cut.jpg'), (await readFile(at('exif.jpg'))).subarray(0, 400));
    const cut = await call('remove_image_metadata', { file: at('cut.jpg') });
    expect(cut.isError).toBe(true);
    expect(existsSync(at('cut-clean.jpg'))).toBe(false);

    const qr = await call('make_qr_code', { text: 'https://fizzdoc.com', output: at('code.svg') });
    expect(qr.saved).toEqual([at('code.svg')]);
    expect(await readFile(qr.saved[0], 'utf8')).toMatch(/^<svg width="\d+" height="\d+"/);
  });

  it('compresses, resizes and converts images, and compresses PDF and Office pictures', async () => {
    const size = async (path: string) => {
      const doc = await PDFDocument.create();
      const bytes = await readFile(path);
      const image = bytes[0] === 0x89 ? await doc.embedPng(bytes) : await doc.embedJpg(bytes);
      return [image.width, image.height];
    };
    expect(await size(at('big-photo.jpg'))).toEqual([1800, 1350]);

    const resized = await call('convert_image', { file: at('big-photo.jpg'), width: 800 });
    expect(resized.saved).toEqual([at('big-photo-800x600.jpg')]);
    expect(await size(resized.saved[0])).toEqual([800, 600]);
    expect(resized.text).toMatch(/800 × 600 JPEG · \d+ KB · \d+% smaller/);

    const fitted = await call('convert_image', { file: at('big-photo.jpg'), max_kb: 50 });
    expect((await readFile(fitted.saved[0])).length).toBeLessThanOrEqual(50 * 1024);
    expect(Math.max(...(await size(fitted.saved[0])))).toBeGreaterThanOrEqual(320);

    const png = await call('convert_image', { file: at('photo.jpg'), format: 'png', scale: 200 });
    expect(png.saved[0]).toMatch(/\.png$/);
    const [w] = await size(at('photo.jpg'));
    expect((await size(png.saved[0]))[0]).toBe(w * 2);

    const webp = await call('convert_image', { file: at('photo.png'), format: 'webp' });
    const head = await readFile(webp.saved[0]);
    expect([head.subarray(0, 4).toString(), head.subarray(8, 12).toString()]).toEqual(['RIFF', 'WEBP']);

    // EXIF/GPS goes, and the agent is told.
    const gps = await call('convert_image', { file: at('exif.jpg'), quality: 0.5 });
    expect(gps.text).toContain('EXIF, GPS');
    const { readExif } = await import('../src/engine/exif');
    expect(readExif(new Uint8Array(await readFile(gps.saved[0]))).gps).toBeFalsy();

    await writeFile(at('anim.gif'), Buffer.from('GIF89a'));
    const gif = await call('convert_image', { file: at('anim.gif') });
    expect([gif.isError, gif.text.includes('fizzdoc.com/convert-image')]).toEqual([true, true]);
    expect((await call('convert_image', { file: at('photo.jpg'), max_kb: 1 })).isError).toBe(true);

    // A PDF holding a big photo on a small page gets smaller and keeps its pages.
    const doc = await PDFDocument.create();
    const photo = await doc.embedJpg(await readFile(at('big-photo.jpg')));
    for (let i = 0; i < 2; i++) doc.addPage([300, 225]).drawImage(photo, { x: 0, y: 0, width: 300, height: 225 });
    await writeFile(at('photo-doc.pdf'), await doc.save());
    const small = await call('compress_pdf', { file: at('photo-doc.pdf'), level: 'high' });
    expect(small.text).toMatch(/% smaller/);
    expect((await readFile(small.saved[0])).length).toBeLessThan((await readFile(at('photo-doc.pdf'))).length / 2);
    expect((await pdf(small.saved[0])).getPageCount()).toBe(2);

    // A Word file with a large JPEG inside.
    const parts = unzipSync(await readFile(at('report.docx')));
    parts['word/media/photo.jpg'] = new Uint8Array(await readFile(at('big-photo.jpg')));
    await writeFile(at('photo-report.docx'), zipSync(parts));
    const office = await call('compress_office', { file: at('photo-report.docx'), level: 'strong' });
    const shrunk = unzipSync(await readFile(office.saved[0]))['word/media/photo.jpg'];
    expect(shrunk.length).toBeLessThan(parts['word/media/photo.jpg'].length);
    expect(office.saved[0]).toMatch(/photo-report-compressed\.docx$/);
  }, 60_000); // WebAssembly encoders: a few seconds per large photo

  it('turns photos upright from their EXIF orientation', () => {
    // 2×1 pixels, red then blue (one 32-bit value each); 6 means "turn 90° clockwise".
    const px = (data: Uint8ClampedArray) => [...new Uint32Array(data.buffer)];
    const image = { data: new Uint8ClampedArray(new Uint32Array([1, 2]).buffer), width: 2, height: 1 };
    expect([orient(image, 6).width, orient(image, 6).height, ...px(orient(image, 6).data)]).toEqual([1, 2, 1, 2]);
    expect(px(orient(image, 3).data)).toEqual([2, 1]);
    expect(px(orient(image, 8).data)).toEqual([2, 1]);
    expect(orient(image, 1)).toBe(image);
  });

  it('returns structured results that match the output schema', async () => {
    const { tools } = await client.listTools();
    expect(tools.filter((t) => t.outputSchema).length).toBe(29);
    const result = (await client.callTool({ name: 'rotate_pdf', arguments: { file: at('sized.pdf'), angle: 90 } })) as { structuredContent?: { summary: string; written: string[]; notes: string[] } };
    expect(result.structuredContent?.written).toHaveLength(1);
    expect(result.structuredContent?.summary).toMatch(/3 pages/);
  });

  it('serves the Fizzdoc skill over the MCP skills extension', async () => {
    const skills = new SkillsClient(client);
    expect(skills.supported).toBe(true);
    const { skills: entries } = await skills.list();
    expect(entries.map((e) => e.uri)).toEqual(['skill://fizzdoc/SKILL.md']);
    const manifest = await skills.read(entries[0]!);
    expect(JSON.stringify(manifest)).toContain('merge_pdf');
  });

  it('sets explicit tool annotations on every tool', async () => {
    const { tools } = await client.listTools();
    for (const tool of tools) {
      expect(typeof tool.annotations?.readOnlyHint, tool.name).toBe('boolean');
      expect(typeof tool.annotations?.destructiveHint, tool.name).toBe('boolean');
      expect(typeof tool.annotations?.idempotentHint, tool.name).toBe('boolean');
      expect(typeof tool.annotations?.openWorldHint, tool.name).toBe('boolean');
    }
  });

  it('masks passwords in fallback errors and enforces FIZZDOC_ROOT against .. and symlinks', async () => {
    const masked = describeError(new Error('qpdf --password=super-secret-value failed'));
    expect(masked).toContain('password=[redacted]');
    expect(masked).not.toContain('super-secret-value');

    const rootDir = await mkdtemp(join(tmpdir(), 'fizzdoc-root-'));
    const inside = join(rootDir, 'inside.pdf');
    await copyFile(at('sized.pdf'), inside);
    const escapeLink = join(rootDir, 'escape.pdf');
    await symlink(at('sized.pdf'), escapeLink);

    process.env.FIZZDOC_ROOT = rootDir;
    try {
      const ok = await call('pdf_info', { file: inside });
      expect(ok.isError).toBe(false);

      const outsideInput = await call('pdf_info', { file: join(rootDir, '..', 'outside.pdf') });
      expect(outsideInput.isError).toBe(true);
      expect(outsideInput.text).toContain('FIZZDOC_ROOT');

      const symlinkInput = await call('pdf_info', { file: escapeLink });
      expect(symlinkInput.isError).toBe(true);
      expect(symlinkInput.text).toContain('FIZZDOC_ROOT');

      const outsideOutput = await call('rotate_pdf', { file: inside, angle: 90, output: join(rootDir, '..', 'escaped.pdf') });
      expect(outsideOutput.isError).toBe(true);
      expect(outsideOutput.text).toContain('FIZZDOC_ROOT');
    } finally {
      delete process.env.FIZZDOC_ROOT;
    }
  });
});
