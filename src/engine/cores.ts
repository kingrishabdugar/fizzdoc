/**
 * Threads for the ONNX runtime. More than one needs shared memory, which browsers only give to a page
 * sent with both cross-origin headers (public/_headers). Safari keeps one: untested there, and
 * iPhones close pages that use too much memory.
 */
export function cores(isolated: boolean, userAgent: string, available = 2): number {
  if (!isolated || !/Chrome|Firefox/.test(userAgent)) return 1;
  return Math.min(4, Math.max(1, available - 1));
}

/** The speech engine's steps wait for their slowest thread, and phones mix two or so fast cores with many slow ones. */
export const speechThreads = () => (/Android/.test(navigator.userAgent) ? Math.min(2, threads()) : threads());

export const threads = () => cores(self.crossOriginIsolated, navigator.userAgent, navigator.hardwareConcurrency);

/** Browsers refuse to start a thread from a copy of the loader saved before the headers were sent, so it has a new address. */
export const loader = (url: string) => ({ mjs: `${url}?v=2` });

/** WebGPU when the device has a usable GPU; the CPU otherwise. */
export async function hasGpu() {
  try {
    const gpu = (navigator as Navigator & { gpu?: { requestAdapter(): Promise<unknown> } }).gpu;
    return !!(gpu && (await gpu.requestAdapter()));
  } catch {
    return false;
  }
}
