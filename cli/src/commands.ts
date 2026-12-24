// The fizzdoc commands: one per tool, files in, new files out (never overwritten).
import { extname } from 'node:path';
import { parseArgs } from 'node:util';
import * as t from './index';

const HELP = `fizzdoc: PDF, audio, Office and image tools that run on your computer. Nothing is uploaded.

Usage: fizzdoc <command> <files...> [options]

PDF
  merge a.pdf b.pdf          join PDFs (or MP3/M4A/OPUS/WAV files) in order
  split a.pdf --every 2      or --pages "1-3,4-9" (audio: --at 1:30,3:00)
  extract a.pdf --pages 1-3  keep these pages
  delete a.pdf --pages 2,5   remove these pages
  reorder a.pdf --pages "3,1-2,4-"
  rotate a.pdf --angle 90    [--pages 1-2]
  protect a.pdf --new-password SECRET
  unlock a.pdf --password SECRET
  page-numbers a.pdf         [--position bottom-center] [--start 1] [--style page-of]
  watermark a.pdf --text DRAFT [--opacity 0.2]
  to-text a.pdf              [--format md]
  images-to-pdf a.jpg b.png

Audio (MP3, M4A, OPUS, WAV; no re-encoding)
  trim song.mp3 --start 0:30 [--end 1:45]
  split song.mp3 --at 1:30,3:00
  merge a.mp3 b.mp3

Compress and images (JPG, PNG, WebP)
  compress a.pdf             [--level low|medium|high|extreme]; DOCX/XLSX/PPTX: [--level light|strong]
  compress photo.jpg --max-kb 100   or [--quality 0.7]
  resize photo.jpg --width 1200     or --height 800, --scale 50
  convert photo.png --format webp   jpg, png or webp [--quality 0.8]

Office, data and images
  to-markdown a.docx  |  to-html a.docx  |  office-images a.pptx
  to-csv a.xlsx  |  to-json a.xlsx  |  to-excel data.csv (or .json)
  strip FILE                 remove metadata from a PDF, JPG, DOCX, XLSX or PPTX
  qr "https://example.com"   QR code as SVG
  info FILE                  pages of a PDF, or length of an MP3/M4A/OPUS/WAV

AI agents
  mcp                        run as an MCP server (stdio) for Claude, Codex, Cursor and others

Options: -o, --output PATH · --password P (for locked input PDFs) · --json · -h, --help · -v, --version
Every tool, in your browser: https://fizzdoc.com`;

const { values: o, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    output: { type: 'string', short: 'o' },
    password: { type: 'string' },
    'new-password': { type: 'string' },
    pages: { type: 'string' },
    every: { type: 'string' },
    at: { type: 'string' },
    angle: { type: 'string' },
    start: { type: 'string' },
    end: { type: 'string' },
    text: { type: 'string' },
    opacity: { type: 'string' },
    position: { type: 'string' },
    style: { type: 'string' },
    format: { type: 'string' },
    level: { type: 'string' },
    quality: { type: 'string' },
    'max-kb': { type: 'string' },
    width: { type: 'string' },
    height: { type: 'string' },
    scale: { type: 'string' },
    json: { type: 'boolean' },
    help: { type: 'boolean', short: 'h' },
    version: { type: 'boolean', short: 'v' },
  },
});

const [cmd, ...files] = positionals;
const need = (v: string | undefined, flag: string) => {
  if (!v) throw new t.ToolError(`${cmd} needs ${flag}.`);
  return v;
};
const first = () => need(files[0], 'a file');
const isAudio = (f = files[0] ?? '') => /^\.(mp3|m4a|opus|ogg|oga|wav)$/i.test(extname(f));
const list = (v: string) => v.split(',').map((s) => s.trim()).filter(Boolean);
const num = (v: string | undefined) => (v === undefined ? undefined : Number(v));
const pw = o.password;
const image = () =>
  t.convertImage(
    first(),
    {
      format: o.format === 'jpg' ? 'jpeg' : (o.format as never),
      quality: num(o.quality),
      targetKb: num(o['max-kb']),
      width: num(o.width),
      height: num(o.height),
      scale: num(o.scale),
    },
    o.output,
  );

const commands: Record<string, () => Promise<unknown>> = {
  merge: () => (isAudio() ? t.mergeAudio(files, o.output) : t.mergePdf(files, o.output, files.map(() => pw ?? ''))),
  split: () =>
    isAudio()
      ? t.splitAudio(first(), list(need(o.at, '--at')), o.output)
      : t.splitPdf(first(), o.every ? { every: Number(o.every) } : { ranges: list(need(o.pages, '--pages or --every')) }, o.output, pw),
  extract: () => t.extractPdfPages(first(), need(o.pages, '--pages'), o.output, pw),
  delete: () => t.deletePdfPages(first(), need(o.pages, '--pages'), o.output, pw),
  reorder: () => t.reorderPdfPages(first(), need(o.pages, '--pages'), o.output, pw),
  rotate: () => t.rotatePdf(first(), Number(o.angle ?? 90) as 90, o.pages, o.output, pw),
  protect: () => t.protectPdf(first(), need(o['new-password'], '--new-password'), o.output, pw),
  unlock: () => t.unlockPdf(first(), need(pw, '--password'), o.output),
  'page-numbers': () =>
    t.addPageNumbers(first(), { position: o.position as never, start: num(o.start), style: o.style as never }, o.output),
  watermark: () => t.watermarkPdf(first(), need(o.text, '--text'), num(o.opacity), o.output),
  'to-text': () => t.pdfToText(first(), o.format === 'md' ? 'md' : 'txt', o.output),
  'images-to-pdf': () => t.imagesToPdf(files, o.output),
  trim: () => t.trimAudio(first(), need(o.start, '--start'), o.end, o.output),
  'to-markdown': () => t.wordToMarkdown(first(), o.output),
  'to-html': () => t.wordToHtml(first(), o.output),
  'office-images': () => t.extractOfficeImages(first(), o.output),
  'to-csv': () => t.excelToCsv(first(), o.output),
  'to-json': () => t.excelToJson(first(), o.output),
  'to-excel': () => (/\.json$/i.test(first()) ? t.jsonToExcel(first(), o.output) : t.csvToExcel(first(), o.output)),
  strip: () => {
    const f = first();
    if (/\.pdf$/i.test(f)) return t.removePdfMetadata(f, o.output, pw);
    if (/\.jpe?g$/i.test(f)) return t.removeImageMetadata(f, o.output);
    return t.cleanOffice(f, o.output);
  },
  compress: () => {
    const f = first();
    if (/\.pdf$/i.test(f)) return t.compressPdf(f, o.level as never, o.output);
    if (/\.(docx|xlsx|pptx)$/i.test(f)) return t.compressOffice(f, o.level as never, o.output);
    return image();
  },
  resize: image,
  convert: image,
  qr: () => t.makeQrCode(need(files.join(' '), 'the text or link'), o.output),
  info: () => (isAudio() ? t.audioInfo(first()) : t.pdfInfo(first())),
};

if (o.version) {
  console.log(process.env.FIZZDOC_VERSION ?? 'dev');
} else if (o.help || !cmd) {
  console.log(HELP);
} else if (!commands[cmd]) {
  console.error(`Unknown command "${cmd}". Run "fizzdoc --help" for the list.`);
  process.exitCode = 2;
} else {
  // qpdf and pdf.js print their own diagnostics; the command reports results and errors itself.
  const quiet = { log: console.log, warn: console.warn, error: console.error };
  console.log = console.warn = console.error = () => {};
  try {
    const result = await Promise.resolve().then(commands[cmd]).finally(() => Object.assign(console, quiet));
    if (o.json) console.log(JSON.stringify(result, null, 2));
    else if (result && typeof result === 'object' && 'written' in result) {
      const r = result as t.Result;
      console.log(r.summary);
      for (const f of r.written) console.log(`  → ${f}`);
      for (const n of r.notes) console.log(`  note: ${n}`);
    } else console.log(JSON.stringify(result, null, 2));
  } catch (error) {
    console.error(t.describe(error));
    process.exitCode = 1;
  }
}
