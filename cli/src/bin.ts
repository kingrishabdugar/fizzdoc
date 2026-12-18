// Entry for the single-file programs (bun build --compile): embed the wasm files, then run the CLI.
import wasm from '@neslinesli93/qpdf-wasm/dist/qpdf.wasm' with { type: 'file' };
import jpegDecode from '@jsquash/jpeg/codec/dec/mozjpeg_dec.wasm' with { type: 'file' };
import jpegEncode from '@jsquash/jpeg/codec/enc/mozjpeg_enc.wasm' with { type: 'file' };
// @ts-ignore wasm-bindgen's .d.ts describes the module's exports, not bun's file import
import png from '@jsquash/png/codec/pkg/squoosh_png_bg.wasm' with { type: 'file' };
import webpDecode from '@jsquash/webp/codec/dec/webp_dec.wasm' with { type: 'file' };
import webpEncode from '@jsquash/webp/codec/enc/webp_enc.wasm' with { type: 'file' };
// @ts-ignore same as above
import resize from '@jsquash/resize/lib/resize/pkg/squoosh_resize_bg.wasm' with { type: 'file' };

// bun: each value is the embedded file's path; keys are the package paths mcp/src/images.ts resolves.
Object.assign(globalThis, {
  FIZZDOC_QPDF_WASM: wasm,
  FIZZDOC_WASM: {
    '@jsquash/jpeg/codec/dec/mozjpeg_dec.wasm': jpegDecode,
    '@jsquash/jpeg/codec/enc/mozjpeg_enc.wasm': jpegEncode,
    '@jsquash/png/codec/pkg/squoosh_png_bg.wasm': png,
    '@jsquash/webp/codec/dec/webp_dec.wasm': webpDecode,
    '@jsquash/webp/codec/enc/webp_enc.wasm': webpEncode,
    '@jsquash/resize/lib/resize/pkg/squoosh_resize_bg.wasm': resize,
  },
});
// The Vite build, not the source: the engines use Vite-only imports (?url) that bun can't read.
// @ts-ignore built by vite first
await import('../dist/cli.js');
