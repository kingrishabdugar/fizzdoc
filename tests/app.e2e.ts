import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { devices, expect, test, type Page } from '@playwright/test';
import { unzipSync } from 'fflate';
import { PDFDocument, PDFName, PDFRawStream } from 'pdf-lib';
import { PAGES, SITE_LANGS } from '../src/seo';
import { SITE, TOOLS } from '../src/site';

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

type Point = { x: number; y: number };

/** A real finger for touch tests: each call slides it from one point to another in 8 steps. */
async function fingerOn(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  return async (from: Point, to: Point) => {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [from] });
    for (let i = 1; i <= 8; i++)
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: from.x + ((to.x - from.x) * i) / 8, y: from.y + ((to.y - from.y) * i) / 8 }] });
    // Rest the finger before lifting it, as people do. Lifting it mid-move flings the page, and the
    // browser then treats the next tap as "stop scrolling" rather than a click.
    await page.waitForTimeout(150);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [to] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  };
}

/** A red ball on a pale background (600 x 400 PNG), drawn in the page: a clear subject for Remove Background. */
async function ballPhoto(page: Page) {
  const photo = await page.evaluate(async () => {
    const canvas = new OffscreenCanvas(600, 400);
    const c = canvas.getContext('2d')!;
    c.fillStyle = '#e8eef5';
    c.fillRect(0, 0, 600, 400);
    c.fillStyle = '#c0392b';
    c.beginPath();
    c.arc(300, 200, 110, 0, Math.PI * 2);
    c.fill();
    return [...new Uint8Array(await (await canvas.convertToBlob({ type: 'image/png' })).arrayBuffer())];
  });
  return { name: 'ball.png', mimeType: 'image/png', buffer: Buffer.from(photo) };
}

async function downloadBytes(page: Page) {
  const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#download').click()]);
  return { name: download.suggestedFilename(), bytes: readFileSync((await download.path())!) };
}

test('merges two PDFs locally without sending any file data', async ({ page, baseURL }) => {
  const seen = watch(page);
  await page.goto('/merge-pdf/');
  await page.locator('#file-input').setInputFiles([fixture('form'), fixture('bookmarks')]);
  await expect(page.locator('#file-list li')).toHaveCount(2);
  await page.getByRole('button', { name: 'Merge PDFs' }).click();

  await expect(page.locator('#status')).toContainText('Done — 6 pages');
  await expect(page.locator('#warnings')).toContainText('Bookmarks from the second and later files');
  const { name, bytes } = await downloadBytes(page);
  expect(name).toBe('form-merged.pdf');
  expect(bytes.subarray(0, 5).toString()).toBe('%PDF-');

  const origin = new URL(baseURL!).origin;
  for (const request of seen.requests) {
    if (request.url.startsWith('blob:')) continue;
    expect(new URL(request.url).origin, request.url).toBe(origin);
    expect(request.method, request.url).toBe('GET');
    expect(request.body, request.url).toBeNull();
  }
  expect(seen.violations).toEqual([]);
});

test('works with the internet off: a page opened before loads again and its tool runs', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ serviceWorkers: 'allow' });
  const first = await context.newPage();
  await first.goto('/rotate-pdf/');
  await expect(first.locator('#offline-badge')).toBeHidden();
  // On the very first visit the worker takes charge, so the first run already says the tool works offline.
  await expect.poll(() => first.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await first.locator('#file-input').setInputFiles(fixture('form'));
  await first.getByRole('button', { name: 'Rotate pages' }).click();
  await expect(first.locator('#warnings')).toContainText('Ready: this tool now works on this device');
  await expect(first.locator('#offline-badge')).toBeVisible();
  await first.close();
  const requests: string[] = [];
  context.on('request', (r) => requests.push(r.url())); // includes the service worker's own requests
  const page = await context.newPage();
  await page.goto('/merge-pdf/');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await expect.poll(() => page.evaluate(async () => !!(await caches.match(location.href)))).toBe(true);

  await context.setOffline(true);
  await page.reload();
  await page.locator('#file-input').setInputFiles([fixture('form'), fixture('bookmarks')]);
  await page.getByRole('button', { name: 'Merge PDFs' }).click();
  await expect(page.locator('#status')).toContainText('Done — 6 pages');
  expect((await downloadBytes(page)).bytes.subarray(0, 5).toString()).toBe('%PDF-');
  await expect(page.locator('#warnings')).toContainText('Ready: this tool now works on this device with Wi-Fi or mobile data turned off.');
  await expect(page.locator('#offline-badge')).toHaveText(' · ✓ Works offline');
  await page.reload();
  await expect(page.locator('#offline-badge')).toBeVisible();

  // A page never opened says so plainly, in its own language, with a link home.
  await page.goto('/split-pdf/');
  await expect(page.locator('body')).toContainText('You’re offline, and this tool isn’t on this device yet.');
  await expect(page.getByRole('link', { name: 'Fizzdoc home' })).toHaveAttribute('href', '/');
  await page.goto('/hi/split-pdf/');
  await expect(page.locator('html')).toHaveAttribute('lang', 'hi');
  await expect(page.getByRole('link')).toHaveAttribute('href', '/hi/');

  // The home page, where an installed app opens, is kept even if it was never visited.
  await page.goto('/');
  await expect(page.locator('h1')).toHaveCount(1);
  await expect(page.locator('body')).not.toContainText('isn’t on this device yet');

  const origin = new URL(baseURL!).origin;
  for (const url of requests) if (!/^(blob|data):/.test(url)) expect(new URL(url).origin, url).toBe(origin);
  await context.close();
});

test('offline, a tool whose files never reached the device says it needs the internet once, and works after one use', async ({ browser }) => {
  const context = await browser.newContext({ serviceWorkers: 'allow' });
  const page = await context.newPage();
  const recognize = async () => {
    await page.locator('#file-input').setInputFiles(file('photo.png'));
    await page.getByRole('button', { name: 'Recognize text' }).click();
  };
  await page.goto('/image-to-text/');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await expect.poll(() => page.evaluate(async () => !!(await caches.match(location.href)))).toBe(true);

  // The OCR engine's files (6 MB) are fetched on first use, so offline they aren't there yet.
  await context.setOffline(true);
  await page.reload();
  await recognize();
  await expect(page.locator('#status')).toHaveText('You’re offline, and this tool isn’t on this device yet. It needs the internet once: connect and try again.');

  await context.setOffline(false);
  await recognize();
  await expect(page.locator('#status')).toContainText('words recognized');
  await context.setOffline(true);
  await page.reload();
  await recognize();
  await expect(page.locator('#status')).toContainText('words recognized');
  await context.close();
});

test('offers "Install Fizzdoc" where the browser can install it, and the Add to Home Screen steps on iPhone', async ({ browser, baseURL }) => {
  const desktop = await browser.newContext({ baseURL });
  const page = await desktop.newPage();
  await page.goto('/merge-pdf/');
  const install = page.getByRole('button', { name: 'Install Fizzdoc' });
  await expect(install).toBeHidden();
  // Chrome and Edge announce that the site can be installed; the button then opens their own prompt.
  await page.evaluate(() =>
    dispatchEvent(Object.assign(new Event('beforeinstallprompt', { cancelable: true }), { prompt: async () => ((window as unknown as { prompted: boolean }).prompted = true) })),
  );
  await install.click();
  expect(await page.evaluate(() => (window as unknown as { prompted?: boolean }).prompted)).toBe(true);
  await expect(install).toBeHidden(); // a prompt can be shown only once
  await desktop.close();

  const { defaultBrowserType: _, ...iPhone } = devices['iPhone 13'];
  const phone = await browser.newContext({ ...iPhone, baseURL });
  const ios = await phone.newPage();
  await ios.goto('/hi/merge-pdf/');
  const button = ios.getByRole('button', { name: 'Fizzdoc इंस्टॉल करें' });
  await button.click();
  await expect(ios.locator('#install-tip')).toBeVisible();
  await expect(ios.locator('#install-tip')).toContainText('Add to Home Screen');
  expect(await ios.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await phone.close();
});

test('offline, Remove Background works on a phone after one online run', async ({ browser, baseURL }) => {
  test.setTimeout(300_000);
  const context = await browser.newContext({ ...devices['Pixel 7'], baseURL, serviceWorkers: 'allow' });
  const page = await context.newPage();
  await page.goto('/remove-background/');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload(); // the service worker is in charge from here on
  await page.locator('#file-input').setInputFiles(await ballPhoto(page));
  await expect(page.locator('.bg-note')).toContainText('lighter model', { timeout: 200_000 });
  await page.getByRole('button', { name: 'Download image' }).click();
  await expect(page.locator('#warnings')).toContainText('Ready: this tool now works on this device');

  await context.setOffline(true);
  await page.reload();
  await page.locator('#file-input').setInputFiles(await ballPhoto(page));
  await expect(page.locator('.bg-note')).toContainText('lighter model', { timeout: 120_000 });
  await page.getByRole('button', { name: 'Download image' }).click();
  await expect(page.locator('#status')).toContainText('600 × 400 px');
  await context.close();
});

test('offline, Audio to Text works after one online run', async ({ browser, baseURL }) => {
  test.setTimeout(300_000);
  const context = await browser.newContext({ baseURL, serviceWorkers: 'allow' });
  const page = await context.newPage();
  const transcribe = async () => {
    await page.locator('#file-input').setInputFiles(file('speech.wav'));
    await page.locator('select[name="language"]').selectOption('en');
    await page.getByRole('button', { name: 'Transcribe' }).click();
    await expect(page.locator('#status')).toContainText('Done — TXT', { timeout: 150_000 });
    await expect(page.locator('.transcript-preview')).toContainText(/ask not what your country can do for you/i);
  };
  await page.goto('/audio-to-text/');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await transcribe();
  await expect(page.locator('#warnings')).toContainText('Ready: this tool now works on this device');
  await context.setOffline(true);
  await page.reload();
  await transcribe();
  await context.close();
});

test('shows real progress and a prefilled problem report without the file name', async ({ page }) => {
  // Remember the highest percentage the bar reached; small jobs finish too fast to catch otherwise.
  await page.addInitScript(() => {
    addEventListener('DOMContentLoaded', () => {
      const bar = document.getElementById('progress');
      if (!bar) return;
      new MutationObserver(() => {
        const pct = Number(bar.dataset.pct ?? 0);
        (window as unknown as { maxPct: number }).maxPct = Math.max((window as unknown as { maxPct: number }).maxPct ?? 0, pct);
      }).observe(bar, { attributes: true });
    });
  });
  await page.goto('/split-pdf/');
  await page.locator('#file-input').setInputFiles(fixture('mixed'));
  await expect(page.locator('#file-list')).toContainText('3 pages');
  await page.locator('#pages').fill('2-3');
  await page.getByRole('button', { name: 'Extract pages' }).click();
  await expect(page.locator('#status')).toContainText('Done — 2 pages');
  expect(await page.evaluate(() => (window as unknown as { maxPct?: number }).maxPct)).toBe(100);
  await expect(page.locator('#progress')).toBeHidden();

  const link = page.locator('#report-link');
  await expect(link).toHaveText('Slow or not working? Report it on GitHub');
  await link.evaluate((a) => a.addEventListener('click', (event) => event.preventDefault()));
  await link.click();
  const url = new URL((await link.getAttribute('href'))!);
  expect(url.origin + url.pathname).toBe(`${SITE.repo}/issues/new`);
  expect(url.searchParams.get('template')).toBe('bug_report.yml');
  expect(url.searchParams.get('tool')).toMatch(/\/split-pdf\/$/);
  expect(url.searchParams.get('browser')).toContain('Mozilla');
  expect(url.searchParams.get('extra')).toMatch(/Files: 1, .*3 pages/);
  expect(url.searchParams.get('extra')).toContain('Time:');
  expect(url.toString()).not.toContain('mixed');
});

test('splits a PDF every N pages into a ZIP named by page range', async ({ page }) => {
  await page.goto('/split-pdf-every-n-pages/');
  await page.locator('#file-input').setInputFiles(fixture('mixed'));
  await page.locator('input[name="every"]').fill('2');
  await page.getByRole('button', { name: 'Split PDF' }).click();
  await expect(page.locator('#status')).toContainText('Done — 2 files');
  const download = await downloadBytes(page);
  expect(download.name).toBe('mixed-split.zip');
  expect(Object.keys(unzipSync(new Uint8Array(download.bytes))).sort()).toEqual(['mixed-1-2.pdf', 'mixed-3-3.pdf']);
});

test('alternative pages describe only Fizzdoc, link to the matching tools and say they are not affiliated', async ({ page }) => {
  await page.goto('/ilovepdf-alternative/');
  await expect(page.locator('h1')).toHaveText('A private, free alternative to iLovePDF');
  await expect(page.locator('#compare')).toHaveText('How Fizzdoc works');
  await expect(page.locator('main')).toContainText('not affiliated');
  // Only Fizzdoc is described: no claims about the other service.
  await expect(page.locator('main')).not.toContainText('hours');
  await page.locator('.tool-grid a', { hasText: 'Merge PDF' }).click();
  await expect(page).toHaveURL(/\/merge-pdf\/$/);

  // Image and audio jobs too, not only PDF.
  await page.goto('/remove-bg-alternative/');
  await expect(page.locator('.tool-grid a', { hasText: 'Remove Background' }).first()).toHaveAttribute('href', '/remove-background/');
  await page.goto('/alternatives/');
  await expect(page.locator('section:has(#compare) .proof-grid a')).toHaveCount(12);
  await page.goto('/hi/');
  await expect(page.locator('footer a[href="/alternatives/"]')).toHaveText('जाने-पहचाने टूल्स के विकल्प');
});

test('the privacy page says what stays on the device, and every page links to it', async ({ page }) => {
  await page.goto('/privacy/');
  await expect(page.locator('h1')).toHaveText('Privacy');
  await expect(page.locator('#faq')).toBeVisible();
  await expect(page.locator('main')).toContainText('no cookies, no analytics');
  await page.goto('/hi/merge-pdf/');
  await expect(page.locator('footer a[href="/privacy/"]')).toHaveText('गोपनीयता');
});

test('the Aadhaar unlock page explains the password format and unlocks on the device', async ({ page }) => {
  await page.goto('/unlock-aadhaar-pdf/');
  await expect(page.locator('h1')).toHaveText('Remove the password from an e-Aadhaar PDF');
  await expect(page.locator('#faq')).toBeVisible();
  await expect(page.locator('main')).toContainText('SURE1990');
  await page.locator('#file-input').setInputFiles(fixture('user-password'));
  await page.getByRole('button', { name: 'Remove password' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.locator('input').fill('test-only');
  await dialog.getByRole('button', { name: 'Unlock' }).click();
  await expect(page.locator('#status')).toContainText('Done — 3 pages');
  const { name, bytes } = await downloadBytes(page);
  expect(name).toBe('user-password-unlocked.pdf');
  expect((await PDFDocument.load(bytes)).getPageCount()).toBe(3);
});

test('unlocks a protected PDF after a wrong then a right password', async ({ page }) => {
  await page.goto('/unlock-pdf/');
  await page.locator('#file-input').setInputFiles(fixture('user-password'));
  await page.getByRole('button', { name: 'Remove password' }).click();

  const dialog = page.getByRole('dialog');
  await dialog.locator('input').fill('wrong');
  await dialog.getByRole('button', { name: 'Unlock' }).click();
  await expect(dialog).toContainText('Try again (2 of 3)');
  await dialog.locator('input').fill('test-only');
  await dialog.getByRole('button', { name: 'Unlock' }).click();

  await expect(page.locator('#status')).toContainText('Done — 3 pages');
  const { name } = await downloadBytes(page);
  expect(name).toBe('user-password-unlocked.pdf');
});

test('explains bad page ranges and cancels cleanly', async ({ page }) => {
  await page.goto('/split-pdf/');
  await page.locator('#file-input').setInputFiles(fixture('mixed'));
  await expect(page.locator('#file-list')).toContainText('3 pages');
  await page.locator('#pages').fill('9');
  await page.getByRole('button', { name: 'Extract pages' }).click();
  await expect(page.locator('#status')).toContainText('This PDF has 3 pages. Use page numbers from 1 to 3');

  // A range past the end keeps what exists: "1-5" on a one-page bill is just page 1.
  await page.locator('#file-input').setInputFiles(fixture('blank'));
  await expect(page.locator('#file-list')).toContainText('1 page');
  await page.locator('#pages').fill('1-5');
  await page.getByRole('button', { name: 'Extract pages' }).click();
  await expect(page.locator('#status')).toContainText('1 page');
  await expect(page.locator('#download')).toBeVisible();
  await page.locator('#pages').fill('2');
  await page.getByRole('button', { name: 'Extract pages' }).click();
  await expect(page.locator('#status')).toContainText('This PDF has only 1 page');

  await page.goto('/unlock-pdf/');
  await page.locator('#file-input').setInputFiles(fixture('user-password'));
  await page.getByRole('button', { name: 'Remove password' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#status')).toContainText('needs its password');
  await expect(page.getByRole('button', { name: 'Remove password' })).toBeEnabled();
});

test('password-protects a PDF after checking both entries match', async ({ page }) => {
  await page.goto('/protect-pdf/');
  await page.locator('#file-input').setInputFiles(fixture('text-only'));
  await page.locator('#new-password').fill('s3cret');
  await page.locator('#confirm-password').fill('typo');
  await page.getByRole('button', { name: 'Protect PDF' }).click();
  await expect(page.locator('#status')).toContainText('do not match');
  await page.locator('#confirm-password').fill('s3cret');
  await page.getByRole('button', { name: 'Protect PDF' }).click();
  await expect(page.locator('#status')).toContainText('Done');
  const { name, bytes } = await downloadBytes(page);
  expect(name).toBe('text-only-protected.pdf');
  expect(bytes.toString('latin1')).toContain('/Encrypt');
});

test('turns images into a PDF and PDF pages into images', async ({ page }) => {
  const seen = watch(page);
  await page.goto('/jpg-to-pdf/');
  await page.locator('#file-input').setInputFiles([file('photo.png'), file('photo.jpg')]);
  await page.getByRole('button', { name: 'Create PDF' }).click();
  await expect(page.locator('#status')).toContainText('Done — 2 pages');
  expect((await downloadBytes(page)).name).toBe('photo-and-more.pdf');

  await page.goto('/pdf-to-jpg/');
  await page.locator('#file-input').setInputFiles(fixture('mixed'));
  await page.getByRole('button', { name: 'Convert to JPG' }).click();
  await expect(page.locator('#status')).toContainText('Done — 3 images');
  await expect(page.locator('#download')).toHaveText('Download ZIP');
  const { name, bytes } = await downloadBytes(page);
  expect(name).toBe('mixed-images.zip');
  expect(bytes.subarray(0, 2).toString()).toBe('PK');
  expect(seen.violations).toEqual([]);
});

test('cleans Office metadata and extracts Office images', async ({ page }) => {
  await page.goto('/remove-word-metadata/');
  await page.locator('#file-input').setInputFiles(file('report.docx'));
  await page.getByRole('button', { name: 'Remove metadata' }).click();
  await expect(page.locator('#status')).toContainText('Done — Metadata removed');
  const clean = await downloadBytes(page);
  expect(clean.name).toBe('report-clean.docx');

  await page.goto('/extract-images-from-excel/');
  await page.locator('#file-input').setInputFiles(file('sheet.xlsx'));
  await page.getByRole('button', { name: 'Extract images' }).click();
  await expect(page.locator('#status')).toContainText('Done — 1 image');
  expect((await downloadBytes(page)).name).toBe('sheet-images.zip');

  await page.locator('#file-input').setInputFiles(file('report.docx'));
  await expect(page.locator('#status')).toContainText('That file type can’t be used with this tool.');
});

test('compresses a PDF and reports the saving', async ({ page }) => {
  await page.goto('/compress-pdf/');
  await page.locator('#file-input').setInputFiles(fixture('text-only'));
  await page.getByRole('button', { name: 'Compress PDF' }).click();
  await expect(page.locator('#status')).toContainText(/smaller|Already optimized/);
  expect((await downloadBytes(page)).name).toBe('text-only-compressed.pdf');
});

/** A 600 × 450 pt page filled with the 1800 × 1350 photo, tagged with a colour profile the way browsers save PDFs. */
async function profiledPhotoPdf() {
  const pdf = await PDFDocument.create();
  const image = await pdf.embedJpg(readFileSync(file('big-photo.jpg')));
  pdf.addPage([600, 450]).drawImage(image, { x: 0, y: 0, width: 600, height: 450 });
  await pdf.flush();
  const profile = pdf.context.register(pdf.context.stream(new Uint8Array(16), { N: 3 }));
  (pdf.context.lookup(image.ref) as PDFRawStream).dict.set(PDFName.of('ColorSpace'), pdf.context.obj(['ICCBased', profile]));
  return Buffer.from(await pdf.save());
}

const imageOf = (pdf: PDFDocument) =>
  (pdf.context.enumerateIndirectObjects().find(([, o]) => o instanceof PDFRawStream && o.dict.lookup(PDFName.of('Subtype')) === PDFName.of('Image'))![1] as PDFRawStream).dict;

test('compresses photos that carry a colour profile, as browsers save them', async ({ page }) => {
  const input = await profiledPhotoPdf();

  await page.goto('/compress-pdf/');
  await page.locator('#file-input').setInputFiles({ name: 'profiled.pdf', mimeType: 'application/pdf', buffer: input });
  await page.locator('[name=level]').selectOption('high');
  await page.getByRole('button', { name: 'Compress PDF' }).click();
  await expect(page.locator('#status')).toContainText('smaller');
  const { bytes } = await downloadBytes(page);
  expect(bytes.length).toBeLessThan(input.length / 2);
  const output = await PDFDocument.load(bytes);
  expect(output.getPageCount()).toBe(1);
  const dict = imageOf(output);
  expect(dict.lookup(PDFName.of('Filter'))).toBe(PDFName.of('DCTDecode'));
  expect(dict.lookup(PDFName.of('Width'))?.toString()).toBe('917'); // Strong keeps 110 DPI: a 600 pt (8.3 inch) page holds 917 px
  expect(dict.lookup(PDFName.of('ColorSpace'))?.toString()).toMatch(/ICCBased/);
});

test('offers four compression levels, Balanced by default, each one smaller than the last', async ({ page }) => {
  const input = await profiledPhotoPdf();
  await page.goto('/compress-pdf/');
  const level = page.locator('[name=level]');
  await expect(level).toHaveValue('medium');
  await expect(level.locator('option')).toHaveText(['Light — best quality', 'Balanced — recommended', 'Strong — smaller file', 'Extreme — smallest file']);
  await page.locator('#file-input').setInputFiles({ name: 'profiled.pdf', mimeType: 'application/pdf', buffer: input });
  const sizes: number[] = [];
  const widths: string[] = [];
  for (const value of ['low', 'medium', 'high', 'extreme']) {
    await level.selectOption(value);
    await page.getByRole('button', { name: 'Compress PDF' }).click();
    // This photo is already compressed, so Light may not beat it; then the original is kept, never a bigger file.
    await expect(page.locator('#status')).toContainText(value === 'low' ? /smaller|Already optimized/ : 'smaller');
    const { bytes } = await downloadBytes(page);
    sizes.push(bytes.length);
    widths.push(imageOf(await PDFDocument.load(bytes)).lookup(PDFName.of('Width'))!.toString());
  }
  expect(['1667', '1800']).toContain(widths[0]); // 200 DPI on a 600 pt page, or the untouched 1800 px original
  expect(widths.slice(1)).toEqual(['1250', '917', '600']); // 150, 110 and 72 DPI
  expect(sizes[0]).toBeLessThanOrEqual(input.length);
  for (let i = 1; i < sizes.length; i++) expect(sizes[i]).toBeLessThan(sizes[i - 1]);
});

test('resizes and converts images with the chosen options', async ({ page }) => {
  await page.goto('/resize-image/');
  await page.locator('#file-input').setInputFiles(file('photo.png'));
  await page.locator('input[name="width"]').fill('60');
  await page.getByRole('button', { name: 'Resize images' }).click();
  await expect(page.locator('#status')).toContainText('60 × 40');
  expect((await downloadBytes(page)).name).toBe('photo-60x40.png');

  // A scale outside 1–1000 % is refused up front instead of making a 1×1 image or exhausting memory.
  await page.locator('input[name="width"]').fill('');
  for (const scale of ['0', '-50', '99999']) {
    await page.locator('input[name="scale"]').fill(scale);
    await page.getByRole('button', { name: 'Resize images' }).click();
    await expect(page.locator('#status')).toHaveText('The scale must be between 1% and 1000%.');
  }
  await page.locator('input[name="scale"]').fill('');

  await page.goto('/convert-image/');
  await page.locator('#file-input').setInputFiles([file('photo.png'), file('photo.jpg')]);
  await page.locator('input[name="quality"]').fill('50');
  await expect(page.locator('.options output')).toHaveText('50%');
  await page.getByRole('button', { name: 'Convert images' }).click();
  await expect(page.locator('#status')).toContainText('Done — 2 images');
  expect((await downloadBytes(page)).name).toBe('images-resized.zip');

  // Compressing an already-small image never makes it bigger.
  await page.goto('/compress-image/');
  await page.locator('#file-input').setInputFiles(file('photo.jpg'));
  await page.locator('input[name="quality"]').fill('100');
  await page.getByRole('button', { name: 'Compress images' }).click();
  expect((await downloadBytes(page)).bytes.length).toBeLessThanOrEqual(readFileSync(file('photo.jpg')).length);
});

test('compresses a photo under a form’s size limit while keeping it as large as possible', async ({ page }) => {
  await page.goto('/compress-image-to-50kb/');
  await expect(page.locator('input[name="targetKb"]')).toHaveValue('50');
  await page.locator('#file-input').setInputFiles(file('big-photo.jpg'));
  await page.getByRole('button', { name: 'Compress images' }).click();
  await expect(page.locator('#status')).toContainText('smaller');
  const small = await downloadBytes(page);
  expect(small.name).toBe('big-photo-50kb.jpg');
  expect(small.bytes.length).toBeLessThanOrEqual(50 * 1024);
  // It lowers the quality before it shrinks the picture, so the photo stays as large as it can.
  const widthNow = async () => Number(/(\d+) × \d+/.exec((await page.locator('#status').textContent())!)![1]);
  expect(await widthNow()).toBeGreaterThanOrEqual(800);
  await page.locator('input[name="targetKb"]').fill('100');
  await page.getByRole('button', { name: 'Compress images' }).click();
  await expect(page.locator('#status')).toContainText('smaller');
  expect(await widthNow()).toBeGreaterThanOrEqual(1000);
  expect((await downloadBytes(page)).bytes.length).toBeLessThanOrEqual(100 * 1024);

  await page.locator('input[name="targetKb"]').fill('5');
  await page.getByRole('button', { name: 'Compress images' }).click();
  await expect(page.locator('#status')).toContainText('too small for this image');
});

test('compares the original and the compressed photo with a slider, only for a single image', async ({ page }) => {
  await page.goto('/compress-image/');
  await page.locator('#file-input').setInputFiles(file('big-photo.jpg'));
  await page.getByRole('button', { name: 'Compress images' }).click();
  const compare = page.locator('.compare');
  await expect(compare).toBeVisible();
  // Both pictures have loaded: the original underneath, the result on top.
  for (const image of ['.compare-before', '.compare-after'])
    expect(await compare.locator(image).evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth)).toBeGreaterThan(0);
  const slider = page.getByRole('slider', { name: 'Before / After' });
  await expect(slider).toHaveValue('50');
  await slider.focus();
  await page.keyboard.press('End');
  await expect(compare).toHaveAttribute('style', /--pos: 100%/);
  // A click moves the line there, and dragging carries it along.
  const position = Number(await slider.inputValue());
  const near = async (expected: number) => expect.poll(async () => Math.abs(Number(await slider.inputValue()) - expected)).toBeLessThanOrEqual(2);
  const { width, height } = (await compare.boundingBox())!;
  await compare.click({ position: { x: width * 0.1, y: height / 2 } }); // waits until the picture stops moving
  await near(10);
  expect(position).toBe(100);
  await page.mouse.down();
  const box = (await compare.boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.8, box.y + box.height / 2, { steps: 5 });
  await page.mouse.up();
  await near(80);
  await expect(compare).toHaveAttribute('style', new RegExp(`--pos: ${await slider.inputValue()}%`));
  await expect(page.locator('#download')).toBeVisible();

  // Several images make a ZIP, so there is nothing single to compare.
  await page.locator('#file-input').setInputFiles([file('photo.jpg'), file('big-photo.jpg')]);
  await page.getByRole('button', { name: 'Compress images' }).click();
  await expect(page.locator('#status')).toContainText(/\d images/);
  await expect(compare).toHaveCount(0);
});

test('on a phone, a sideways swipe moves the comparison line and an upward swipe scrolls the page', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  await page.goto('/compress-image/');
  await page.locator('#file-input').setInputFiles(file('big-photo.jpg'));
  await page.getByRole('button', { name: 'Compress images' }).click();
  const compare = page.locator('.compare');
  await expect(compare.locator('.compare-after')).toBeVisible();
  await compare.scrollIntoViewIfNeeded();
  const swipe = await fingerOn(page);
  const box = (await compare.boundingBox())!;
  const middle = box.y + box.height / 2;
  const value = async () => Number(await page.locator('.compare-range').inputValue());
  await swipe({ x: box.x + box.width * 0.5, y: middle }, { x: box.x + box.width * 0.85, y: middle });
  await expect.poll(async () => Math.abs((await value()) - 85)).toBeLessThanOrEqual(2);
  const moved = await value();
  const before = await page.evaluate(() => scrollY);
  await swipe({ x: box.x + box.width * 0.3, y: middle + 40 }, { x: box.x + box.width * 0.3, y: middle - 160 });
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(before + 100);
  expect(await value()).toBe(moved);
  await context.close();
});

test('converts PDFs to text, Markdown, Word and PowerPoint', async ({ page }) => {
  const seen = watch(page);
  for (const [slug, button, name] of [
    ['pdf-to-text', 'Extract text', 'rich-text.txt'],
    ['pdf-to-markdown', 'Convert to Markdown', 'rich-text.md'],
    ['pdf-to-word', 'Convert to Word', 'rich-text.docx'],
    ['pdf-to-powerpoint', 'Convert to PowerPoint', 'rich-text.pptx'],
  ]) {
    await page.goto(`/${slug}/`);
    await page.locator('#file-input').setInputFiles(fixture('rich-text'));
    await page.getByRole('button', { name: button }).click();
    await expect(page.locator('#status')).toContainText('Done');
    expect((await downloadBytes(page)).name).toBe(name);
  }
  expect(seen.violations).toEqual([]);

  await page.goto('/pdf-to-text/');
  await page.locator('#file-input').setInputFiles(fixture('blank'));
  await page.getByRole('button', { name: 'Extract text' }).click();
  await expect(page.locator('#status')).toContainText('Run OCR PDF first');
});

/** All text pdf.js can still find in a PDF, page by page. */
async function pdfText(bytes: Buffer) {
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const doc = await getDocument({ data: new Uint8Array(bytes) }).promise;
  const pages: string[] = [];
  for (let n = 1; n <= doc.numPages; n++) pages.push((await (await doc.getPage(n)).getTextContent()).items.map((i) => ('str' in i ? i.str : '')).join('').trim());
  return pages;
}

test('redacts marked areas for good and turns PDFs into scanned PDFs', async ({ page }) => {
  const seen = watch(page);
  await page.goto('/redact-pdf/');
  await page.locator('#file-input').setInputFiles(fixture('rich-text'));
  await page.getByPlaceholder('Find a word or number to hide').fill('section one');
  await page.getByRole('button', { name: 'Mark all' }).click();
  await expect(page.locator('.redact-count')).toHaveText('Matches marked: 1');
  await expect(page.locator('.redact-page').first().locator('.redact-box')).toHaveCount(1);

  // Drag a box over the title, then undo and redo it.
  await page.locator('.redact-overlay').first().scrollIntoViewIfNeeded();
  const box = (await page.locator('.redact-overlay').first().boundingBox())!;
  await page.mouse.move(box.x + 20, box.y + 20);
  await page.mouse.down();
  await page.mouse.move(box.x + 200, box.y + 90, { steps: 5 });
  await page.mouse.up();
  await expect(page.locator('.redact-count')).toHaveText('Marked areas: 2');
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.locator('.redact-count')).toHaveText('Marked areas: 1');

  await page.getByRole('button', { name: 'Save redacted PDF' }).click();
  await expect(page.locator('#status')).toContainText('2 pages');
  const redacted = await downloadBytes(page);
  expect(redacted.name).toBe('rich-text-redacted.pdf');
  // The text outside the marks stays searchable; the marked heading is gone.
  const [first, second] = await pdfText(redacted.bytes);
  expect(first).toContain('Annual Report');
  expect(first).toContain('Second paragraph here after a gap.');
  expect(first).not.toMatch(/section one/i);
  expect(second).toBe('Page two content.');

  await page.goto('/pdf-to-scanned-pdf/');
  await page.locator('#file-input').setInputFiles(fixture('rich-text'));
  await expect(page.locator('select[name="look"]')).toHaveValue('scanned');
  await page.getByRole('button', { name: 'Make scanned PDF' }).click();
  await expect(page.locator('#status')).toContainText('2 pages');
  const scanned = await downloadBytes(page);
  expect(scanned.name).toBe('rich-text-scanned.pdf');
  expect(await pdfText(scanned.bytes)).toEqual(['', '']);
  expect(seen.violations).toEqual([]);
  expect(seen.requests.filter((r) => !r.url.startsWith(page.url().split('/').slice(0, 3).join('/')))).toEqual([]);
});

test('keeps only the text that shows outside the marks, or none when asked', async ({ page }) => {
  const { StandardFonts, rgb } = await import('pdf-lib');
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const sheet = doc.addPage([595, 842]);
  sheet.drawText('Invoice for Asha Verma', { x: 50, y: 780, size: 18, font });
  sheet.drawText('Card 4111 1111 1111 1111', { x: 50, y: 740, size: 18, font });
  // An old "redaction" that only covers the words, and text in white on white: neither shows on the page.
  sheet.drawText('Salary 98,000', { x: 50, y: 700, size: 18, font });
  sheet.drawRectangle({ x: 45, y: 694, width: 200, height: 26, color: rgb(0, 0, 0) });
  sheet.drawText('Invisible note', { x: 50, y: 660, size: 18, font, color: rgb(1, 1, 1) });
  sheet.drawText('X', { x: 50, y: 620, size: 18, font, color: rgb(1, 1, 1) });
  sheet.drawText('Paid by cheque 556677', { x: 50, y: 580, size: 18, font });
  sheet.drawRectangle({ x: 115, y: 574, width: 200, height: 26, color: rgb(0, 0, 0) });
  const file = { name: 'invoice.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await doc.save()) };

  await page.goto('/redact-pdf/');
  await page.locator('#file-input').setInputFiles(file);
  await page.getByRole('button', { name: 'Find personal info' }).click();
  await expect(page.locator('.redact-count')).toHaveText('Personal details marked: 1. Check each one before saving.');
  await page.getByRole('button', { name: 'Save redacted PDF' }).click();
  const [text] = await pdfText((await downloadBytes(page)).bytes);
  expect(text).toBe('Invoice for Asha Verma');

  await page.getByLabel('Keep the rest of the text searchable').uncheck();
  await page.getByRole('button', { name: 'Save redacted PDF' }).click();
  expect(await pdfText((await downloadBytes(page)).bytes)).toEqual(['']);
});

test('scrolls the redact pages with a finger, and draws with one after “Draw boxes”', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  await page.goto('/redact-pdf/');
  await page.locator('#file-input').setInputFiles(fixture('rich-text'));
  const scroll = page.locator('.redact-scroll');
  await expect(page.locator('.redact-page').first().locator('canvas')).toBeVisible();
  const drag = await fingerOn(page);

  // A swipe on the page scrolls (the pages or the whole site) and draws nothing.
  const scrolled = () => scroll.evaluate((el) => el.scrollTop + scrollY);
  const before = await scrolled();
  const area = (await scroll.boundingBox())!;
  const middle = { x: area.x + area.width / 2, y: area.y + area.height * 0.7 };
  await drag(middle, { x: middle.x, y: middle.y - 300 });
  await expect.poll(scrolled).toBeGreaterThan(before + 100);
  await expect(page.locator('.redact-box')).toHaveCount(0);

  // With "Draw boxes" on, the same finger drag marks an area.
  const draw = page.getByRole('button', { name: 'Draw boxes' });
  await draw.tap();
  await expect(draw).toHaveAttribute('aria-pressed', 'true');
  // Tapping the button scrolled it into view, so bring the page back before drawing on it.
  await page.locator('.redact-overlay').first().scrollIntoViewIfNeeded();
  const sheet = (await page.locator('.redact-overlay').first().boundingBox())!;
  const visible = (await scroll.boundingBox())!;
  const start = { x: sheet.x + 40, y: Math.max(sheet.y, visible.y, 0) + 20 };
  await drag(start, { x: start.x + 150, y: start.y + 60 });
  await expect(page.locator('.redact-count')).toHaveText('Marked areas: 1');
  await context.close();
});

test('finds and marks personal details in one click, and leaves amounts and dates alone', async ({ page }) => {
  const { StandardFonts } = await import('pdf-lib');
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const lines = ['Contact asha@example.com or +91 98765 43210', 'Total 1,250.00 paid on 12-03-2024', 'PAN ABCDE1234F'];
  const pdfPage = doc.addPage([595, 842]);
  lines.forEach((text, i) => pdfPage.drawText(text, { x: 50, y: 780 - i * 40, size: 16, font }));
  await page.goto('/redact-pdf/');
  await page.locator('#file-input').setInputFiles({ name: 'details.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await doc.save()) });
  await page.getByRole('button', { name: 'Find personal info' }).click();
  await expect(page.locator('.redact-count')).toHaveText('Personal details marked: 3. Check each one before saving.');
  const marks = page.locator('.redact-page').first().locator('.redact-box');
  await expect(marks).toHaveCount(3);

  // The marks sit on the first and third lines, not on the amount and date line in between.
  const overlay = (await page.locator('.redact-overlay').first().boundingBox())!;
  const scale = overlay.width / 595;
  const lineTop = (i: number) => overlay.y + (842 - 780 + i * 40 - 16) * scale;
  for (const mark of await marks.all()) {
    const { y, height } = (await mark.boundingBox())!;
    const middle = y + height / 2;
    const onLine = [0, 2].some((i) => middle > lineTop(i) && middle < lineTop(i) + 24 * scale);
    expect(onLine, `mark at ${middle}`).toBe(true);
  }

  // The button stays on while its marks are there; a second click takes them off again.
  const personal = page.getByRole('button', { name: 'Find personal info' });
  await expect(personal).toHaveAttribute('aria-pressed', 'true');
  await personal.click();
  await expect(marks).toHaveCount(0);
  await expect(personal).toHaveAttribute('aria-pressed', 'false');
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(marks).toHaveCount(3);
  await expect(personal).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Clear all' }).click();
  await expect(personal).toHaveAttribute('aria-pressed', 'false');
  // Found again, nothing is marked twice.
  await personal.click();
  await expect(page.locator('.redact-count')).toHaveText('Personal details marked: 3. Check each one before saving.');
  await expect(marks).toHaveCount(3);
});

test('transcribes speech on the device, with a one-time setup, and writes text and subtitles', async ({ page, baseURL }) => {
  test.setTimeout(180_000);
  const seen = watch(page);
  await page.goto('/audio-to-text/');
  await expect(page.locator('.drop strong')).toHaveText('Choose an audio or video file');
  await expect(page.locator('.workspace')).toContainText('Each language downloads once (up to 46 MB)');
  await expect(page.locator('.workspace')).toContainText('Works best on clear speech, one language at a time');
  await page.locator('#file-input').setInputFiles(file('speech.wav'));
  await page.locator('select[name="language"]').selectOption('en');
  await page.getByRole('button', { name: 'Transcribe' }).click();
  // The first run downloads the model once, and says so.
  await expect(page.locator('#status')).toContainText('one-time setup', { timeout: 30_000 });
  await expect(page.locator('#status')).toContainText('Done — TXT', { timeout: 150_000 });
  await expect(page.locator('.transcript-preview')).toContainText(/ask not what your country can do for you/i);
  const text = await downloadBytes(page);
  expect(text.name).toBe('speech.txt');
  expect(text.bytes.toString()).toMatch(/fellow Americans/i);
  // The same words as subtitles, one click away.
  const [subtitles] = await Promise.all([page.waitForEvent('download'), page.getByRole('link', { name: 'Download SRT' }).click()]);
  expect(subtitles.suggestedFilename()).toBe('speech.srt');
  expect(readFileSync(await subtitles.path(), 'utf8')).toMatch(/^1\n00:00:0\d,\d{3} --> /);
  // Clicking a word plays the recording from there, and the mark moves on with the voice.
  await page.locator('.transcript-preview span', { hasText: /^Americans/ }).click();
  await expect(page.getByRole('button', { name: 'Pause' })).toBeVisible();
  await expect(page.locator('.transcript-preview .now')).toHaveText(/^country/, { timeout: 15_000 });
  await page.getByRole('button', { name: 'Pause' }).click();
  // Another language starts over.
  await page.locator('select[name="language"]').selectOption('de');
  await expect(page.locator('.transcript-preview')).toBeHidden();
  await expect(page.getByRole('button', { name: 'Transcribe' })).toBeVisible();

  // The subtitle page starts on SRT, and the model now loads from the browser's cache: no setup.
  await page.goto('/subtitle-generator/');
  await expect(page.locator('select[name="format"]')).toHaveValue('srt');
  await page.locator('#file-input').setInputFiles(file('speech.wav'));
  await page.locator('select[name="language"]').selectOption('en');
  const statuses: string[] = [];
  const timer = setInterval(async () => statuses.push(await page.locator('#status').innerText().catch(() => '')), 200);
  await page.getByRole('button', { name: 'Create subtitles' }).click();
  await expect(page.locator('#status')).toContainText('Done — SRT', { timeout: 120_000 });
  clearInterval(timer);
  expect(statuses.some((s) => s.includes('one-time setup'))).toBe(false);
  const srt = await downloadBytes(page);
  expect(srt.name).toBe('speech.srt');
  expect(srt.bytes.toString()).toMatch(/^1\n00:00:0\d,\d{3} --> 00:00:\d\d,\d{3}\n.*country/s);

  const origin = new URL(baseURL!).origin;
  for (const request of seen.requests) {
    if (request.url.startsWith('blob:') || request.url.startsWith('data:')) continue;
    expect(new URL(request.url).origin, request.url).toBe(origin);
    expect(request.body, request.url).toBeNull();
  }
  expect(seen.violations).toEqual([]);
});

test('shows how long a transcription takes, and Cancel really stops it', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/audio-to-text/');
  await page.locator('#file-input').setInputFiles(file('speech.wav'));
  await expect(page.locator('.speech')).toContainText('on this device');
  await page.locator('select[name="language"]').selectOption('en');
  await page.getByRole('button', { name: 'Transcribe' }).click();
  await expect.poll(() => page.workers().length).toBeGreaterThan(0);
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.locator('#status')).toContainText('Canceled');
  await expect.poll(() => page.workers().length, { timeout: 20_000 }).toBe(0);
  // Choosing another language stops it too, and it can be started again.
  await page.getByRole('button', { name: 'Transcribe' }).click();
  await expect.poll(() => page.workers().length).toBeGreaterThan(0);
  await page.locator('select[name="language"]').selectOption('uk');
  await expect.poll(() => page.workers().length, { timeout: 20_000 }).toBe(0);
  await expect(page.locator('.speech strong')).toHaveText('Your recording');
  await page.locator('select[name="language"]').selectOption('en');
  await page.getByRole('button', { name: 'Transcribe' }).click();
  await expect(page.locator('.transcript-preview')).toContainText(/fellow Americans/i, { timeout: 90_000 });
});

test('says plainly when a file has no sound it can read', async ({ page }) => {
  await page.goto('/video-to-text/');
  await page.locator('#file-input').setInputFiles({ name: 'clip.mp4', mimeType: 'video/mp4', buffer: Buffer.from('not really a video') });
  await page.getByRole('button', { name: 'Transcribe video' }).click();
  await expect(page.locator('#status')).toContainText('can’t read the sound in this file');
});

test('trims, splits and merges audio without re-encoding, with a preview first', async ({ page }) => {
  const { parseAudio } = await import('../src/engine/audio');
  const seconds = (bytes: Buffer) => parseAudio(new Uint8Array(bytes)).duration;
  const seen = watch(page);

  await page.goto('/split-audio/');
  await page.locator('#file-input').setInputFiles(file('tone.mp3'));
  await expect(page.locator('#file-list')).toContainText('0:06');
  await page.getByLabel('Start', { exact: true }).fill('1');
  await page.getByLabel('Start', { exact: true }).press('Enter');
  await page.getByLabel('End', { exact: true }).fill('0:04.0');
  await page.getByLabel('End', { exact: true }).press('Enter');
  await page.getByRole('button', { name: 'Save audio' }).click();
  await expect(page.locator('#status')).toContainText('1 file · 0:03');
  await expect(page.locator('#result audio')).toBeVisible();
  const trimmed = await downloadBytes(page);
  expect(trimmed.name).toBe('tone-trimmed.mp3');
  expect(seconds(trimmed.bytes)).toBeCloseTo(3, 1);

  await page.getByRole('tab', { name: 'Split into parts' }).click();
  await page.getByLabel('Equal parts').fill('3');
  await page.getByRole('button', { name: 'Apply' }).nth(1).click();
  await expect(page.locator('.au-part')).toHaveCount(3);
  await page.getByLabel('Keep: Part 2').uncheck();
  await page.getByRole('button', { name: 'Save audio' }).click();
  await expect(page.locator('#status')).toContainText('2 files · 0:04');
  await expect(page.locator('.au-result audio')).toHaveCount(2);
  expect((await downloadBytes(page)).name).toBe('tone-parts.zip');

  await page.goto('/merge-audio/');
  await page.locator('#file-input').setInputFiles([file('tone.m4a'), file('tone.m4a')]);
  await page.getByRole('button', { name: 'Merge audio' }).click();
  await expect(page.locator('#status')).toContainText('2 files · 0:12');
  await expect(page.locator('#result audio')).toBeVisible();
  const merged = await downloadBytes(page);
  expect(merged.name).toBe('tone-merged.m4a');
  expect(seconds(merged.bytes)).toBeCloseTo(12, 0);

  await page.goto('/merge-audio/');
  await page.locator('#file-input').setInputFiles([file('tone.mp3'), file('tone.m4a')]);
  await page.getByRole('button', { name: 'Merge audio' }).click();
  await expect(page.locator('#status')).toContainText('all MP3, all M4A, all OPUS or all WAV');
  expect(seen.violations).toEqual([]);
  expect(seen.requests.filter((r) => !/^(http:\/\/localhost[:/]|blob:|data:)/.test(r.url))).toEqual([]);
});

test('trims, splits and merges OPUS voice notes into files the browser can play', async ({ page }) => {
  const { parseAudio, write } = await import('../src/engine/audio');
  const seconds = (bytes: Uint8Array) => parseAudio(new Uint8Array(bytes)).duration;
  // The browser's own decoder: how long the file really plays, and that it isn't silence.
  const decode = (bytes: Uint8Array) =>
    page.evaluate(async (list) => {
      const buffer = await new OfflineAudioContext(1, 1, 48000).decodeAudioData(new Uint8Array(list).buffer);
      return { seconds: buffer.duration, peak: buffer.getChannelData(0).reduce((max, v) => Math.max(max, Math.abs(v)), 0) };
    }, [...bytes]);
  const seen = watch(page);

  await page.goto('/split-audio/');
  await page.locator('#file-input').setInputFiles(file('tone.opus'));
  await expect(page.locator('#file-list')).toContainText('0:06');
  await page.getByLabel('Start', { exact: true }).fill('1');
  await page.getByLabel('Start', { exact: true }).press('Enter');
  await page.getByLabel('End', { exact: true }).fill('0:04.0');
  await page.getByLabel('End', { exact: true }).press('Enter');
  await page.getByRole('button', { name: 'Save audio' }).click();
  await expect(page.locator('#status')).toContainText('1 file · 0:03');
  const trimmed = await downloadBytes(page);
  expect(trimmed.name).toBe('tone-trimmed.opus');
  expect(seconds(trimmed.bytes)).toBeCloseTo(3, 1);
  const played = await decode(trimmed.bytes);
  expect(played.seconds).toBeCloseTo(3, 1);
  expect(played.peak).toBeGreaterThan(0.05);

  await page.getByRole('tab', { name: 'Split into parts' }).click();
  await page.getByRole('button', { name: 'Save audio' }).click();
  await expect(page.locator('.au-result audio')).toHaveCount(2);
  const parts = Object.values(unzipSync(new Uint8Array((await downloadBytes(page)).bytes)));
  const lengths = await Promise.all(parts.map(async (part) => (await decode(part)).seconds));
  expect(lengths[0] + lengths[1]).toBeCloseTo(6, 1);

  await page.goto('/merge-audio/');
  await page.locator('#file-input').setInputFiles([file('tone.opus'), file('tone.opus')]);
  await page.getByRole('button', { name: 'Merge audio' }).click();
  await expect(page.locator('#status')).toContainText('2 files · 0:12');
  const merged = await downloadBytes(page);
  expect(merged.name).toBe('tone-merged.opus');
  expect(seconds(merged.bytes)).toBeCloseTo(12, 1);
  expect((await decode(merged.bytes)).seconds).toBeCloseTo(12, 1);

  const stereo = parseAudio(new Uint8Array(readFileSync(file('tone.opus'))));
  stereo.opus!.head[9] = 2;
  const buffer = Buffer.from(await write([{ track: stereo, frames: stereo.frames }]).arrayBuffer());
  await page.goto('/merge-audio/');
  await page.locator('#file-input').setInputFiles([
    { name: 'mono.opus', mimeType: 'audio/ogg', buffer: readFileSync(file('tone.opus')) },
    { name: 'stereo.opus', mimeType: 'audio/ogg', buffer },
  ]);
  await page.getByRole('button', { name: 'Merge audio' }).click();
  await expect(page.locator('#status')).toContainText('Some of these files are mono and others are stereo');
  expect(seen.violations).toEqual([]);
  expect(seen.requests.filter((r) => !/^(http:\/\/localhost[:/]|blob:|data:)/.test(r.url))).toEqual([]);
});

test('trims, splits and merges WAV recordings into files the browser can play', async ({ page }) => {
  // The browser's own decoder, at the file's own rate, so every sample can be counted.
  const decode = (bytes: Uint8Array) =>
    page.evaluate(async (list) => {
      const buffer = await new OfflineAudioContext(1, 1, 16000).decodeAudioData(new Uint8Array(list).buffer);
      return { samples: buffer.length, peak: buffer.getChannelData(0).reduce((max, v) => Math.max(max, Math.abs(v)), 0) };
    }, [...bytes]);
  const seen = watch(page);

  await page.goto('/split-audio/');
  await page.locator('#file-input').setInputFiles(file('speech.wav'));
  await expect(page.locator('#file-list')).toContainText('0:11');
  await page.getByLabel('Start', { exact: true }).fill('1');
  await page.getByLabel('Start', { exact: true }).press('Enter');
  await page.getByLabel('End', { exact: true }).fill('0:04.0');
  await page.getByLabel('End', { exact: true }).press('Enter');
  await page.getByRole('button', { name: 'Save audio' }).click();
  await expect(page.locator('#status')).toContainText('1 file · 0:03');
  const trimmed = await downloadBytes(page);
  expect(trimmed.name).toBe('speech-trimmed.wav');
  const played = await decode(trimmed.bytes);
  expect(played.samples).toBe(3 * 16000);
  expect(played.peak).toBeGreaterThan(0.05);

  await page.getByRole('tab', { name: 'Split into parts' }).click();
  await page.getByRole('button', { name: 'Save audio' }).click();
  await expect(page.locator('.au-result audio')).toHaveCount(2);
  const parts = Object.entries(unzipSync(new Uint8Array((await downloadBytes(page)).bytes)));
  const lengths = await Promise.all(parts.map(async ([, part]) => (await decode(part)).samples));
  expect(lengths[0] + lengths[1]).toBe(11 * 16000);

  // Merging the parts gives back the recording.
  await page.goto('/merge-audio/');
  await page.locator('#file-input').setInputFiles(parts.map(([name, part]) => ({ name, mimeType: 'audio/wav', buffer: Buffer.from(part) })));
  await page.getByRole('button', { name: 'Merge audio' }).click();
  await expect(page.locator('#status')).toContainText('2 files · 0:11');
  const merged = await downloadBytes(page);
  expect(merged.name).toBe('speech-part-01-merged.wav');
  expect(Buffer.compare(merged.bytes, readFileSync(file('speech.wav')))).toBe(0);
  expect(seen.violations).toEqual([]);
  expect(seen.requests.filter((r) => !/^(http:\/\/localhost[:/]|blob:|data:)/.test(r.url))).toEqual([]);
});

test('prepares Word and Markdown documents for Save as PDF without running their scripts', async ({ page }) => {
  const seen = watch(page);
  await page.goto('/word-to-pdf/');
  await page.locator('#file-input').setInputFiles(file('rich.docx'));
  await page.getByRole('button', { name: 'Convert to PDF' }).click();
  await expect(page.locator('#status')).toContainText('Save as PDF');
  await expect(page.locator('#download')).toHaveText('Save as PDF');
  expect(await page.locator('.print-frame').getAttribute('srcdoc')).toContain('<table');

  await page.goto('/markdown-to-pdf/');
  await page.locator('#file-input').setInputFiles(file('notes.md'));
  await page.getByRole('button', { name: 'Create PDF' }).click();
  const frame = page.frameLocator('.print-frame');
  await expect(frame.locator('h1')).toHaveText('Notes');
  await expect(frame.locator('strong')).toHaveText('bold');
  await expect(frame.locator('script')).toHaveCount(0);
  expect(seen.violations).toEqual([]);
});

test('prepares every Excel sheet for Save as PDF', async ({ page }) => {
  const seen = watch(page);
  await page.goto('/excel-to-pdf/');
  await page.locator('#file-input').setInputFiles(file('rich.xlsx'));
  await page.getByRole('button', { name: 'Convert to PDF' }).click();
  await expect(page.locator('#status')).toContainText('Save as PDF');
  const frame = page.frameLocator('.print-frame');
  await expect(frame.locator('.sheet h1')).toHaveText(['Data', 'Notes']);
  await expect(frame.locator('table')).toHaveCount(2);
  await expect(frame.locator('td').filter({ hasText: 'Alice' })).toHaveCount(1);
  expect(await page.locator('.print-frame').getAttribute('srcdoc')).toContain('break-before: page');
  expect(seen.violations).toEqual([]);
  expect(seen.requests.filter((r) => !/^(http:\/\/localhost[:/]|blob:|data:)/.test(r.url))).toEqual([]);
});

test('exports Word documents to Markdown and standalone HTML', async ({ page }) => {
  const seen = watch(page);
  await page.goto('/word-to-markdown/');
  await page.locator('#file-input').setInputFiles(file('rich.docx'));
  await page.getByRole('button', { name: 'Convert to Markdown' }).click();
  await expect(page.locator('#status')).toContainText('Done');
  const markdown = await downloadBytes(page);
  expect(markdown.name).toBe('rich.md');
  expect(markdown.bytes.toString('utf8')).toContain('# Rich document');
  expect(markdown.bytes.toString('utf8')).toContain('| Merged down | B1 |');

  await page.goto('/word-to-html/');
  await page.locator('#file-input').setInputFiles(file('rich.docx'));
  await page.getByRole('button', { name: 'Convert to HTML' }).click();
  await expect(page.locator('#status')).toContainText('Done');
  const html = await downloadBytes(page);
  expect(html.name).toBe('rich.html');
  expect(html.bytes.toString('utf8')).toContain('<!doctype html>');
  expect(html.bytes.toString('utf8')).toMatch(/<img src="data:image\/png;base64,/);
  expect(seen.violations).toEqual([]);
  expect(seen.requests.filter((r) => !/^(http:\/\/localhost[:/]|blob:|data:)/.test(r.url))).toEqual([]);
});

test('converts between Excel and CSV', async ({ page }) => {
  await page.goto('/csv-to-excel/');
  await page.locator('#file-input').setInputFiles(file('data.csv'));
  await page.getByRole('button', { name: 'Convert to Excel' }).click();
  await expect(page.locator('#status')).toContainText('Done');
  const xlsx = await downloadBytes(page);
  expect(xlsx.name).toBe('data.xlsx');

  await page.goto('/excel-to-csv/');
  await page.locator('#file-input').setInputFiles({ name: 'data.xlsx', mimeType: '', buffer: xlsx.bytes });
  await page.getByRole('button', { name: 'Convert to CSV' }).click();
  await expect(page.locator('#status')).toContainText('Done');
  const csv = await downloadBytes(page);
  expect(csv.name).toBe('data.csv');
  expect(csv.bytes.toString('utf8')).toContain('007,"Smith, Jane",12.5');
});

test('converts JSON to Excel and back, and points at broken JSON', async ({ page, baseURL }) => {
  const seen = watch(page);
  const records = [{ id: 1, name: 'Asha', address: { city: 'Pune' } }, { id: 2, name: 'Ben', active: true }];
  await page.goto('/json-to-excel/');
  await page.locator('#file-input').setInputFiles({ name: 'people.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(records)) });
  await page.getByRole('button', { name: 'Convert to Excel' }).click();
  await expect(page.locator('#status')).toContainText('Done');
  const xlsx = await downloadBytes(page);
  expect(xlsx.name).toBe('people.xlsx');

  await page.goto('/excel-to-json/');
  await expect(page.getByLabel('The first row has the column names')).toBeChecked();
  await page.locator('#file-input').setInputFiles({ name: 'people.xlsx', mimeType: '', buffer: xlsx.bytes });
  await page.getByRole('button', { name: 'Convert to JSON' }).click();
  await expect(page.locator('#status')).toContainText('Done');
  const json = await downloadBytes(page);
  expect(json.name).toBe('people.json');
  expect(JSON.parse(json.bytes.toString('utf8'))).toEqual([
    { id: 1, name: 'Asha', 'address.city': 'Pune', active: null },
    { id: 2, name: 'Ben', 'address.city': null, active: true },
  ]);

  await page.goto('/json-to-excel/');
  await page.locator('#file-input').setInputFiles({ name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from('[\n  {"a": 1},\n  {"b": 2,}\n]') });
  await page.getByRole('button', { name: 'Convert to Excel' }).click();
  await expect(page.locator('#status')).toContainText('line 3');
  expect(seen.violations).toEqual([]);
  expect(seen.requests.filter((r) => !r.url.startsWith(baseURL!) && !r.url.startsWith('blob:') && !r.url.startsWith('data:'))).toEqual([]);
});

test('draws Mermaid code as a PNG or SVG on the device, with a preview and plain errors', async ({ page, baseURL }) => {
  const seen = watch(page);
  await page.goto('/mermaid-to-image/');
  // The sample diagram means the page works before anything is chosen.
  await expect(page.getByRole('button', { name: 'Create image' })).toBeEnabled();
  await page.locator('textarea[name="code"]').fill('sequenceDiagram\n  Alice->>Bob: Hello\n  Bob-->>Alice: Hi');
  await page.getByRole('button', { name: 'Create image' }).click();
  await expect(page.locator('#status')).toContainText('Done — PNG');
  await expect(page.locator('.image-preview')).toBeVisible();
  const png = await downloadBytes(page);
  expect(png.name).toBe('diagram.png');
  expect(png.bytes.subarray(1, 4).toString()).toBe('PNG');
  const width = png.bytes.readUInt32BE(16);
  expect(width).toBeGreaterThan(400); // 2× by default

  await page.locator('select[name="format"]').selectOption('svg');
  await page.locator('input[name="transparent"]').check();
  await page.getByRole('button', { name: 'Create image' }).click();
  await expect(page.locator('#status')).toContainText('Done — SVG');
  const svg = (await downloadBytes(page)).bytes.toString('utf8');
  const root = /^<svg[^>]*>/.exec(svg)![0];
  expect(root).toMatch(/ width="\d+"/);
  expect(root).toMatch(/ height="\d+"/);
  expect(svg).toContain('Alice');
  expect(svg).not.toContain('<script');

  await page.locator('textarea[name="code"]').fill('flowchart TD\n  A -->');
  await page.getByRole('button', { name: 'Create image' }).click();
  await expect(page.locator('#status')).toContainText('The diagram code has a mistake: Parse error on line');
  await page.locator('textarea[name="code"]').fill('');
  await expect(page.getByRole('button', { name: 'Create image' })).toBeDisabled();

  // A .mmd file works too.
  await page.locator('#file-input').setInputFiles({ name: 'plan.mmd', mimeType: 'text/plain', buffer: Buffer.from('pie title Pets\n "Dogs" : 3\n "Cats" : 2') });
  await page.locator('select[name="format"]').selectOption('png');
  await page.getByRole('button', { name: 'Create image' }).click();
  await expect(page.locator('#status')).toContainText('Done — PNG');
  expect((await downloadBytes(page)).name).toBe('plan.png');
  expect(seen.violations).toEqual([]);
  expect(seen.requests.filter((r) => !r.url.startsWith(baseURL!) && !r.url.startsWith('blob:') && !r.url.startsWith('data:'))).toEqual([]);
});

test('Mermaid pages preselect their format and load examples with one click', async ({ page }) => {
  await page.goto('/mermaid-to-svg/');
  await expect(page.locator('select[name="format"]')).toHaveValue('svg');
  await expect(page.locator('.example')).toHaveCount(6);
  await page.locator('.example', { hasText: 'sequenceDiagram' }).getByRole('button', { name: 'Try this example' }).click();
  await expect(page.locator('textarea[name="code"]')).toHaveValue(/^sequenceDiagram/);
  await page.getByRole('button', { name: 'Create SVG' }).click();
  await expect(page.locator('#status')).toContainText('Done — SVG');
  expect((await downloadBytes(page)).name).toBe('diagram.svg');

  await page.goto('/mermaid-to-png/');
  await expect(page.locator('select[name="format"]')).toHaveValue('png');
  await page.goto('/excel-to-json/');
  await expect(page.locator('.example-table')).toContainText('Asha');
  await expect(page.locator('.example-pair pre')).toContainText('"Member": true');
});

test('edits PDF text in place and saves on the device', async ({ page, baseURL }) => {
  const seen = watch(page);
  await page.goto('/edit-pdf/');
  await page.locator('#file-input').setInputFiles(fixture('text-only'));
  const viewer = page.locator('#viewer');
  const undo = page.getByRole('button', { name: 'Undo' });
  // Undo while still typing reverts that edit, so only the next one is saved.
  await viewer.locator('.edit-hitbox').nth(1).click();
  await page.keyboard.type('Oops');
  await expect(undo).toBeEnabled();
  await undo.click();
  await expect(undo).toBeDisabled();
  await viewer.locator('.edit-hitbox').first().click();
  await page.keyboard.press('ControlOrMeta+A');
  await page.keyboard.type('Replaced text');
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: 'Save PDF' }).click();
  await expect(page.locator('#status')).toContainText('1 edit');
  const { name, bytes } = await downloadBytes(page);
  expect(name).toBe('text-only-edited.pdf');
  expect(bytes.subarray(0, 5).toString()).toBe('%PDF-');
  // The line itself was rewritten in the file, not covered up.
  expect((await pdfText(bytes))[0]).toContain('Replaced text');
  const origin = new URL(baseURL!).origin;
  for (const request of seen.requests) if (!request.url.startsWith('blob:')) expect(new URL(request.url).origin).toBe(origin);
  expect(seen.violations).toEqual([]);
});

test('fits the PDF editor page to a phone screen', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/edit-pdf/');
  await page.locator('#file-input').setInputFiles(fixture('chrome-text'));
  const scroll = page.locator('.edit-scroll');
  const sheet = page.locator('.edit-page').first();
  await expect(sheet.locator('canvas')).toBeVisible();
  const [box, area] = [await sheet.boundingBox(), await scroll.boundingBox()];
  // The whole page width is on screen, from its left edge.
  expect(box!.x).toBeGreaterThanOrEqual(area!.x);
  expect(box!.x + box!.width).toBeLessThanOrEqual(area!.x + area!.width);
  // Zoomed in, the left edge can still be scrolled to.
  for (let i = 0; i < 4; i++) await page.getByRole('button', { name: 'Zoom in' }).click();
  await scroll.evaluate((el) => (el.scrollLeft = 0));
  const zoomed = await sheet.boundingBox();
  expect(zoomed!.x).toBeGreaterThanOrEqual((await scroll.boundingBox())!.x);
});

test('keeps the PDF’s own font when the edited line can be rewritten in place', async ({ page }) => {
  const seen = watch(page);
  await page.goto('/edit-pdf/');
  await page.locator('#file-input').setInputFiles(fixture('chrome-text'));
  await page.getByRole('button', { name: 'Edit text: Billed to: Asha Verma, Pune' }).click();
  await page.keyboard.press('ControlOrMeta+A');
  await page.keyboard.type('Billed to: Pune Verma, Asha');
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: 'Save PDF' }).click();
  await expect(page.locator('#status')).toContainText('1 edit');
  const { bytes } = await downloadBytes(page);
  const [text] = await pdfText(bytes);
  expect(text).toContain('Billed to: Pune Verma, Asha');
  expect(text).not.toContain('Asha Verma, Pune');
  expect(text).toContain('Thank you for your business.');
  expect(seen.violations).toEqual([]);
});

/** A PNG of printed English text, drawn by the browser: a stand-in for a photo or scan. */
async function textImage(page: Page) {
  const dataUrl = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 900;
    canvas.height = 220;
    const context = canvas.getContext('2d')!;
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.fillStyle = '#000';
    context.font = '64px Arial, sans-serif';
    context.fillText('Private invoice total', 40, 130);
    return canvas.toDataURL('image/png');
  });
  return { name: 'scan.png', mimeType: 'image/png', buffer: Buffer.from(dataUrl.split(',')[1], 'base64') };
}

test('recognizes text in an image and lets you select it on the picture', async ({ page, baseURL }) => {
  test.setTimeout(120_000);
  const seen = watch(page);
  await page.goto('/image-to-text/');
  await page.locator('#file-input').setInputFiles(await textImage(page));
  await page.getByRole('button', { name: 'Recognize text' }).click();
  await expect(page.locator('#status')).toContainText('recognized', { timeout: 90_000 });
  await expect(page.locator('#viewer')).toContainText('invoice');
  // The overlay must match the picture's shape (900 × 220), and each word box must sit on its word.
  expect(await page.locator('.ocr-frame').evaluate((el) => (el as HTMLElement).style.aspectRatio)).toBe('900 / 220');
  const word = await page.locator('.ocr-word').first().boundingBox();
  const frame = await page.locator('.ocr-frame').boundingBox();
  expect(word!.x - frame!.x).toBeGreaterThan(10);
  expect(word!.width).toBeGreaterThan(20);
  const { name, bytes } = await downloadBytes(page);
  expect(name).toBe('scan.txt');
  expect(bytes.toString()).toMatch(/Private invoice total/i);
  // Clear English text: no warning that the result may be wrong.
  await expect(page.locator('#warnings li')).toHaveCount(0);

  // A photo without readable text gets a note saying the result may be wrong, and why.
  await page.locator('#file-input').setInputFiles(file('photo.png'));
  await page.getByRole('button', { name: 'Recognize text' }).click();
  await expect(page.locator('#status')).toContainText('recognized', { timeout: 90_000 });
  await expect(page.locator('#warnings')).toContainText('Some of this text may be wrong');
  const origin = new URL(baseURL!).origin;
  for (const request of seen.requests) if (!request.url.startsWith('blob:')) expect(new URL(request.url).origin).toBe(origin);
  expect(seen.violations).toEqual([]);
});

test('makes a scanned PDF searchable', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/jpg-to-pdf/');
  await page.locator('#file-input').setInputFiles(await textImage(page));
  await page.getByRole('button', { name: 'Create PDF' }).click();
  const scanned = await downloadBytes(page);

  await page.goto('/ocr-pdf/');
  await page.locator('#file-input').setInputFiles({ name: 'scan.pdf', mimeType: 'application/pdf', buffer: scanned.bytes });
  await page.getByRole('button', { name: 'Recognize text' }).click();
  await expect(page.locator('#status')).toContainText('1 recognized', { timeout: 90_000 });
  const ocr = await downloadBytes(page);
  expect(ocr.name).toBe('scan-ocr.pdf');

  await page.goto('/pdf-to-text/');
  await page.locator('#file-input').setInputFiles({ name: 'scan-ocr.pdf', mimeType: 'application/pdf', buffer: ocr.bytes });
  await page.getByRole('button', { name: 'Extract text' }).click();
  await expect(page.locator('#status')).toContainText('Done');
  expect((await downloadBytes(page)).bytes.toString()).toMatch(/invoice/i);
});

test('places an image stamp and nudges it with the keyboard', async ({ page }) => {
  await page.goto('/add-image-to-pdf/');
  await page.locator('#file-input').setInputFiles(fixture('mixed'));
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=', 'base64');
  await page.locator('.stamp input[type="file"]').setInputFiles({ name: 'seal.png', mimeType: 'image/png', buffer: png });
  await page.locator('.stamp-overlay').first().click({ position: { x: 60, y: 60 } });
  const box = page.locator('.stamp-box').first();
  await expect(box).toBeVisible();
  await box.focus();
  const left = () => box.evaluate((el) => (el as HTMLElement).style.left);
  const before = await left();
  await page.keyboard.press('ArrowRight');
  await expect.poll(left).not.toBe(before);
  const nudged = await left();
  await page.keyboard.press('Shift+ArrowRight');
  await expect.poll(left).not.toBe(nudged);
  await page.getByRole('button', { name: 'Add image' }).click();
  await expect(page.locator('#status')).toContainText('Stamp added to 1 page');
  const stamped = await PDFDocument.load((await downloadBytes(page)).bytes);
  expect(stamped.getPages()[0].node.Resources()!.lookup(PDFName.of('XObject'))).toBeTruthy();
});

test('drags, resizes and repeats an image stamp on every page', async ({ page }) => {
  await page.goto('/add-image-to-pdf/');
  await page.locator('#file-input').setInputFiles(fixture('mixed'));
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=', 'base64');
  await page.locator('.stamp input[type="file"]').setInputFiles({ name: 'seal.png', mimeType: 'image/png', buffer: png });
  await page.locator('.stamp-overlay').first().click({ position: { x: 100, y: 100 } });
  const box = page.locator('.stamp-box').first();
  await expect(box).toBeVisible();
  const drag = async (selector: string, by: number) => {
    const at = (await page.locator(selector).first().boundingBox())!;
    await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2);
    await page.mouse.down();
    await page.mouse.move(at.x + at.width / 2 + by, at.y + at.height / 2 + by, { steps: 4 });
    await page.mouse.up();
    return { before: at, after: (await box.boundingBox())! };
  };
  const moved = await drag('.stamp-box', 40);
  expect(moved.after.x - moved.before.x).toBeCloseTo(40, 0);
  expect(moved.after.width).toBeCloseTo(moved.before.width, 0);
  const resized = await drag('.stamp-handle', 30);
  expect(resized.after.x).toBeCloseTo(moved.after.x, 0);
  expect(resized.after.width - moved.after.width).toBeCloseTo(30, 0);
  await page.getByLabel('Apply to all pages').check();
  await expect(page.locator('.stamp-box')).toHaveCount(3);
  await page.getByRole('button', { name: 'Add image' }).click();
  await expect(page.locator('#status')).toContainText('Stamp added to 3 pages');
});

test('numbers and watermarks PDF pages, and converts between image formats', async ({ page }) => {
  await page.goto('/add-page-numbers-to-pdf/');
  await page.locator('#file-input').setInputFiles(fixture('mixed'));
  await page.locator('select[name="style"]').selectOption('page-of');
  await page.getByRole('button', { name: 'Add page numbers' }).click();
  await expect(page.locator('#status')).toContainText('3 pages numbered');
  expect((await downloadBytes(page)).name).toBe('mixed-numbered.pdf');

  await page.goto('/watermark-pdf/');
  await page.locator('#file-input').setInputFiles(fixture('mixed'));
  await page.locator('input[name="text"]').fill('DRAFT');
  await page.getByRole('button', { name: 'Add watermark' }).click();
  await expect(page.locator('#status')).toContainText('3 pages watermarked');

  // Any script works: text the standard PDF fonts can't show is drawn by the browser, never dropped.
  await page.locator('input[name="text"]').fill('गोपनीय CONFIDENTIAL');
  await page.getByRole('button', { name: 'Add watermark' }).click();
  await expect(page.locator('#status')).toContainText('3 pages watermarked');
  const stamped = await PDFDocument.load((await downloadBytes(page)).bytes);
  for (const p of stamped.getPages()) expect(p.node.Resources()!.lookup(PDFName.of('XObject'))).toBeTruthy();

  await page.goto('/pdf-to-png/');
  await page.locator('#file-input').setInputFiles(fixture('text-only'));
  await page.getByRole('button', { name: 'Convert to PNG' }).click();
  await expect(page.locator('#status')).toContainText('Done');
  expect((await downloadBytes(page)).name).toMatch(/\.(png|zip)$/);
  
  // The resolution select sets the image size: a 400 pt wide page is 400 px at 72 DPI, 834 at 150 and 1667 at 300.
  for (const [dpi, width] of [['72', 400], ['150', 834], ['300', 1667]] as const) {
    await page.goto('/pdf-to-png/');
    await expect(page.locator('select[name="dpi"]')).toHaveValue('150');
    await page.locator('#file-input').setInputFiles(fixture('blank'));
    await page.locator('select[name="dpi"]').selectOption(dpi);
    await page.getByRole('button', { name: 'Convert to PNG' }).click();
    await expect(page.locator('#status')).toContainText('Done — 1 image');
    const png = await downloadBytes(page);
    expect(png.name).toBe('blank.png');
    expect(png.bytes.readUInt32BE(16)).toBe(width);
  }

  await page.goto('/png-to-jpg/');
  await expect(page.locator('select[name="format"]')).toHaveCount(0);
  await page.locator('#file-input').setInputFiles(file('photo.png'));
  await page.getByRole('button', { name: 'Convert to JPG' }).click();
  await expect(page.locator('#status')).toContainText('Done');
  expect((await downloadBytes(page)).name).toMatch(/\.jpg$/);
});

test('asks for a GitHub star at the top, the bottom and after a download', async ({ page }) => {
  await page.goto('/');
  for (const star of [page.locator('.star-btn'), page.locator('.star-hero'), page.locator('.star-big')]) {
    await expect(star).toHaveAttribute('href', SITE.repo);
    await expect(star).toHaveAttribute('target', '_blank');
  }
  await page.goto('/merge-pdf/');
  await expect(page.locator('.star-nudge a')).toHaveAttribute('href', SITE.repo);
});

test('serves every language with hreflang links, a language menu and a one-time tip', async ({ page, request }) => {
  const other = SITE_LANGS.find((lang) => lang !== 'en');
  test.skip(!other, 'no translations yet');
  const html = await (await request.get(`/${other}/merge-pdf/`)).text();
  expect(html).toContain(`<html lang="${other}">`);
  expect(html).toContain(`<link rel="alternate" hreflang="en" href="${SITE.url}/merge-pdf/">`);
  expect(html).toContain(`<link rel="alternate" hreflang="x-default" href="${SITE.url}/merge-pdf/">`);
  expect(html).toContain('id="ui-strings"');

  await page.goto('/merge-pdf/');
  await expect(page.locator('#lang-tip')).toBeVisible();
  await page.locator('#lang-select').selectOption(`/${other}/merge-pdf/`);
  await expect(page).toHaveURL(new RegExp(`/${other}/merge-pdf/$`));
  await expect(page.locator('html')).toHaveAttribute('lang', other!);
  await expect(page.locator('#lang-tip')).toBeHidden(); // shown once only
  await expect(page.locator('.crumbs a').first()).toHaveAttribute('href', `/${other}/`);
});

test('remembers the chosen theme across pages', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/');
  await page.locator('#theme-toggle').click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.goto('/merge-pdf/');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
});

test('dragged cards spring back and do not open their link', async ({ page }) => {
  await page.goto('/');
  const card = page.locator('.tool-card').first();
  await card.scrollIntoViewIfNeeded();
  const box = (await card.boundingBox())!;
  await page.mouse.move(box.x + 30, box.y + 30);
  await page.mouse.down();
  await page.mouse.move(box.x + 160, box.y + 90, { steps: 8 });
  expect(await card.evaluate((el) => el.style.transform)).toContain('translate');
  await page.mouse.up();
  await expect(page).toHaveURL(/\/$/);
  await expect.poll(() => card.evaluate((el) => el.style.transform)).toBe('');
});

test('reorders merge files by dragging', async ({ page }) => {
  await page.goto('/merge-pdf/');
  await page.locator('#file-input').setInputFiles([fixture('form'), fixture('bookmarks'), fixture('links')]);
  await page.locator('#file-list li').nth(2).dragTo(page.locator('#file-list li').nth(0));
  await expect(page.locator('#file-list .file-name')).toHaveText(['links.pdf', 'form.pdf', 'bookmarks.pdf']);
});

test('ripples on background clicks only', async ({ page }) => {
  await page.goto('/');
  await page.mouse.click(8, 400);
  await expect(page.locator('.tap-ripple')).toHaveCount(1);
  await expect(page.locator('.tap-ripple')).toHaveCount(0);
});

test('each tool page names the open-source engines that tool runs on', async ({ request }) => {
  const engines = async (path: string) => [...(await (await request.get(path)).text()).matchAll(/<a href="[^"]+">([^<]+)<\/a>(?:, | &amp; |\.?<\/span>)/g)].map((m) => m[1]);
  expect(await engines('/merge-pdf/')).toEqual(expect.arrayContaining(['qpdf', 'pdf.js', 'pdf-lib']));
  expect(await engines('/remove-background/')).toEqual(expect.arrayContaining(['BiRefNet', 'ONNX Runtime']));
  expect(await engines('/remove-background/')).not.toContain('qpdf');
  expect(await engines('/audio-to-text/')).toEqual(expect.arrayContaining(['TinyASR', 'Mediabunny']));
  expect(await engines('/image-to-text/')).toContain('tesseract.js');
});

test('photo tools link to each other first, and tell search engines they are photo apps', async ({ request }) => {
  const html = await (await request.get('/remove-background/')).text();
  const more = html.slice(html.indexOf('id="more"'), html.indexOf('</section>', html.indexOf('id="more"')));
  expect(more.indexOf('href="/photo-editor/"')).toBeGreaterThan(-1);
  expect(more.indexOf('href="/photo-editor/"')).toBeLessThan(more.indexOf('href="/compress-image/"'));
  expect(more).not.toContain('href="/mermaid-to-png/"');
  expect(html).toContain('"applicationCategory":"MultimediaApplication"');
  expect(await (await request.get('/llms.txt')).text()).toContain('How do I remove the background from a photo without uploading it?');
});

test('the home showcase opens the panel pointed at or focused, and links to the page in the same language', async ({ page }) => {
  const seen = watch(page);
  await page.goto('/hi/');
  const panels = page.locator('.show > li');
  await expect(panels).toHaveCount(7);
  await expect(panels.first().getByRole('link')).toHaveAttribute('href', '/hi/remove-background/');
  await expect(panels.nth(1).getByRole('link')).toHaveAttribute('href', '/hi/drop/');
  await expect(panels.first()).toHaveClass(/\bon\b/);
  await panels.nth(4).hover();
  await expect(panels.nth(4)).toHaveClass(/\bon\b/);
  await expect(page.locator('.show > .on')).toHaveCount(1);
  await panels.nth(2).getByRole('link').focus();
  await expect(panels.nth(2)).toHaveClass(/\bon\b/);
  await expect(panels.nth(2).locator('.show-text')).toHaveCSS('opacity', '1');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(seen.violations).toEqual([]);
});

test('Remove Background starts with a result to play with and opens that photo in the tool', async ({ browser, baseURL }) => {
  test.setTimeout(300_000);
  const context = await browser.newContext({ ...devices['Pixel 7'], baseURL });
  const page = await context.newPage();
  await page.goto('/remove-background/');
  await page.getByRole('slider', { name: 'Before and after' }).fill('80');
  await expect(page.locator('.cut-stage .cut')).toHaveCSS('clip-path', 'inset(0px 0px 0px 80%)');
  await page.locator('.cut-colors').getByRole('radio', { name: 'Blue' }).check();
  await expect(page.locator('.cut-back')).toHaveCSS('background-color', 'rgb(30, 111, 217)');
  await page.getByRole('button', { name: 'Try it with this photo' }).click();
  await expect(page.locator('.bg-note')).toContainText('lighter model', { timeout: 200_000 });
  await expect(page.getByRole('button', { name: 'Download image' })).toBeEnabled();
  await context.close();
});

test('photo editor: removes the background, then saves it clear or on a colour', async ({ browser, baseURL }) => {
  test.setTimeout(300_000);
  const context = await browser.newContext({ ...devices['Pixel 7'], baseURL });
  const page = await context.newPage();
  await page.goto('/photo-editor/');
  await page.locator('#file-input').setInputFiles(await ballPhoto(page));
  await page.getByRole('tab', { name: 'Background' }).click();
  const remove = page.getByRole('button', { name: 'Remove background' });
  await remove.click();
  await expect(remove).toHaveAttribute('aria-pressed', 'true', { timeout: 200_000 });
  await expect(page.locator('select[name=format]')).toHaveValue('png');
  /** The colour of the corner and the middle of the saved picture. */
  const saved = async () => {
    await page.getByRole('button', { name: 'Download photo' }).click();
    await expect(page.locator('#status')).toContainText('600 × 400 px');
    const { bytes } = await downloadBytes(page);
    return page.evaluate(async (data) => {
      const bitmap = await createImageBitmap(new Blob([new Uint8Array(data)]));
      const c = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d')!;
      c.drawImage(bitmap, 0, 0);
      return { corner: [...c.getImageData(3, 3, 1, 1).data], middle: [...c.getImageData(bitmap.width / 2, bitmap.height / 2, 1, 1).data] };
    }, [...bytes]);
  };
  const clear = await saved();
  expect(clear.corner[3]).toBeLessThan(10);
  expect(clear.middle[3]).toBeGreaterThan(245);
  await page.locator('.pe-backs').getByRole('button', { name: 'White' }).click();
  const white = await saved();
  expect(white.corner).toEqual([255, 255, 255, 255]);
  expect(white.middle[3]).toBe(255);
  await context.close();
});

test('English “How to” headings read as sentences', async ({ request }) => {
  for (const [path, heading] of [
    ['/merge-pdf/', 'How to merge PDF'],
    ['/remove-background/', 'How to remove background'],
    ['/remove-word-metadata/', 'How to remove Word metadata'],
    ['/pdf-to-jpg/', 'How to convert PDF to JPG'],
    ['/whatsapp-sticker-maker/', 'How to use WhatsApp Sticker Maker'],
  ])
    expect(await (await request.get(path)).text()).toContain(`<h2 id="how">${heading}</h2>`);
});

for (const { path, tool } of PAGES) {
  test(`serves search-ready HTML at ${path}`, async ({ request }) => {
    const html = await (await request.get(path)).text();
    expect(html).toContain('<meta http-equiv="Content-Security-Policy"');
    expect(html).toMatch(/<title>[^<]{20,70}<\/title>/);
    expect(html).toMatch(/<meta name="description" content="[^"]{80,160}">/);
    expect(html).toContain(`<link rel="canonical" href="${SITE.url}${path}">`);
    expect(html.match(/<h1>/g)).toHaveLength(1);
    const ld = JSON.parse(/<script type="application\/ld\+json">(.*?)<\/script>/s.exec(html)![1]);
    expect(ld['@graph'].map((n: { '@type': string }) => n['@type'])).toContain('FAQPage');
    expect(html).toMatch(new RegExp(`<meta property="og:image" content="${SITE.url}/og(/[a-z]{2})?\\.png">`));
    if (tool) expect(html).toContain(`data-tool="${tool.op}"`);
  });
}

test('answers unknown links with a not-found page that search engines skip', async ({ request }) => {
  const html = await (await request.get('/404.html')).text();
  expect(html).toContain('<h1>Page not found</h1>');
  expect(html).toContain('<meta name="robots" content="noindex, follow">');
  expect(html).not.toContain('rel="canonical"');
  expect(html).toContain('href="/merge-pdf/"');
});

test('explains extra dropped files, lets any job be canceled and keeps qpdf chatter out of the console', async ({ page }) => {
  const logged: string[] = [];
  page.on('console', (m) => m.type() === 'error' && logged.push(m.text()));
  await page.goto('/compress-pdf/');
  const drop = await page.evaluateHandle(() => {
    const data = new DataTransfer();
    for (const name of ['a.pdf', 'b.pdf']) data.items.add(new File(['%PDF-1.4'], name, { type: 'application/pdf' }));
    return data;
  });
  await page.locator('#drop').dispatchEvent('drop', { dataTransfer: drop });
  await expect(page.locator('#status')).toHaveText('This tool works on one file at a time, so the first file was added.');
  await expect(page.locator('#file-list li')).toHaveCount(1);

  await page.goto('/ocr-pdf/');
  await page.locator('#file-input').setInputFiles(fixture('blank'));
  await page.getByRole('button', { name: 'Recognize text' }).click();
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.locator('#status')).toContainText('Canceled');
  await expect(page.getByRole('button', { name: 'Recognize text' })).toBeEnabled();

  await page.goto('/unlock-pdf/');
  await page.locator('#file-input').setInputFiles(fixture('user-password'));
  await page.getByRole('button', { name: 'Remove password' }).click();
  await page.locator('#password').fill('wrong');
  await page.keyboard.press('Enter');
  await expect(page.locator('#password-hint')).toContainText('2');
  expect(logged.filter((line) => line.includes('this.program'))).toEqual([]);
});

test('finds a tool from the home page search without anything leaving the page', async ({ page, baseURL }) => {
  const seen = watch(page);
  await page.goto('/');
  const search = page.getByRole('combobox', { name: 'Search tools' });
  const results = page.locator('#tool-results');
  // Ctrl+K and "/" jump to the search box from anywhere on the page.
  await page.keyboard.press('Control+k');
  await expect(search).toBeFocused();
  await search.blur();
  await page.keyboard.press('/');
  await expect(search).toBeFocused();
  await search.fill('pdf to word');
  await expect(results.getByRole('option').first()).toHaveText('PDF to Word');
  await search.press('ArrowDown');
  await expect(results.getByRole('option').nth(1)).toHaveAttribute('aria-selected', 'true');
  await search.press('ArrowUp');
  await search.press('Enter');
  await expect(page).toHaveURL(/\/pdf-to-word\/$/);

  await page.goto('/hi/');
  await page.locator('#tool-search').fill('ऑडियो');
  // Only audio tools come up, under their Hindi names.
  const hindi = JSON.parse(readFileSync(new URL('../src/i18n/hi.json', import.meta.url), 'utf8')) as { tools: Record<string, { name: string }> };
  const audioNames = TOOLS.filter((tool) => tool.format === 'audio').map((tool) => hindi.tools[tool.slug].name);
  await expect(results.getByRole('option').first()).toBeVisible();
  const found = await results.getByRole('option').allInnerTexts();
  expect(found.length).toBeGreaterThanOrEqual(2);
  for (const name of found) expect(audioNames, name).toContain(name.trim());
  await page.locator('#tool-search').fill('zzqx');
  await expect(results).toBeHidden();
  await expect(page.locator('#tool-search-status')).toBeVisible();
  await page.locator('#tool-search').press('Escape');
  await expect(page.locator('#tool-search')).toHaveValue('');

  // The format chips jump to their group.
  await page.goto('/');
  const audio = page.locator('#audio');
  // Where the group is once the page has stopped scrolling; passing through the screen doesn't count.
  const landed = async () => {
    const before = await audio.boundingBox();
    await page.waitForTimeout(250);
    const after = await audio.boundingBox();
    return !!after && after.y === before?.y && after.y >= 0 && after.y < page.viewportSize()!.height;
  };
  await page.locator('.formats-row a[href="#audio"]').click();
  await expect(page).toHaveURL(/#audio$/);
  await expect.poll(landed).toBe(true);
  // The same chip works again after another tab has hidden its group.
  await page.locator('.filter-tabs button[data-id="pdf"]').click();
  await expect(audio).toBeHidden();
  await page.locator('.formats-row a[href="#audio"]').click();
  await expect.poll(landed).toBe(true);
  expect(seen.violations).toEqual([]);
  expect(seen.requests.filter((r) => !r.url.startsWith(baseURL!) && !r.url.startsWith('data:'))).toEqual([]);
});

test('wraps long file names instead of widening the page on phones', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto('/merge-audio/');
  const long = 'Krish Theme Krishna Theme Shri Krishna Govinda Hare Murari Soulful Flute Cover by Kiran (Official Audio)';
  const mp3 = readFileSync(file('tone.mp3'));
  await page.locator('#file-input').setInputFiles([
    { name: `${long} part 1.mp3`, mimeType: 'audio/mpeg', buffer: mp3 },
    { name: `${long} part 2.mp3`, mimeType: 'audio/mpeg', buffer: mp3 },
  ]);
  await expect(page.locator('#file-list .file-name')).toHaveText([`${long} part 1.mp3`, `${long} part 2.mp3`]);
  // The list is drawn again once each track's length is read; measure after that.
  await expect(page.locator('#file-list li').first()).toContainText(/\d+:\d\d/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  const row = await page.locator('#file-list li').first().boundingBox();
  expect(row!.x + row!.width).toBeLessThanOrEqual(390);
});

test('publishes sitemap, robots.txt and llms.txt', async ({ request }) => {
  const licenses = await (await request.get('/third-party-licenses.txt')).text();
  for (const part of ['Apache License', 'pdf-lib (MIT)', 'fflate (MIT)', 'Independent JPEG Group', 'Open Font License']) expect(licenses).toContain(part);
  const sitemap = await (await request.get('/sitemap.xml')).text();
  // One check, not thousands: those took over 5 s on a slow machine and the server closed the idle connection.
  expect(PAGES.filter(({ path }) => !sitemap.includes(`<loc>${SITE.url}${path}</loc>`))).toEqual([]);
  expect(await (await request.get('/robots.txt')).text()).toContain(`Sitemap: ${SITE.url}/sitemap.xml`);
  const llms = await (await request.get('/llms.txt')).text();
  expect(llms).toContain('## Tools');
  expect(llms).toContain('## Listed on');
  // The "why" section sits right after the summary, and states the real tool and language counts.
  expect(llms.indexOf('## Why Fizzdoc')).toBeLessThan(llms.indexOf('## Tools'));
  expect(llms).toContain(`${TOOLS.length} tools for PDF, Word, Excel, PowerPoint, images, audio, JSON and Mermaid`);
  expect(llms).toContain(`In ${SITE_LANGS.length} languages`);
  expect(await (await request.get('/llms-full.txt')).text()).toContain('## Watermark PDF');
  expect(await (await request.get('/robots.txt')).text()).toContain('User-agent: *\nAllow: /');
  expect((await request.get('/og.png')).headers()['content-type']).toBe('image/png');
});

test('removes a picture’s background on the device, keeps its full size, and puts a new one behind', async ({ page }) => {
  test.setTimeout(240_000);
  const seen = watch(page);
  await page.emulateMedia({ reducedMotion: 'reduce' }); // no smooth scrolling while the test measures
  await page.goto('/remove-background/');
  expect(await page.evaluate(() => crossOriginIsolated)).toBe(true); // or the model runs on one core
  // A plain subject on a soft background, drawn here so the test needs no photo fixture.
  const photo = await page.evaluate(async () => {
    const canvas = new OffscreenCanvas(900, 600);
    const c = canvas.getContext('2d')!;
    const sky = c.createLinearGradient(0, 0, 0, 600);
    sky.addColorStop(0, '#dfe9f3');
    sky.addColorStop(1, '#f7f2e8');
    c.fillStyle = sky;
    c.fillRect(0, 0, 900, 600);
    c.fillStyle = '#c0392b';
    c.beginPath();
    c.arc(450, 300, 170, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = '#2c3e50';
    c.fillRect(420, 120, 60, 80);
    return [...new Uint8Array(await (await canvas.convertToBlob({ type: 'image/png' })).arrayBuffer())];
  });
  await page.locator('#file-input').setInputFiles({ name: 'ball.png', mimeType: 'image/png', buffer: Buffer.from(photo) });
  await expect(page.getByRole('button', { name: 'Blur' })).toBeVisible({ timeout: 200_000 });
  await expect(page.locator('.bg-busy')).toBeHidden();

  /** Alpha (or red, for JPG) at a few points of a downloaded picture, read back by the browser. */
  const sample = async (bytes: Buffer, type: string) =>
    page.evaluate(
      async ([data, mime]) => {
        const bitmap = await createImageBitmap(new Blob([new Uint8Array(data as number[])], { type: mime as string }));
        const c = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d')!;
        c.drawImage(bitmap, 0, 0);
        const at = (fx: number, fy: number) => [...c.getImageData(Math.floor(bitmap.width * fx), Math.floor(bitmap.height * fy), 1, 1).data];
        return { width: bitmap.width, height: bitmap.height, corner: at(0.02, 0.02), centre: at(0.5, 0.5), below: at(0.5, 0.95) };
      },
      [[...bytes], type],
    );

  // No background: a transparent PNG at the original size.
  await page.getByRole('button', { name: 'Download image' }).click();
  await expect(page.locator('#status')).toContainText('900 × 600 px');
  const clear = await downloadBytes(page);
  expect(clear.name).toBe('ball-no-bg.png');
  const png = await sample(clear.bytes, 'image/png');
  expect([png.width, png.height]).toEqual([900, 600]);
  expect(png.corner[3]).toBeLessThan(20);
  expect(png.centre).toEqual([192, 57, 43, 255]);

  // White behind, saved smaller: a JPG with white corners.
  await page.getByRole('button', { name: 'White' }).click();
  await page.getByRole('combobox', { name: 'Size' }).selectOption('600');
  await page.getByRole('button', { name: 'Download image' }).click();
  await expect(page.locator('#status')).toContainText('600 × 400 px');
  const white = await downloadBytes(page);
  expect(white.name).toBe('ball-new-bg.jpg');
  const jpg = await sample(white.bytes, 'image/jpeg');
  expect([jpg.width, jpg.height]).toEqual([600, 400]);
  for (const v of jpg.corner.slice(0, 3)) expect(v).toBeGreaterThan(245);

  // Touch up: erasing the middle makes it see-through, and Undo brings it back.
  await page.getByRole('button', { name: 'None' }).click();
  await page.getByRole('combobox', { name: 'Size' }).selectOption('900');
  await page.getByRole('button', { name: 'Erase' }).click();
  // The picture scrolls into view for the brush.
  await expect(page.locator('.bg-canvas')).toBeInViewport();
  // A ring the size of the brush stands in for the mouse pointer.
  await expect(page.locator('.bg-canvas')).toHaveCSS('cursor', 'none');
  const box = (await page.locator('.bg-canvas').boundingBox())!;
  await page.mouse.move(box.x + box.width / 2 - 10, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 10, box.y + box.height / 2, { steps: 4 });
  await page.mouse.up();
  await page.getByRole('button', { name: 'Download image' }).click();
  await expect(page.locator('#status')).toContainText('900 × 600 px');
  expect((await sample((await downloadBytes(page)).bytes, 'image/png')).centre[3]).toBeLessThan(20);
  await page.getByRole('button', { name: 'Undo' }).click();
  await page.getByRole('button', { name: 'Download image' }).click();
  await expect(page.locator('#status')).toContainText('900 × 600 px');
  expect((await sample((await downloadBytes(page)).bytes, 'image/png')).centre[3]).toBe(255);
  // Redo brings the erased spot back, and Undo takes it away again.
  await page.getByRole('button', { name: 'Redo' }).click();
  await page.getByRole('button', { name: 'Download image' }).click();
  await expect(page.locator('#status')).toContainText('900 × 600 px');
  expect((await sample((await downloadBytes(page)).bytes, 'image/png')).centre[3]).toBeLessThan(20);
  await page.getByRole('button', { name: 'Undo' }).click();
  await page.getByRole('button', { name: 'Erase' }).click();

  // Tap to remove: one tap on the ball takes the whole red area away; Undo brings it back.
  await page.getByRole('button', { name: 'Tap to remove' }).click();
  const shown = (await page.locator('.bg-canvas').boundingBox())!;
  await page.mouse.click(shown.x + shown.width / 2, shown.y + shown.height / 2);
  await page.getByRole('button', { name: 'Download image' }).click();
  await expect(page.locator('#status')).toContainText('900 × 600 px');
  const tapped = await sample((await downloadBytes(page)).bytes, 'image/png');
  expect(tapped.centre[3]).toBeLessThan(20);
  expect(tapped.below[3]).toBeLessThan(20);
  await page.getByRole('button', { name: 'Undo' }).click();
  await page.getByRole('button', { name: 'Tap to remove' }).click();

  // Square crop for online shops: a white square around the subject, the subject in the middle.
  await page.getByRole('button', { name: 'White' }).click();
  await page.getByRole('combobox', { name: 'Crop' }).selectOption('square');
  await page.getByRole('button', { name: 'Download image' }).click();
  await expect(page.locator('#status')).toContainText('Done');
  const square = await sample((await downloadBytes(page)).bytes, 'image/jpeg');
  expect(square.width).toBe(square.height);
  expect(square.width).toBeGreaterThan(360);
  expect(square.width).toBeLessThan(460);
  expect(square.centre[0]).toBeGreaterThan(150);
  expect(square.below.slice(0, 3).every((v) => v > 245)).toBe(true);

  // Shadow: the white just under the subject turns grey.
  await page.getByRole('button', { name: 'Shadow' }).click();
  await page.getByRole('button', { name: 'Download image' }).click();
  await expect(page.locator('#status')).toContainText('Done');
  expect((await sample((await downloadBytes(page)).bytes, 'image/jpeg')).below[0]).toBeLessThan(240);

  expect(seen.violations).toEqual([]);
  expect(seen.requests.filter((r) => !r.url.startsWith(page.url().split('/').slice(0, 3).join('/')) && !r.url.startsWith('blob:') && !r.url.startsWith('data:'))).toEqual([]);
});

test('makes a WhatsApp sticker: 512×512 WebP, clear background, outline, under 100 KB', async ({ page }) => {
  test.setTimeout(240_000);
  const seen = watch(page);
  await page.goto('/whatsapp-sticker-maker/');
  await page.locator('#file-input').setInputFiles(await ballPhoto(page));
  await expect(page.getByRole('button', { name: 'Outline' })).toHaveAttribute('aria-pressed', 'true', { timeout: 200_000 });
  await expect(page.getByRole('combobox', { name: 'Size' })).toBeHidden();
  // No website can add a sticker to WhatsApp, so the page shows WhatsApp's own steps instead of a share button.
  await expect(page.getByText('Add it to WhatsApp')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Save to Photos' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Download sticker' }).click();
  await expect(page.locator('#status')).toContainText('512 × 512 px');
  const sticker = await downloadBytes(page);
  expect(sticker.name).toBe('ball-sticker.webp');
  expect(sticker.bytes.length).toBeLessThanOrEqual(100 * 1024);
  const look = await page.evaluate(async (data) => {
    const bitmap = await createImageBitmap(new Blob([new Uint8Array(data)], { type: 'image/webp' }));
    const c = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d')!;
    c.drawImage(bitmap, 0, 0);
    const at = (x: number, y: number) => [...c.getImageData(x, y, 1, 1).data];
    // The white outline sits just outside the ball's left edge, half way down.
    let outline = false;
    for (let x = 0; x < bitmap.width / 2; x++) {
      const [r, g, b, a] = at(x, bitmap.height / 2);
      if (a > 200 && r > 230 && g > 230 && b > 230) outline = true;
    }
    return { size: [bitmap.width, bitmap.height], corner: at(2, 2)[3], centre: at(256, 256), outline };
  }, [...sticker.bytes]);
  expect(look.size).toEqual([512, 512]);
  expect(look.corner).toBeLessThan(20);
  expect(look.centre[3]).toBe(255);
  expect(look.outline).toBe(true);
  expect(seen.violations).toEqual([]);
});

test('sticker text and emoji: words in a fun font, dragged into place, and an emoji end up in the saved sticker', async ({ browser, baseURL }) => {
  test.setTimeout(240_000);
  const context = await browser.newContext({ baseURL });
  // The small background model keeps this test quick; the text works the same on both.
  await context.addInitScript(() => localStorage.setItem('fizzdoc-bg-crashed', String(Date.now())));
  const page = await context.newPage();
  await page.goto('/whatsapp-sticker-maker/');
  await page.locator('#file-input').setInputFiles(await ballPhoto(page));
  await expect(page.getByRole('button', { name: 'Outline' })).toHaveAttribute('aria-pressed', 'true', { timeout: 200_000 });

  await page.getByRole('button', { name: 'Add text' }).click();
  await page.getByRole('textbox', { name: 'Your text' }).fill('LOL');
  await page.getByRole('button', { name: 'BIG' }).click();
  await page.getByRole('button', { name: 'Yellow' }).click();
  await expect(page.getByRole('button', { name: 'BIG' })).toHaveAttribute('aria-pressed', 'true');
  // The new text sits low in the middle; drag it to the top-left corner, clear of the ball.
  const box = (await page.locator('.bg-canvas').boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.84);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.22, box.y + box.height * 0.13, { steps: 8 });
  await page.mouse.up();
  // An emoji lands in the top-right corner, with its own colours (no style or colour choices).
  await page.getByRole('group', { name: 'Add an emoji' }).getByRole('button', { name: '🔥' }).click();
  await expect(page.getByRole('group', { name: 'Font style' })).toBeHidden();

  await page.getByRole('button', { name: 'Download sticker' }).click();
  await expect(page.locator('#status')).toContainText('512 × 512 px');
  const sticker = await downloadBytes(page);
  expect(sticker.bytes.length).toBeLessThanOrEqual(100 * 1024);
  const found = await page.evaluate(async (data) => {
    const bitmap = await createImageBitmap(new Blob([new Uint8Array(data)], { type: 'image/webp' }));
    const c = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d')!;
    c.drawImage(bitmap, 0, 0);
    // Yellow letters where the text was dropped, in a corner the ball doesn't reach.
    const pixels = c.getImageData(40, 30, 150, 70).data;
    let yellow = 0;
    for (let i = 0; i < pixels.length; i += 4) if (pixels[i] > 220 && pixels[i + 1] > 180 && pixels[i + 2] < 90 && pixels[i + 3] > 200) yellow++;
    // The emoji, top right, also clear of the ball.
    const corner = c.getImageData(420, 55, 45, 40).data;
    let emoji = 0;
    for (let i = 3; i < corner.length; i += 4) if (corner[i] > 200) emoji++;
    return { size: [bitmap.width, bitmap.height], yellow, emoji };
  }, [...sticker.bytes]);
  expect(found.size).toEqual([512, 512]);
  expect(found.yellow).toBeGreaterThan(50);
  expect(found.emoji).toBeGreaterThan(200);
  await context.close();
});

test('sticker on iPhone: “Save to Photos” hands a 512×512 PNG to the share sheet', async ({ browser, baseURL }) => {
  test.setTimeout(240_000);
  const context = await browser.newContext({
    baseURL,
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
  });
  await context.addInitScript(() => {
    localStorage.setItem('fizzdoc-bg-crashed', String(Date.now()));
    // The share sheet, as Safari offers it: record what would be shared.
    Object.defineProperty(navigator, 'canShare', { value: () => true });
    Object.defineProperty(navigator, 'share', {
      value: async ({ files }: { files: File[] }) => {
        const bitmap = await createImageBitmap(files[0]);
        (window as unknown as { shared: unknown }).shared = { name: files[0].name, type: files[0].type, size: [bitmap.width, bitmap.height] };
      },
    });
  });
  const page = await context.newPage();
  await page.goto('/whatsapp-sticker-maker/');
  await page.locator('#file-input').setInputFiles(await ballPhoto(page));
  await page.getByRole('button', { name: 'Save to Photos' }).click({ timeout: 200_000 });
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { shared?: unknown }).shared))
    .toEqual({ name: 'ball-sticker.png', type: 'image/png', size: [512, 512] });
  await context.close();
});

test('photo editor: crops to a square, turns, applies a look and adds text, then saves at full size', async ({ page }) => {
  const seen = watch(page);
  await page.goto('/photo-editor/');
  // A 900 × 600 photo: red on the left half, blue on the right.
  const photo = await page.evaluate(async () => {
    const canvas = new OffscreenCanvas(900, 600);
    const c = canvas.getContext('2d')!;
    c.fillStyle = '#d02020';
    c.fillRect(0, 0, 450, 600);
    c.fillStyle = '#2040d0';
    c.fillRect(450, 0, 450, 600);
    return [...new Uint8Array(await (await canvas.convertToBlob({ type: 'image/png' })).arrayBuffer())];
  });
  await page.locator('#file-input').setInputFiles({ name: 'halves.png', mimeType: 'image/png', buffer: Buffer.from(photo) });
  // Looks is the first tab; arrow keys move between tabs.
  await expect(page.getByRole('tab', { name: 'Looks' })).toHaveAttribute('aria-selected', 'true');
  await page.getByRole('button', { name: 'B&W' }).click();
  await page.getByRole('tab', { name: 'Looks' }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('tab', { name: 'Crop and turn' })).toHaveAttribute('aria-selected', 'true');
  await page.getByRole('button', { name: 'Square' }).click();
  await expect(page.getByRole('button', { name: 'Square' })).toHaveAttribute('aria-pressed', 'true');
  // Flipped sideways the blue half is on the left; a quarter turn to the right then puts it on top.
  await page.getByRole('button', { name: 'Flip sideways' }).click();
  await page.getByRole('button', { name: 'Turn right' }).click();
  // Light: a sideways drag on the photo changes the chosen slider (brightness); the ruler says so.
  await page.getByRole('tab', { name: 'Light and colour' }).click();
  // The preview redraws on the next frame: wait until it is square before aiming at it.
  await expect.poll(() => page.locator('.bg-canvas').evaluate((c: HTMLCanvasElement) => c.width === c.height)).toBe(true);
  await page.locator('.bg-canvas').scrollIntoViewIfNeeded();
  const box = (await page.locator('.bg-canvas').boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.6, box.y + box.height * 0.5, { steps: 4 });
  await page.mouse.up();
  await expect(page.getByRole('slider', { name: 'Brightness' })).toHaveAttribute('aria-valuetext', '+20');
  await page.getByRole('button', { name: 'Reset' }).click();
  await expect(page.getByRole('slider', { name: 'Brightness' })).toHaveAttribute('aria-valuetext', '0');
  // Hold to compare.
  const compare = page.getByRole('button', { name: 'Hold to see the original' });
  await compare.dispatchEvent('pointerdown');
  await expect(compare).toHaveAttribute('aria-pressed', 'true');
  await compare.dispatchEvent('pointerup');
  await page.getByRole('tab', { name: 'Text' }).click();
  await page.getByRole('button', { name: 'Add text' }).click();
  await page.getByRole('combobox', { name: 'Save as' }).selectOption('png');
  await page.getByRole('button', { name: 'Download photo' }).click();
  await expect(page.locator('#status')).toContainText('600 × 600 px');
  const saved = await downloadBytes(page);
  expect(saved.name).toBe('halves-edited.png');
  const look = await page.evaluate(async (data) => {
    const bitmap = await createImageBitmap(new Blob([new Uint8Array(data)], { type: 'image/png' }));
    const c = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d')!;
    c.drawImage(bitmap, 0, 0);
    const at = (x: number, y: number) => [...c.getImageData(x, y, 1, 1).data];
    return { size: [bitmap.width, bitmap.height], top: at(300, 60), bottom: at(300, 300) };
  }, [...saved.bytes]);
  expect(look.size).toEqual([600, 600]);
  // Black and white: grey everywhere.
  for (const [r, g, b] of [look.top, look.bottom]) {
    expect(Math.abs(r - g)).toBeLessThan(3);
    expect(Math.abs(g - b)).toBeLessThan(3);
  }
  // Blue turns a darker grey than red, so blue on top means the turn went the way the button says.
  expect(look.bottom[0] - look.top[0]).toBeGreaterThan(5);
  expect(seen.violations).toEqual([]);
});

test('collage maker: four photos in a 2×2 grid, in list order, then reordered, saved at 1080 px', async ({ page }) => {
  const seen = watch(page);
  await page.goto('/collage-maker/');
  const solid = async (color: string) => {
    const bytes = await page.evaluate(async (fill) => {
      const canvas = new OffscreenCanvas(400, 300);
      const c = canvas.getContext('2d')!;
      c.fillStyle = fill;
      c.fillRect(0, 0, 400, 300);
      return [...new Uint8Array(await (await canvas.convertToBlob({ type: 'image/png' })).arrayBuffer())];
    }, color);
    return { name: `${color.slice(1)}.png`, mimeType: 'image/png', buffer: Buffer.from(bytes) };
  };
  await page.locator('#file-input').setInputFiles([await solid('#ff0000'), await solid('#00ff00'), await solid('#0000ff'), await solid('#ffff00')]);
  await expect(page.getByRole('tab', { name: 'Layout' })).toHaveAttribute('aria-selected', 'true');
  // Photo: a finger moves the picked photo (no page scroll), and each photo can be picked with a button too.
  await page.getByRole('tab', { name: 'Photo' }).click();
  await expect(page.locator('.bg-canvas')).toHaveCSS('touch-action', 'none');
  await page.getByRole('group', { name: 'Photo' }).getByRole('button', { name: '2. 00ff00.png' }).click();
  await expect(page.getByRole('button', { name: '2. 00ff00.png' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('tab', { name: 'Space' }).click();
  await page.getByRole('slider', { name: 'Gap' }).fill('0');
  await page.getByRole('combobox', { name: 'Save as' }).selectOption('png');
  const quadrants = async () => {
    await page.getByRole('button', { name: 'Download collage' }).click();
    await expect(page.locator('#status')).toContainText('1080 × 1080 px');
    const saved = await downloadBytes(page);
    expect(saved.name).toBe('collage.png');
    return page.evaluate(async (data) => {
      const bitmap = await createImageBitmap(new Blob([new Uint8Array(data)], { type: 'image/png' }));
      const c = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d')!;
      c.drawImage(bitmap, 0, 0);
      const at = (x: number, y: number) => [...c.getImageData(x, y, 1, 1).data.slice(0, 3)].map((v) => (v > 127 ? 1 : 0)).join('');
      return { size: [bitmap.width, bitmap.height], cells: [at(270, 270), at(810, 270), at(270, 810), at(810, 810)] };
    }, [...saved.bytes]);
  };
  const first = await quadrants();
  expect(first.size).toEqual([1080, 1080]);
  // Red, green, blue, yellow: in the order of the file list.
  expect(first.cells).toEqual(['100', '010', '001', '110']);
  // Moving the first photo down swaps the first two cells.
  await page.locator('#file-list li').first().getByRole('button', { name: 'Move down' }).click();
  await expect.poll(async () => (await quadrants()).cells).toEqual(['010', '100', '001', '110']);
  expect(seen.violations).toEqual([]);
});

test('the white and blur background pages open with that background picked', async ({ browser, baseURL }) => {
  test.setTimeout(300_000);
  const context = await browser.newContext({ baseURL });
  // The small background model keeps this quick; the backdrop works the same on both.
  await context.addInitScript(() => localStorage.setItem('fizzdoc-bg-crashed', String(Date.now())));
  const page = await context.newPage();
  for (const [path, picked] of [['/make-background-white/', 'White'], ['/blur-background/', 'Blur']]) {
    await page.goto(path);
    await page.locator('#file-input').setInputFiles(await ballPhoto(page));
    await expect(page.getByRole('button', { name: picked, exact: true })).toHaveAttribute('aria-pressed', 'true', { timeout: 200_000 });
  }
  await context.close();
});

test('phones use the small background model, so the big one never loads and the tab stays alive', async ({ browser, baseURL }) => {
  test.setTimeout(240_000);
  for (const phone of [true, false]) {
    // A phone, and a laptop where the big model crashed the tab once before.
    const context = await browser.newContext(phone ? { ...devices['Pixel 7'], baseURL } : { baseURL });
    if (!phone) await context.addInitScript(() => localStorage.setItem('fizzdoc-bg-crashed', String(Date.now())));
    const page = await context.newPage();
    const fetched: string[] = [];
    page.on('request', (request) => fetched.push(new URL(request.url()).pathname));
    await page.goto('/remove-background/');
    await page.locator('#file-input').setInputFiles(await ballPhoto(page));
    await expect(page.locator('.bg-note')).toContainText('lighter model', { timeout: 200_000 });
    expect(fetched.some((path) => path.startsWith('/bg/u2netp/'))).toBe(true);
    expect(fetched.filter((path) => path.startsWith('/bg/birefnet') || path.startsWith('/bg/ort/'))).toEqual([]);
    await page.getByRole('button', { name: 'Download image' }).click();
    await expect(page.locator('#status')).toContainText('600 × 400 px');
    await context.close();
  }
});

test('shares Fizzdoc: the phone’s share sheet, or links to the big networks and a copy button', async ({ browser }) => {
  const context = await browser.newContext({ permissions: ['clipboard-read', 'clipboard-write'] });
  const page = await context.newPage();
  await page.goto('/merge-pdf/');
  await page.getByRole('button', { name: 'Share Fizzdoc' }).click();
  const menu = page.locator('#share-pop');
  await expect(menu).toBeVisible();
  const whatsapp = menu.getByRole('link', { name: 'Share on WhatsApp' });
  await expect(whatsapp).toHaveAttribute('href', /^https:\/\/wa\.me\/\?text=Merge%20PDF.*fizzdoc\.com%2Fmerge-pdf%2F$/);
  await expect(menu.getByRole('link', { name: 'Share on LinkedIn' })).toHaveAttribute('href', 'https://www.linkedin.com/sharing/share-offsite/?url=https%3A%2F%2Ffizzdoc.com%2Fmerge-pdf%2F');
  await menu.getByRole('button', { name: 'Copy link' }).click();
  await expect(menu.getByRole('button', { name: 'Link copied' })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('https://fizzdoc.com/merge-pdf/');
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
  // The same links sit under the star call-out on every page.
  await expect(page.locator('.share-cta .share-link')).toHaveCount(8);
  await context.close();

  // On a phone the system share sheet opens instead of the menu.
  const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const mobile = await phone.newPage();
  await mobile.addInitScript(() => {
    Object.defineProperty(navigator, 'share', { value: async (data: ShareData) => ((window as unknown as { shared: ShareData }).shared = data) });
  });
  await mobile.goto('/hi/');
  await mobile.locator('#share-btn').tap();
  expect(await mobile.evaluate(() => (window as unknown as { shared: ShareData }).shared.url)).toBe('https://fizzdoc.com/hi/');
  await expect(mobile.locator('#share-pop')).toBeHidden();
  expect(await mobile.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  await phone.close();
});

test('opens any file on the page: PDF, Word, sheets, image, text, and says so for a kind it can’t show', async ({ page, baseURL }) => {
  const seen = watch(page);
  const dialogs: string[] = [];
  page.on('dialog', (dialog) => (dialogs.push(dialog.message()), void dialog.dismiss()));
  await page.goto('/view/');
  const viewer = page.locator('#viewer');
  const open = (name: string) => page.locator('#file-input').setInputFiles(file(name));
  // Nothing to run or download here: the file is the whole page.
  await expect(page.locator('#run')).toBeHidden();

  await open('bookmarks.pdf');
  await expect(viewer.locator('canvas.vw-page').first()).toHaveAttribute('width', /\d/);
  expect(await viewer.locator('canvas.vw-page').count()).toBeGreaterThan(1);

  // A converted document sits in a frame with scripts off and no access to the page.
  await open('report.docx');
  const frame = viewer.locator('iframe.vw-frame');
  await expect(frame).toHaveAttribute('sandbox', '');
  expect((await frame.getAttribute('srcdoc'))!.length).toBeGreaterThan(500);

  await open('notes.md');
  await expect(viewer.frameLocator('iframe.vw-frame').getByText('bold')).toBeVisible();

  await open('data.csv');
  await expect(viewer.getByRole('cell', { name: 'Smith, Jane' })).toBeVisible();
  await expect(viewer.getByRole('cell', { name: '007' })).toBeVisible(); // shown as written, not as a number

  await open('sheet.xlsx');
  await expect(viewer.locator('table.vw-table td').first()).toBeVisible();

  await open('photo.png');
  await expect(viewer.locator('img.vw-image')).toHaveJSProperty('complete', true);
  expect(await viewer.locator('img.vw-image').evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);

  await open('deck.pptx');
  await expect(viewer).toContainText('can’t be shown yet');

  // The script inside the Markdown file never ran, and nothing left the page.
  expect(dialogs).toEqual([]);
  const origin = new URL(baseURL!).origin;
  for (const request of seen.requests) {
    if (request.url.startsWith('blob:') || request.url.startsWith('about:')) continue;
    expect(new URL(request.url).origin, request.url).toBe(origin);
  }
  expect(seen.violations).toEqual([]);
});
