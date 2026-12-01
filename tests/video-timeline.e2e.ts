import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';

const at = (name: string) => fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url));

/** Saves the result and measures its sound (RMS) between two times, in the page. */
async function loudness(page: Page, ranges: [number, number][]) {
  await page.locator('#run').click();
  const [download] = await Promise.all([page.waitForEvent('download', { timeout: 60_000 }), page.locator('#download').click()]);
  const base64 = readFileSync((await download.path())!).toString('base64');
  return page.evaluate(
    async ([base64, ranges]) => {
      const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
      // Linux builds of Chromium can't decode AAC; then there is nothing to measure.
      const audio = await new AudioContext().decodeAudioData(bytes.buffer).catch(() => null);
      if (!audio) return null;
      const data = audio.getChannelData(0);
      return ranges.map(([from, to]) => {
        const part = data.subarray(Math.round(from * audio.sampleRate), Math.round(to * audio.sampleRate));
        return Math.sqrt(part.reduce((sum, v) => sum + v * v, 0) / part.length);
      });
    },
    [base64, ranges] as const,
  );
}

test('adds a caption and fades the sound in', async ({ page }) => {
  const outside: string[] = [];
  page.on('request', (r) => !/^(http:\/\/localhost[:/]|blob:|data:)/.test(r.url()) && outside.push(r.url()));
  await page.goto('/add-text-to-video/');
  await page.locator('#file-input').setInputFiles(at('clip.webm'));
  await page.getByLabel('Text 1').fill('Hello from Fizzdoc');
  await page.getByLabel('Fade in (seconds)').fill('2');
  const measured = await loudness(page, [[0, 0.3], [2.2, 2.9]]);
  test.skip(!measured, 'This browser cannot decode AAC sound');
  const [start, later] = measured!;
  expect(start).toBeLessThan(later / 3);
  expect(outside).toEqual([]);
});

test('puts music under a video with its own volume', async ({ page }) => {
  await page.goto('/add-music-to-video/');
  await page.locator('#file-input').setInputFiles(at('clip-silent.webm'));
  await page.getByLabel('Background music (optional)').setInputFiles(at('tone.mp3'));
  const measured = await loudness(page, [[0.5, 1.5]]);
  test.skip(!measured, 'This browser cannot decode AAC sound');
  const [music] = measured!;
  expect(music).toBeGreaterThan(0.02);
});
