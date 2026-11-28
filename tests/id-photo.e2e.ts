import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';

const photo = fileURLToPath(new URL('./fixtures/big-photo.jpg', import.meta.url));

/** Width, height and the JFIF density (dots per inch) of a JPEG. */
function jpegInfo(bytes: Buffer) {
  let w = 0;
  let h = 0;
  for (let i = 2; i < bytes.length - 9; ) {
    const marker = bytes[i + 1];
    if (marker >= 0xc0 && marker <= 0xc2) {
      h = bytes.readUInt16BE(i + 5);
      w = bytes.readUInt16BE(i + 7);
      break;
    }
    i += 2 + bytes.readUInt16BE(i + 2);
  }
  return { w, h, dpi: bytes[13] === 1 ? bytes.readUInt16BE(14) : 0 };
}

test('makes a 35 × 45 mm passport photo under 50 KB and a 4 × 6 in print sheet, at 300 DPI', async ({ page }) => {
  const outside: string[] = [];
  page.on('request', (r) => !/^(http:\/\/localhost[:/]|blob:|data:)/.test(r.url()) && outside.push(r.url()));
  await page.goto('/passport-photo-maker/');
  await page.locator('#file-input').setInputFiles(photo);
  await page.getByRole('button', { name: 'Under 50 KB' }).click();
  await page.locator('#viewer canvas').focus();
  await page.keyboard.press('ArrowUp');

  await page.locator('#run').click();
  let [download] = await Promise.all([page.waitForEvent('download'), page.locator('#download').click()]);
  let bytes = readFileSync((await download.path())!);
  expect(jpegInfo(bytes)).toEqual({ w: 413, h: 531, dpi: 300 });
  expect(bytes.length).toBeLessThanOrEqual(50 * 1024);

  await page.getByRole('button', { name: '4 × 6 in sheet' }).click();
  await expect(page.locator('#viewer')).toContainText('8 copies on a 4 × 6 in sheet');
  await page.locator('#run').click();
  [download] = await Promise.all([page.waitForEvent('download'), page.locator('#download').click()]);
  bytes = readFileSync((await download.path())!);
  expect(jpegInfo(bytes)).toEqual({ w: 1800, h: 1200, dpi: 300 });
  expect(outside).toEqual([]);
});
