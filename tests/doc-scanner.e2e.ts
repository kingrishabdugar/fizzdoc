import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import { PDFDocument } from 'pdf-lib';

// A tilted white page with lines of "text" on a dark desk, 800 x 600.
const photo = fileURLToPath(new URL('./fixtures/doc-photo.jpg', import.meta.url));

test('finds the page in a photo, straightens it and saves a PDF, all on the device', async ({ page }) => {
  const outside: string[] = [];
  page.on('request', (r) => !/^(http:\/\/localhost[:/]|blob:|data:)/.test(r.url()) && outside.push(r.url()));
  await page.goto('/document-scanner/');
  await page.locator('#doc-scanner input[type=file]').setInputFiles([photo, photo]);
  await expect(page.locator('#doc-scanner [role=status]')).toContainText('Photos waiting: 1');

  // The corners can be moved with the keyboard alone.
  await page.getByRole('img', { name: /Page corners/ }).focus();
  await page.keyboard.press('1');
  await page.keyboard.press('ArrowLeft');

  await page.getByRole('button', { name: 'Add page' }).click();
  await page.getByRole('button', { name: 'Add page' }).click();
  await expect(page.locator('#doc-scanner')).toContainText('Scanned pages: 2');
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download PDF' }).click()]);
  const pdf = await PDFDocument.load(readFileSync((await download.path())!));
  expect(pdf.getPageCount()).toBe(2);
  // The page in the photo is about 470 x 420: found and straightened, not the whole 800 x 600 photo.
  const { width, height } = pdf.getPage(0).getSize();
  expect(height / width).toBeGreaterThan(0.82);
  expect(height / width).toBeLessThan(0.97);
  expect(outside).toEqual([]);
});
