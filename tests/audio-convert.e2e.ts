import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { ALL_FORMATS, BufferSource, Input } from 'mediabunny';

const file = (name: string) => fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url));

/** Opens a downloaded file and reports its audio codec and duration. */
async function inspect(bytes: Buffer) {
  const input = new Input({ source: new BufferSource(new Uint8Array(bytes)), formats: ALL_FORMATS });
  try {
    const track = await input.getPrimaryAudioTrack();
    return { codec: await track?.getCodec(), duration: (await track?.computeDuration()) ?? 0 };
  } finally {
    input.dispose();
  }
}

async function downloadBytes(page: Page) {
  const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#download').click()]);
  return { name: download.suggestedFilename(), bytes: readFileSync((await download.path())!) };
}

test('converts a WAV recording to M4A with the same duration', async ({ page }) => {
  const outside: string[] = [];
  page.on('request', (r) => !/^(http:\/\/localhost[:/]|blob:|data:)/.test(r.url()) && outside.push(r.url()));
  await page.goto('/convert-audio/');
  const canEncodeAac = await page.evaluate(async () => {
    if (typeof AudioEncoder === 'undefined') return false;
    // Same order as the tool: the file's own 16 kHz first, then 44.1 kHz (Chrome on Windows needs the second).
    for (const [sampleRate, bitrate] of [[16000, 96_000], [44100, 192_000]]) {
      const support = await AudioEncoder.isConfigSupported({ codec: 'mp4a.40.2', sampleRate, numberOfChannels: 1, bitrate }).catch(() => null);
      if (support?.supported) return true;
    }
    return false;
  });
  await page.locator('#file-input').setInputFiles(file('speech.wav'));
  await expect(page.locator('#file-list')).toContainText('0:11');
  await page.getByRole('button', { name: 'Convert audio' }).click();
  if (!canEncodeAac) {
    // No AAC encoder in this browser: the tool must say so plainly, not fail silently.
    await expect(page.locator('#status')).toContainText('cannot make M4A (AAC)');
    expect(outside).toEqual([]);
    return;
  }
  await expect(page.locator('#result audio')).toBeVisible();
  const out = await downloadBytes(page);
  expect(out.name).toBe('speech.m4a');
  const opened = await inspect(out.bytes);
  expect(opened.codec).toBe('aac');
  expect(opened.duration).toBeCloseTo(11, 0);
  expect(outside).toEqual([]);
});

test('says plainly when the file is not audio', async ({ page }) => {
  await page.goto('/convert-audio/');
  await page.locator('#file-input').setInputFiles({
    name: 'notes.wav',
    mimeType: 'audio/wav',
    buffer: Buffer.from('not really audio'),
  });
  await expect(page.locator('#status')).toContainText('could not be read as audio');
});

test('converts a WAV recording to MP3, loading the encoder only when picked', async ({ page }) => {
  const vendor: string[] = [];
  const outside: string[] = [];
  page.on('request', (r) => {
    if (r.url().includes('/vendor/')) vendor.push(r.url());
    if (!/^(http:\/\/localhost[:/]|blob:|data:)/.test(r.url())) outside.push(r.url());
  });
  await page.goto('/convert-audio/');
  await page.locator('#file-input').setInputFiles(file('speech.wav'));
  await expect(page.locator('#file-list')).toContainText('0:11');
  expect(vendor).toEqual([]);
  await page.getByLabel('Save as').selectOption('mp3');
  await page.getByRole('button', { name: 'Convert audio' }).click();
  await expect(page.locator('#result audio')).toBeVisible();
  const out = await downloadBytes(page);
  expect(out.name).toBe('speech.mp3');
  const opened = await inspect(out.bytes);
  expect(opened.codec).toBe('mp3');
  expect(opened.duration).toBeCloseTo(11, 0);
  expect(vendor.some((url) => url.endsWith('/mp3.wasm'))).toBe(true);
  expect(outside).toEqual([]);
});
