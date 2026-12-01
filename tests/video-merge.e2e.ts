import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';

const at = (name: string) => fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url));

test('joins a silent clip and a clip with sound, keeping the sound where it belongs', async ({ page }) => {
  const outside: string[] = [];
  page.on('request', (r) => !/^(http:\/\/localhost[:/]|blob:|data:)/.test(r.url()) && outside.push(r.url()));
  await page.goto('/merge-videos/');
  // 2 s without sound, then 3 s with a tone.
  await page.locator('#file-input').setInputFiles([at('clip-silent.webm'), at('clip.webm')]);
  await expect(page.locator('#viewer')).toContainText('Clips: 2 · 5.0 s');
  await page.locator('#run').click();
  await expect(page.locator('#status')).toContainText('5.0s', { timeout: 60_000 });

  // Decode the result's sound: quiet for the first clip, the tone during the second.
  const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#download').click()]);
  const base64 = readFileSync((await download.path())!).toString('base64');
  const loudness = await page.evaluate(async (base64) => {
    const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
    // Linux builds of Chromium can't decode AAC; then there is nothing to measure.
    const audio = await new AudioContext().decodeAudioData(bytes.buffer).catch(() => null);
    if (!audio) return null;
    const data = audio.getChannelData(0);
    const rms = (from: number, to: number) => {
      const part = data.subarray(Math.round(from * audio.sampleRate), Math.round(to * audio.sampleRate));
      return Math.sqrt(part.reduce((sum, v) => sum + v * v, 0) / part.length);
    };
    return { duration: audio.duration, first: rms(0.2, 1.8), second: rms(2.5, 4.5) };
  }, base64);
  test.skip(!loudness, 'This browser cannot decode AAC sound');
  if (!loudness) return;
  expect(loudness.duration).toBeCloseTo(5, 0);
  expect(loudness.first).toBeLessThan(0.01);
  expect(loudness.second).toBeGreaterThan(0.05);
  expect(outside).toEqual([]);
});

test('turns a landscape clip into a 9:16 video for Reels', async ({ page }) => {
  await page.goto('/video-for-reels/');
  await page.locator('#file-input').setInputFiles(at('clip.webm'));
  await page.getByLabel('Resolution').selectOption('480');
  await page.locator('#run').click();
  await expect(page.locator('#status')).toContainText('270×480', { timeout: 60_000 });
});
