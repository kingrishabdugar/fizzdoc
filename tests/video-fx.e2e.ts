import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';

const at = (name: string) => fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url));

async function result(page: Page) {
  await page.locator('#run').click();
  const [download] = await Promise.all([page.waitForEvent('download', { timeout: 60_000 }), page.locator('#download').click()]);
  return readFileSync((await download.path())!).toString('base64');
}

test('turns a colour video black and white', async ({ page }) => {
  const outside: string[] = [];
  page.on('request', (r) => !/^(http:\/\/localhost[:/]|blob:|data:)/.test(r.url()) && outside.push(r.url()));
  await page.goto('/video-filters-effects/');
  await page.locator('#file-input').setInputFiles(at('clip.webm'));
  await page.getByLabel('Colour filter').selectOption('bw');
  const base64 = await result(page);
  // Largest colour difference between channels in a frame at 1 s: near zero for black and white.
  const spread = await page.evaluate(async (base64) => {
    const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
    const video = Object.assign(document.createElement('video'), { muted: true, src: URL.createObjectURL(new Blob([bytes])) });
    await new Promise((resolve) => (video.onloadeddata = resolve));
    video.currentTime = 1;
    await new Promise((resolve) => (video.onseeked = resolve));
    const canvas = Object.assign(document.createElement('canvas'), { width: video.videoWidth, height: video.videoHeight });
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(video, 0, 0);
    const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
    let max = 0;
    for (let i = 0; i < data.length; i += 4) max = Math.max(max, Math.abs(data[i] - data[i + 1]), Math.abs(data[i + 1] - data[i + 2]));
    return max;
  }, base64);
  expect(spread).toBeLessThan(40);
  expect(outside).toEqual([]);
});

test('adds a voice-over with a voice changer', async ({ page }) => {
  await page.goto('/video-voiceover/');
  await page.locator('#file-input').setInputFiles(at('clip-silent.webm'));
  await page.getByLabel('Or choose a voice-over file').setInputFiles(at('tone.mp3'));
  await page.getByLabel('Voice changer').selectOption('robot');
  const base64 = await result(page);
  const sound = await page.evaluate(async (base64) => {
    const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
    // Linux builds of Chromium can't decode AAC; then there is nothing to measure.
    const audio = await new AudioContext().decodeAudioData(bytes.buffer).catch(() => null);
    if (!audio) return null;
    const data = audio.getChannelData(0);
    return { rms: Math.sqrt(data.reduce((sum, v) => sum + v * v, 0) / data.length), seconds: audio.duration };
  }, base64);
  test.skip(sound === null, 'This browser cannot decode AAC sound');
  expect(sound!.rms).toBeGreaterThan(0.01);
  // The 6-second recording stops with the 2-second video.
  expect(sound!.seconds).toBeLessThan(2.5);
});
