// Fizzdoc's PDF and audio engines as plain functions over local files. This is what the MCP server
// exposes; it has no MCP code of its own so it can be tested directly. Nothing here uses the
// network: files are read from disk, processed in memory and written back as new files.
import { existsSync, realpathSync } from 'node:fs';
import { readFile, stat, writeFile } from 'node:fs/promises';
import { File as NodeFile } from 'node:buffer';
import { createRequire } from 'node:module';
import { basename, dirname, extname, isAbsolute, join, relative, resolve } from 'node:path';
import createQpdf from '@neslinesli93/qpdf-wasm';
import { AudioError, extension, formatTime, framesBetween, parseAudio, parseTime, write, type Track } from '../../src/engine/audio';
import { compressOffice as compressOfficeEngine, compressPdf as compressPdfEngine, hasMetadata, PDF_LEVELS, type ConvertOptions, type PdfLevel } from '../../src/engine/compress';
import { csvToXlsx, jsonToXlsx, pdfToText as pdfToTextEngine, xlsxToCsv, xlsxToJson } from '../../src/engine/convert';
import { stripJpegMetadata } from '../../src/engine/exif';
import { LocalError, cleanOffice as cleanOfficeEngine, extractOfficeImages as extractOfficeImagesEngine, imagesToPdf as imagesToPdfEngine, type Output } from '../../src/engine/local';
import { docxToHtmlFile } from '../../src/engine/office';
import { docxToMarkdown } from '../../src/engine/office-markdown';
import { DEFAULT_STYLE, svg as qrSvg } from '../../src/engine/qr';
import { addPageNumbers as addPageNumbersEngine, type NumberPosition, watermarkPdf as watermarkPdfEngine, winAnsiSafe } from '../../src/engine/stamp';
import { PdfError, countPages, runJob, type Job, type Qpdf } from '../../src/engine/pdf';
import { UI, type UiKey } from '../../src/i18n';
import { convertImage as convertImageEngine, nodeCodec, sniff } from './images';

export interface Result {
  /** Files written, in order. */
  written: string[];
  /** One line describing the result, e.g. "3 files merged into 12 pages". */
  summary: string;
  /** Anything the output does not carry over from the input. */
  notes: string[];
}

/** A problem the user can fix: a wrong password, a bad page range, a missing file. */
export class ToolError extends Error {}

// A single-file build (bun --compile) embeds the wasm and sets its path here before loading this module.
const wasm: string =
  (globalThis as { FIZZDOC_QPDF_WASM?: string }).FIZZDOC_QPDF_WASM ?? createRequire(import.meta.url).resolve('@neslinesli93/qpdf-wasm/dist/qpdf.wasm');

// The package's types omit Emscripten's print hooks and FS.writeFile, which it does support.
type Engine = Qpdf & { FS: Qpdf['FS'] & { writeFile(path: string, data: Uint8Array): void } };
const quiet = () => {}; // qpdf's own stderr lines; errors reach the user as plain messages instead
const engine = () => (createQpdf as unknown as (options: object) => Promise<Engine>)({ locateFile: () => wasm, print: quiet, printErr: quiet });
const ui = (key: string) => UI[key as UiKey] ?? key;

/** Plain-English message for any error a tool can throw. */
export function describe(error: unknown): string {
  if (error instanceof ToolError) return error.message;
  if (error instanceof PdfError) {
    const text = ui(`error.${error.code}`);
    return error.code === 'BAD_RANGE' && error.pages ? `${text} This PDF has ${error.pages} pages.` : text;
  }
  if (error instanceof AudioError) return ui(`error.${error.code}`).replace('{detail}', error.detail);
  if (error instanceof LocalError) {
    if (error.code === 'TOO_LARGE') return 'That size is too large (over 100 megapixels). Choose a smaller size.';
    if (error.code === 'NOT_OFFICE') return 'This is not an Office file (.docx, .xlsx or .pptx).';
    const text = ui(`error.${error.code}`);
    if (text.startsWith('error.')) return `Could not process the file (${error.code}).`;
    return text.replace(/\{(\w+)\}/g, (m, k) => String(error.vars?.[k] ?? m));
  }
  const msg = (error instanceof Error ? error.message : String(error)).replace(/(password\s*[:=]\s*)(\S+)/gi, '$1[redacted]');
  return `Something went wrong: ${msg}`;
}

// ---------------------------------------------------------------------------------------------
// Files
// ---------------------------------------------------------------------------------------------

/** When FIZZDOC_ROOT is set, keep every read and write inside it (resolving symlinks and ..). */
function assertInRoot(path: string): string {
  const raw = process.env.FIZZDOC_ROOT?.trim();
  if (!raw) return path;
  let root: string;
  try {
    root = realpathSync(resolve(raw));
  } catch {
    throw new ToolError('FIZZDOC_ROOT directory does not exist.');
  }
  let probe = resolve(path);
  const tail: string[] = [];
  while (!existsSync(probe)) {
    const parent = dirname(probe);
    if (parent === probe) break;
    tail.unshift(basename(probe));
    probe = parent;
  }
  const real = existsSync(probe) ? join(realpathSync(probe), ...tail) : resolve(path);
  const rel = relative(root, real);
  if (rel === '..' || rel.startsWith('../') || rel.startsWith('..\\') || isAbsolute(rel)) throw new ToolError('Path is outside FIZZDOC_ROOT.');
  return path;
}

async function input(path: string) {
  const full = assertInRoot(resolve(path));
  const info = await stat(full).catch(() => null);
  if (!info?.isFile()) throw new ToolError(`File not found: ${full}`);
  return full;
}

const stem = (path: string) => basename(path, extname(path));

/** The requested path, or one next to the input; never an existing file ("a (2).pdf" instead). */
function target(requested: string | undefined, next: string, name: string) {
  const path = assertInRoot(requested ? resolve(requested) : join(dirname(next), name));
  if (!existsSync(path)) return path;
  const ext = extname(path);
  for (let i = 2; ; i++) {
    const candidate = `${path.slice(0, path.length - ext.length)} (${i})${ext}`;
    if (!existsSync(candidate)) return candidate;
  }
}

async function save(path: string, bytes: Uint8Array | Blob) {
  const data = bytes instanceof Blob ? new Uint8Array(await bytes.arrayBuffer()) : bytes;
  await writeFile(path, data, { flag: 'wx' }); // wx: fail rather than overwrite, even in a race
  return path;
}

// ---------------------------------------------------------------------------------------------
// PDF (qpdf compiled to WebAssembly: lossless, keeps forms, links and bookmarks)
// ---------------------------------------------------------------------------------------------

/** Runs one job on a fresh engine, so no file or password outlives the call. */
async function pdfJob(files: string[], job: Job, passwords: (string | undefined)[] = []) {
  const q = await engine();
  const paths: string[] = [];
  for (const [i, file] of files.entries()) {
    q.FS.writeFile(`/in${i}.pdf`, await readFile(file));
    paths.push(`/in${i}.pdf`);
  }
  // The password given is tried once; a second request means it was wrong.
  return runJob(q, paths, job, async (file, attempt) => {
    if (attempt > 1) throw new PdfError('BAD_PASSWORD');
    return passwords[file] ?? null;
  });
}

const pdfNotes = (warnings: string[]) => warnings.map((w) => ui(`warning.${w}`));
const pages = (n: number) => `${n} page${n === 1 ? '' : 's'}`;

async function onePdf(file: string, job: Job, suffix: string, output?: string, password?: string): Promise<Result> {
  const path = await input(file);
  const result = await pdfJob([path], job, [password]);
  const written = await save(target(output, path, `${stem(path)}-${suffix}.pdf`), result.output);
  return { written: [written], summary: `Saved ${pages(result.pageCount)}`, notes: pdfNotes(result.warnings) };
}

export async function pdfInfo(file: string) {
  const path = await input(file);
  const bytes = await readFile(path);
  // PDF readers accept the %PDF- header anywhere in the first 1 KB.
  if (!new TextDecoder('latin1').decode(bytes.subarray(0, 1024)).includes('%PDF-')) throw new ToolError('This is not a PDF file.');
  const q = await engine();
  q.FS.writeFile('/in.pdf', bytes);
  const count = await countPages(q, '/in.pdf');
  return {
    file: path,
    bytes: (await stat(path)).size,
    pages: count,
    note: count === null ? 'The page count needs the password (or the file is damaged).' : undefined,
  };
}

export async function mergePdf(files: string[], output?: string, passwords?: string[]): Promise<Result> {
  if (files.length < 2) throw new ToolError('Give at least two PDF files to merge.');
  const paths = await Promise.all(files.map(input));
  const result = await pdfJob(paths, { op: 'merge' }, passwords);
  const written = await save(target(output, paths[0], `${stem(paths[0])}-merged.pdf`), result.output);
  return { written: [written], summary: `${paths.length} files merged into ${pages(result.pageCount)}`, notes: pdfNotes(result.warnings) };
}

/** Keeps the listed pages in the order given: "1-3, 8" or, to reorder, "3, 1-2, 4-". */
export const extractPdfPages = (file: string, range: string, output?: string, password?: string) =>
  onePdf(file, { op: 'split', pages: range }, 'pages', output, password);

export const reorderPdfPages = (file: string, order: string, output?: string, password?: string) =>
  onePdf(file, { op: 'split', pages: order }, 'reordered', output, password);

export const deletePdfPages = (file: string, range: string, output?: string, password?: string) =>
  onePdf(file, { op: 'delete', pages: range }, 'trimmed', output, password);

export function rotatePdf(file: string, angle: 90 | 180 | 270, range?: string, output?: string, password?: string) {
  return onePdf(file, { op: 'rotate', angle, pages: range }, 'rotated', output, password);
}

export const protectPdf = (file: string, newPassword: string, output?: string, password?: string) =>
  onePdf(file, { op: 'protect', password: newPassword }, 'protected', output, password);

export const unlockPdf = (file: string, password: string, output?: string) => onePdf(file, { op: 'unlock' }, 'unlocked', output, password);

export const removePdfMetadata = (file: string, output?: string, password?: string) =>
  onePdf(file, { op: 'clean' }, 'clean', output, password);

/** Splits into several files: one per range ("1-3", "4-9"), or every N pages. */
export async function splitPdf(
  file: string,
  split: { ranges?: string[]; every?: number },
  outputDir?: string,
  password?: string,
): Promise<Result> {
  const path = await input(file);
  let ranges = split.ranges?.map((r) => r.trim()).filter(Boolean) ?? [];
  if (split.every !== undefined) {
    if (!Number.isInteger(split.every) || split.every < 1) throw new ToolError('"every" must be a whole number of pages, 1 or more.');
    // A metadata-only pass is the cheapest job that opens the file (with its password) and counts pages.
    const total = (await pdfJob([path], { op: 'clean' }, [password])).pageCount;
    ranges = [];
    for (let start = 1; start <= total; start += split.every) ranges.push(`${start}-${Math.min(start + split.every - 1, total)}`);
  }
  if (!ranges.length) throw new ToolError('Give page ranges such as ["1-3", "4-9"], or "every" to split every N pages.');
  const dir = assertInRoot(outputDir ? resolve(outputDir) : dirname(path));
  const written: string[] = [];
  const notes = new Set<string>();
  for (const [i, range] of ranges.entries()) {
    const result = await pdfJob([path], { op: 'split', pages: range }, [password]);
    pdfNotes(result.warnings).forEach((n) => notes.add(n));
    written.push(await save(target(undefined, join(dir, 'x'), `${stem(path)}-part${i + 1}.pdf`), result.output));
  }
  return { written, summary: `Split into ${written.length} files`, notes: [...notes] };
}

// ---------------------------------------------------------------------------------------------
// Audio (MP3 cut at frame boundaries, M4A and Opus re-packaged, WAV sliced: nothing is re-encoded)
// ---------------------------------------------------------------------------------------------

async function track(file: string): Promise<[string, Track]> {
  const path = await input(file);
  return [path, parseAudio(new Uint8Array(await readFile(path)))];
}

/** Seconds from "1:05.5", "90" or a number. */
function seconds(value: string | number, name: string) {
  const s = typeof value === 'number' ? value : parseTime(value);
  if (!Number.isFinite(s) || s < 0) throw new ToolError(`${name} must be a time like "1:30", "90" or "1:02:03.5".`);
  return s;
}

const audioNote = 'Tags such as title, artist and cover art are not copied to the new file.';

export async function audioInfo(file: string) {
  const [path, t] = await track(file);
  return { file: path, format: t.kind, duration: formatTime(t.duration), seconds: Number(t.duration.toFixed(3)), sampleRate: t.sampleRate, channels: t.channels };
}

export async function trimAudio(file: string, start: string | number, end: string | number | undefined, output?: string): Promise<Result> {
  const [path, t] = await track(file);
  const from = seconds(start, 'start');
  const to = end === undefined || end === '' ? t.duration : Math.min(seconds(end, 'end'), t.duration);
  if (from >= to) throw new ToolError(`The start must be before the end (the track is ${formatTime(t.duration)} long).`);
  const blob = write([{ track: t, frames: framesBetween(t, from, to) }]);
  const written = await save(target(output, path, `${stem(path)}-trimmed.${extension(t)}`), blob);
  return { written: [written], summary: `Kept ${formatTime(from)}–${formatTime(to)}`, notes: [audioNote] };
}

/** Cuts at each time given: two cut points make three parts. */
export async function splitAudio(file: string, at: (string | number)[], outputDir?: string): Promise<Result> {
  const [path, t] = await track(file);
  const cuts = [...new Set(at.map((v) => seconds(v, 'Each cut point')))].filter((s) => s > 0 && s < t.duration).sort((a, b) => a - b);
  if (!cuts.length) throw new ToolError(`Give at least one cut point inside the track (it is ${formatTime(t.duration)} long).`);
  const bounds = [0, ...cuts, t.duration];
  const dir = assertInRoot(outputDir ? resolve(outputDir) : dirname(path));
  const written: string[] = [];
  for (let i = 0; i < bounds.length - 1; i++) {
    const blob = write([{ track: t, frames: framesBetween(t, bounds[i], bounds[i + 1]) }]);
    written.push(await save(target(undefined, join(dir, 'x'), `${stem(path)}-part${i + 1}.${extension(t)}`), blob));
  }
  return { written, summary: `Split into ${written.length} parts`, notes: [audioNote] };
}

export async function mergeAudio(files: string[], output?: string): Promise<Result> {
  if (files.length < 2) throw new ToolError('Give at least two MP3, M4A, OPUS or WAV files to join.');
  const tracks = await Promise.all(files.map(track));
  const blob = write(tracks.map(([, t]) => ({ track: t, frames: t.frames })));
  const [first, t] = tracks[0];
  const total = tracks.reduce((sum, [, x]) => sum + x.duration, 0);
  const written = await save(target(output, first, `${stem(first)}-merged.${extension(t)}`), blob);
  return { written: [written], summary: `${tracks.length} files joined · ${formatTime(total, false)}`, notes: [audioNote] };
}

// ---------------------------------------------------------------------------------------------
// Engines shared with the website: they take a File and return an Output (blob + file name)
// ---------------------------------------------------------------------------------------------

const TYPES: Record<string, string> = {
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  '.pdf': 'application/pdf',
  '.csv': 'text/csv',
  '.json': 'application/json',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
};

// Node's File and the DOM File the engines were written for have the same shape; cast across.
type EngineFile = Parameters<typeof cleanOfficeEngine>[0];
const asFile = async (path: string) =>
  new NodeFile([await readFile(path)], basename(path), { type: TYPES[extname(path).toLowerCase()] ?? '' }) as unknown as EngineFile;

/** Runs a website engine on local files and saves its output next to the first one. */
async function run(files: string[], engine: (files: EngineFile[]) => Promise<Output>, output?: string): Promise<Result> {
  const paths = await Promise.all(files.map(input));
  const result = await engine(await Promise.all(paths.map(asFile)));
  const written = await save(target(output, paths[0], result.name), result.blob);
  return { written: [written], summary: result.summary, notes: (result.notes ?? []).map(ui) };
}
const one = (engine: (file: EngineFile) => Promise<Output>) => (file: string, output?: string) => run([file], ([f]) => engine(f), output);

/** Saves a copy of a .docx, .xlsx or .pptx without author, editor, company, title or thumbnail. */
export const cleanOffice = one(cleanOfficeEngine);
export const extractOfficeImages = one(extractOfficeImagesEngine);
export const wordToMarkdown = one(docxToMarkdown);
export const wordToHtml = one(docxToHtmlFile);
/** One CSV per sheet (a ZIP when there are several). */
export const excelToCsv = one(xlsxToCsv);
export const excelToJson = one(xlsxToJson);
export const csvToExcel = one(csvToXlsx);
export const jsonToExcel = one(jsonToXlsx);
export async function pdfToText(file: string, format: 'txt' | 'md' = 'txt', output?: string) {
  // pdf.js loads its worker from a file next to it, which a bundle doesn't have; hand it the module instead.
  const g = globalThis as { pdfjsWorker?: unknown };
  // @ts-expect-error the worker module ships without types
  g.pdfjsWorker ??= await import('pdfjs-dist/legacy/build/pdf.worker.mjs');
  return run([file], ([f]) => pdfToTextEngine(f, { format }), output);
}

export function addPageNumbers(file: string, options: { position?: NumberPosition; start?: number; style?: 'number' | 'page-of' }, output?: string) {
  return run([file], ([f]) => addPageNumbersEngine(f, options), output);
}

export function watermarkPdf(file: string, text: string, opacity?: number, output?: string) {
  // The website draws other scripts with the browser's fonts; Node has no canvas for that.
  if (winAnsiSafe(text) !== text) throw new ToolError('Here the watermark can only use Latin letters, digits and punctuation. For Hindi, Chinese, emoji and other scripts use https://fizzdoc.com/watermark-pdf/');
  return run([file], ([f]) => watermarkPdfEngine(f, { text, opacity }), output);
}

/** One page per image, in the order given; JPG and PNG are embedded as they are. */
export async function imagesToPdf(files: string[], output?: string) {
  if (!files.length) throw new ToolError('Give at least one JPG or PNG image.');
  if (files.some((f) => !/\.(jpe?g|png)$/i.test(f))) throw new ToolError('images_to_pdf works with JPG and PNG here. For WebP, HEIC and other formats use https://fizzdoc.com/jpg-to-pdf/');
  return run(files, imagesToPdfEngine, output);
}

/** Removes camera, date, GPS and editing data from a JPEG without re-encoding it; the rotation is kept. */
export async function removeImageMetadata(file: string, output?: string): Promise<Result> {
  const path = await input(file);
  if (!/\.jpe?g$/i.test(path)) throw new ToolError('remove_image_metadata works with JPG photos here (lossless). For PNG, WebP and HEIC use https://fizzdoc.com/exif-viewer-remover/');
  const raw = new Uint8Array(await readFile(path));
  if (raw[0] !== 0xff || raw[1] !== 0xd8) throw new ToolError('This is not a JPEG file.');
  let clean: Uint8Array;
  try {
    clean = stripJpegMetadata(raw);
  } catch {
    throw new ToolError('This JPEG is damaged or cut short, so its metadata could not be removed safely. Nothing was written.');
  }
  const written = await save(target(output, path, `${stem(path)}-clean.jpg`), clean);
  return { written: [written], summary: 'Metadata removed', notes: [] };
}

/** A QR code as an SVG file (sharp at any size, prints well). Defaults to qr-code.svg in the working directory. */
export async function makeQrCode(text: string, output?: string): Promise<Result> {
  if (!text.trim()) throw new ToolError('Give the text or link to put in the QR code.');
  if (new TextEncoder().encode(text).length > 2000) throw new ToolError('That is too much text for a QR code that phones can scan; keep it under about 2,000 bytes.');
  const code = qrSvg(text, DEFAULT_STYLE);
  // The engine's SVG has only a viewBox; give it a print-friendly size (16 px per square).
  const sized = code.svg.replace('<svg ', `<svg width="${code.width * 16}" height="${code.height * 16}" `);
  const written = await save(target(output, join(process.cwd(), 'x'), 'qr-code.svg'), new TextEncoder().encode(sized));
  return { written: [written], summary: 'QR code saved as SVG', notes: [] };
}

// ---------------------------------------------------------------------------------------------
// Images and compression (WebAssembly image codecs, see images.ts)
// ---------------------------------------------------------------------------------------------

const kb = (n: number) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / (1024 * 1024)).toFixed(1)} MB`);

/** Compresses, resizes or converts a JPG, PNG or WebP image, optionally to fit under a size in KB. */
export async function convertImage(file: string, options: Partial<ConvertOptions> = {}, output?: string): Promise<Result> {
  const o: ConvertOptions = { format: 'original', quality: 0.8, keepAspect: true, ...Object.fromEntries(Object.entries(options).filter(([, v]) => v !== undefined)) };
  if ([o.width, o.height].some((n) => n !== undefined && !(n >= 1 && n <= 16384))) throw new LocalError('BAD_SIZE');
  if (o.scale !== undefined && !(o.scale >= 1 && o.scale <= 1000)) throw new LocalError('BAD_SCALE');
  if (o.targetKb !== undefined && !(o.targetKb >= 5)) throw new LocalError('BAD_TARGET');
  if (!['jpeg', 'png', 'webp', 'original'].includes(o.format)) throw new ToolError('format must be jpg, png or webp.');
  if (!(o.quality >= 0.1 && o.quality <= 1)) throw new ToolError('quality must be between 0.1 and 1.');
  const path = await input(file);
  const before = new Uint8Array(await readFile(path));
  if (!sniff(before)) throw new ToolError('convert_image works with JPG, PNG and WebP here. For HEIC, GIF, BMP and other formats use https://fizzdoc.com/convert-image/');
  const out = await convertImageEngine(before, o);
  const ext = { jpeg: 'jpg', png: 'png', webp: 'webp' }[out.format];
  const name = `${stem(path)}-${o.targetKb ? `${o.targetKb}kb` : `${out.width}x${out.height}`}.${ext}`;
  const written = await save(target(output, path, name), out.data);
  const change = out.data.length < before.length ? ` · ${Math.round((1 - out.data.length / before.length) * 100)}% smaller` : out.data === before ? ' · Already optimized' : '';
  const notes = out.data !== before && hasMetadata(before) ? ['Camera data (EXIF, GPS) is not carried over.'] : [];
  return { written: [written], summary: `${out.width} × ${out.height} ${out.format.toUpperCase()} · ${kb(out.data.length)}${change}`, notes };
}

/** Recompresses the pictures inside a PDF; text, links and fonts are kept. */
export function compressPdf(file: string, level: PdfLevel = 'medium', output?: string) {
  if (!(level in PDF_LEVELS)) throw new ToolError('level must be low, medium, high or extreme.');
  return run([file], ([f]) => compressPdfEngine(f, { level }, nodeCodec), output);
}

/** Recompresses the JPEG pictures inside a .docx, .xlsx or .pptx. */
export function compressOffice(file: string, level: 'light' | 'strong' = 'light', output?: string) {
  if (level !== 'light' && level !== 'strong') throw new ToolError('level must be light or strong.');
  return run([file], ([f]) => compressOfficeEngine(f, { level }, nodeCodec), output);
}
