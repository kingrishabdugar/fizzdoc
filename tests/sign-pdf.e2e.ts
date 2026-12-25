import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { PDFDocument, PDFName } from 'pdf-lib';

const file = (name: string) => fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url));
const fixture = (name: string) => file(`${name}.pdf`);

/** Records every request and console CSP violation, so tests can prove nothing leaves the page. */
function watch(page: Page) {
  const requests: { url: string; method: string; body: string | null }[] = [];
  const violations: string[] = [];
  page.on('request', (r) => requests.push({ url: r.url(), method: r.method(), body: r.postData() }));
  page.on('console', (m) => m.text().includes('Content Security Policy') && violations.push(m.text()));
  return { requests, violations };
}

async function downloadBytes(page: Page) {
  const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#download').click()]);
  return { name: download.suggestedFilename(), bytes: readFileSync((await download.path())!) };
}

const noExternalTraffic = (seen: ReturnType<typeof watch>, baseURL: string | undefined) => {
  const origin = new URL(baseURL!).origin;
  for (const request of seen.requests) {
    if (request.url.startsWith('blob:')) continue;
    expect(new URL(request.url).origin, request.url).toBe(origin);
    expect(request.method, request.url).toBe('GET');
    expect(request.body, request.url).toBeNull();
  }
  expect(seen.violations).toEqual([]);
};

test('draws, places and signs a PDF without uploading it', async ({ page, baseURL }) => {
  const seen = watch(page);
  await page.goto('/sign-pdf/');
  await page.locator('#file-input').setInputFiles(fixture('mixed'));
  const canvas = page.locator('.sign-canvas');
  await expect(canvas).toBeVisible();
  expect(await canvas.evaluate((el) => getComputedStyle(el).touchAction)).toBe('none');

  // Saving before drawing anything gives a clear error instead of a blank PDF.
  await page.getByRole('button', { name: 'Sign PDF' }).click();
  await expect(page.locator('#status')).toContainText('Draw or type a signature, then click a page to place it.');

  await canvas.scrollIntoViewIfNeeded();
  const box = (await canvas.boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.2, box.y + box.height * 0.55);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.35, box.y + box.height * 0.3, { steps: 6 });
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.65, { steps: 6 });
  await page.mouse.move(box.x + box.width * 0.75, box.y + box.height * 0.4, { steps: 6 });
  await page.mouse.up();
  await expect(page.locator('.sign-preview')).toBeVisible();

  await page.locator('.stamp-overlay').first().click({ position: { x: 120, y: 160 } });
  const stamp = page.locator('.stamp-box').first();
  await expect(stamp).toBeVisible();
  await stamp.focus();
  const left = () => stamp.evaluate((el) => (el as HTMLElement).style.left);
  const before = await left();
  await page.keyboard.press('ArrowRight');
  await expect.poll(left).not.toBe(before);
  const nudged = await left();
  await page.keyboard.press('Shift+ArrowRight');
  await expect.poll(left).not.toBe(nudged);

  await page.getByRole('button', { name: 'Sign PDF' }).click();
  await expect(page.locator('#status')).toContainText('Signed 1 page');
  const { name, bytes } = await downloadBytes(page);
  expect(name).toBe('mixed-signed.pdf');
  expect(bytes.subarray(0, 5).toString()).toBe('%PDF-');
  const signed = await PDFDocument.load(bytes);
  expect(signed.getPages().length).toBe(3);
  expect(signed.getPages()[0].node.Resources()!.lookup(PDFName.of('XObject'))).toBeTruthy();
  noExternalTraffic(seen, baseURL);
});

test('types a signature and embeds it in the PDF', async ({ page, baseURL }) => {
  const seen = watch(page);
  await page.goto('/sign-pdf/');
  await page.locator('#file-input').setInputFiles(fixture('mixed'));
  await page.getByRole('button', { name: 'Type' }).click();
  const input = page.getByLabel('Type your name');
  await input.fill('Asha Verma');
  await expect(page.locator('.sign-preview')).toBeVisible();
  const preview = page.locator('.sign-preview img');
  await expect.poll(() => preview.evaluate((el) => (el as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);

  await page.locator('.stamp-overlay').nth(1).click({ position: { x: 180, y: 140 } });
  await expect(page.locator('.stamp-box')).toBeVisible();
  await page.getByRole('button', { name: 'Sign PDF' }).click();
  await expect(page.locator('#status')).toContainText('Signed 1 page');
  const { name, bytes } = await downloadBytes(page);
  expect(name).toBe('mixed-signed.pdf');
  expect(bytes.subarray(0, 5).toString()).toBe('%PDF-');
  const signed = await PDFDocument.load(bytes);
  expect(signed.getPages()[1].node.Resources()!.lookup(PDFName.of('XObject'))).toBeTruthy();
  noExternalTraffic(seen, baseURL);
});

test('keeps the placement box when retyping a signature', async ({ page }) => {
  await page.goto('/sign-pdf/');
  await page.locator('#file-input').setInputFiles(fixture('mixed'));
  await page.getByRole('button', { name: 'Type' }).click();
  const input = page.getByLabel('Type your name');
  await input.fill('Asha Verma');
  await expect(page.locator('.sign-preview')).toBeVisible();
  await page.locator('.stamp-overlay').first().click({ position: { x: 120, y: 160 } });
  const box = page.locator('.stamp-box').first();
  await expect(box).toBeVisible();
  const left = () => box.evaluate((el) => (el as HTMLElement).style.left);
  const before = await left();

  await input.fill('');
  await expect(page.locator('.stamp-box')).toBeVisible();
  await expect(page.locator('.sign-preview')).toBeHidden();
  await page.getByRole('button', { name: 'Sign PDF' }).click();
  await expect(page.locator('#status')).toContainText('Draw or type a signature, then click a page to place it.');

  await input.fill('New Name');
  await expect(page.locator('.sign-preview')).toBeVisible();
  await expect(page.locator('.stamp-box img')).toBeVisible();
  expect(await left()).toBe(before);
  await page.getByRole('button', { name: 'Sign PDF' }).click();
  await expect(page.locator('#status')).toContainText('Signed 1 page');
  const { bytes } = await downloadBytes(page);
  const signed = await PDFDocument.load(bytes);
  expect(signed.getPages()[0].node.Resources()!.lookup(PDFName.of('XObject'))).toBeTruthy();
});
