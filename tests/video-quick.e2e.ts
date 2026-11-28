import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';

// A 3 s, 320 x 240 test pattern with a 440 Hz tone (VP9 + Opus).
const clip = fileURLToPath(new URL('./fixtures/clip.webm', import.meta.url));

async function save(page: Page) {
  await page.locator('#run').click();
  const [download] = await Promise.all([page.waitForEvent('download', { timeout: 60_000 }), page.locator('#download').click()]);
  return { name: download.suggestedFilename(), bytes: readFileSync((await download.path())!) };
}

const isVideo = (bytes: Buffer) => bytes.subarray(4, 8).toString() === 'ftyp' || bytes.readUInt32BE(0) === 0x1a45dfa3;

test('cuts a video and removes its sound, on the device', async ({ page }) => {
  const outside: string[] = [];
  page.on('request', (r) => !/^(http:\/\/localhost[:/]|blob:|data:)/.test(r.url()) && outside.push(r.url()));
  await page.goto('/video-editor/');
  await page.locator('#file-input').setInputFiles(clip);
  await expect(page.locator('#viewer')).toContainText('320 × 240 · 3.0 s');
  await page.getByLabel('Start (seconds)').fill('0.5');
  await page.getByLabel('End (seconds)').fill('2.5');
  await page.getByLabel('Remove the sound').check();
  const { name, bytes } = await save(page);
  expect(name).toMatch(/^clip-edited\.(mp4|webm)$/);
  expect(isVideo(bytes)).toBe(true);
  await expect(page.locator('#status')).toContainText('2.0s');
  await expect(page.locator('#status')).toContainText('muted');
  expect(outside).toEqual([]);
});

test('saves the sound of a video as WAV', async ({ page }) => {
  await page.goto('/extract-audio-from-video/');
  await page.locator('#file-input').setInputFiles(clip);
  await page.getByLabel('Audio format').selectOption('wav');
  const { name, bytes } = await save(page);
  expect(name).toBe('clip-audio.wav');
  expect(bytes.subarray(0, 4).toString()).toBe('RIFF');
  const byteRate = bytes.readUInt32LE(28);
  expect((bytes.length - 44) / byteRate).toBeCloseTo(3, 0);
});

test('makes a video fit a size limit', async ({ page }) => {
  await page.goto('/compress-video/');
  await page.locator('#file-input').setInputFiles(clip);
  await page.getByLabel('Size limit (MB)').fill('1');
  const { bytes } = await save(page);
  expect(isVideo(bytes)).toBe(true);
  expect(bytes.length).toBeLessThan(1024 * 1024);
});
