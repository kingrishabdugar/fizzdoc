// Models kept on this device: downloaded once from our own origin, then read from the browser's Cache Storage.
export const SPEECH_CACHE = 'fizzdoc-speech-1';

export class NoSpace extends Error {}
export const outOfSpace = (error: unknown) => error instanceof NoSpace || (error as Error)?.name === 'QuotaExceededError';

/** Downloads the files that aren't on this device yet, three at a time, keeping each as it lands, so a dropped connection picks up where it stopped. */
export async function store(cache: Cache, files: [url: string, bytes: number][], onProgress: (loaded: number, total: number) => void) {
  const missing: string[] = [];
  const total = files.reduce((sum, [, size]) => sum + size, 0);
  let loaded = total;
  for (const [url, size] of files)
    if (!(await cache.match(url))) {
      missing.push(url);
      loaded -= size;
    }
  if (!missing.length) return;
  const { quota = Infinity, usage = 0 } = (await navigator.storage?.estimate?.()) ?? {};
  if (quota - usage < total - loaded) throw new NoSpace();
  const report = () => onProgress(Math.min(loaded, total), total);
  report();
  const next = async () => {
    for (let url; (url = missing.shift()); ) {
      for (let attempt = 0; ; attempt++) {
        let got = 0;
        try {
          const response = await fetch(url);
          if (!response.ok || !response.body) throw new Error(`${url}: ${response.status}`);
          const chunks: Uint8Array[] = [];
          const reader = response.body.getReader();
          for (let read = await reader.read(); !read.done; read = await reader.read()) {
            chunks.push(read.value);
            got += read.value.length;
            loaded += read.value.length;
            report();
          }
          await cache.put(url, new Response(new Blob(chunks as BlobPart[])));
          break;
        } catch (error) {
          loaded -= got;
          if (attempt === 2) throw error;
          await new Promise((resolve) => setTimeout(resolve, 1000 * 3 ** attempt));
        }
      }
    }
  };
  await Promise.all([next(), next(), next()]);
}

/** Stored pieces, in order, as one file. */
export const joined = async (cache: Cache, urls: string[]) => new Blob(await Promise.all(urls.map(async (url) => (await cache.match(url))!.blob())));
