// Fits the model's low-resolution mask to the full-size photo. The maths is in matte.rs, compiled to
// matte.wasm (`npm run build:matte`): several times faster than the same code in JavaScript.

interface Exports {
  memory: WebAssembly.Memory;
  create(w: number, h: number, strip: number): number;
  small(matte: number): number;
  mask(matte: number): number;
  strip(matte: number): number;
  prepare(matte: number, scale: number): void;
  apply(matte: number, W: number, H: number, top: number, rows: number): void;
}

/** Rows handed over at a time, so a big photo is never held in memory twice. */
const ROWS = 64;

/**
 * `rgba` is the full-size photo (changed in place into the cut-out), `small` a reduced copy of it,
 * w×h RGBA, and `mask` the model's 0–1 mask already resized to the small copy's size.
 */
export function refine(module: WebAssembly.Module, rgba: Uint8ClampedArray, W: number, H: number, small: Uint8ClampedArray, w: number, h: number, mask: Float32Array, modelSize: number) {
  // A fresh instance for each photo: WebAssembly memory only ever grows, so this is what frees it.
  const wasm = new WebAssembly.Instance(module).exports as unknown as Exports;
  const matte = wasm.create(w, h, W * ROWS * 4);
  new Uint8ClampedArray(wasm.memory.buffer).set(small, wasm.small(matte));
  new Float32Array(wasm.memory.buffer, wasm.mask(matte), w * h).set(mask);
  wasm.prepare(matte, Math.max(w, h) / modelSize);
  for (let top = 0; top < H; top += ROWS) {
    const rows = Math.min(ROWS, H - top);
    const part = rgba.subarray(top * W * 4, (top + rows) * W * 4);
    // A new view each time: the memory may have grown, which detaches old ones.
    new Uint8ClampedArray(wasm.memory.buffer).set(part, wasm.strip(matte));
    wasm.apply(matte, W, H, top, rows);
    part.set(new Uint8ClampedArray(wasm.memory.buffer, wasm.strip(matte), part.length));
  }
}
