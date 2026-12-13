// Entry for the single-file programs (bun build --compile): embed qpdf's wasm, then run the CLI.
import wasm from '@neslinesli93/qpdf-wasm/dist/qpdf.wasm' with { type: 'file' };

(globalThis as { FIZZDOC_QPDF_WASM?: unknown }).FIZZDOC_QPDF_WASM = wasm; // bun: the embedded file's path
// The Vite build, not the source: the engines use Vite-only imports (?url) that bun can't read.
// @ts-ignore built by vite first
await import('../dist/cli.js');
