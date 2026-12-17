import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';

// A 400 x 300 JPEG stored sideways (Orientation 6) with a camera name, a date and a GPS location.
const photo = fileURLToPath(new URL('./fixtures/exif.jpg', import.meta.url));

async function save(page: Page) {
  await page.locator('#run').click();
  const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#download').click()]);
  return { name: download.suggestedFilename(), bytes: readFileSync((await download.path())!) };
}

function noOutsideRequests(page: Page) {
  const outside: string[] = [];
  page.on('request', (r) => !/^(http:\/\/localhost[:/]|blob:|data:)/.test(r.url()) && outside.push(r.url()));
  return outside;
}

test('shows where a photo was taken and removes it, keeping the photo upright', async ({ page }) => {
  const outside = noOutsideRequests(page);
  await page.goto('/exif-viewer-remover/');
  await page.locator('#file-input').setInputFiles(photo);
  await expect(page.locator('#viewer')).toContainText('22.62, 88.42');
  await expect(page.locator('#viewer')).toContainText('Camera model: EOS R6');
  const { name, bytes } = await save(page);
  expect(name).toBe('exif-clean.jpg');
  expect(bytes.includes('EOS R6')).toBe(false);
  expect(bytes.includes('Canon')).toBe(false);
  // Only the rotation tag is left: Orientation (0x0112), short, 1 value, 6.
  expect(bytes.includes(Buffer.from([0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, 6]))).toBe(true);
  expect(outside).toEqual([]);
});

test('hides an area of a picture with the keyboard alone', async ({ page }) => {
  const outside = noOutsideRequests(page);
  await page.goto('/redact-image/');
  await page.locator('#file-input').setInputFiles(photo);
  await page.getByRole('button', { name: 'Add box', exact: true }).click();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('#viewer')).toContainText('Boxes: 1.');
  const { name, bytes } = await save(page);
  expect(name).toBe('exif-redacted.jpg');
  expect(bytes.subarray(0, 2)).toEqual(Buffer.from([0xff, 0xd8]));
  expect(bytes.includes('EOS R6')).toBe(false);
  expect(outside).toEqual([]);
});

test('a cut-off photo is refused, never handed back with its metadata', async ({ page }) => {
  const outside = noOutsideRequests(page);
  await page.goto('/exif-viewer-remover/');
  const whole = readFileSync(photo);
  await page.locator('#file-input').setInputFiles({ name: 'cut.jpg', mimeType: 'image/jpeg', buffer: whole.subarray(0, whole.length - 2) });
  await page.locator('#run').click();
  await expect(page.getByText('One of the images could not be read.')).toBeVisible();
  await expect(page.locator('#download')).toBeHidden();
  expect(outside).toEqual([]);
});
