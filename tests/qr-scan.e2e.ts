import { expect, test } from '@playwright/test';
import { makeCode } from './read-code';

const photo = (name: string, buffer: Buffer) => ({ name, mimeType: 'image/png', buffer });

test('reads a QR code and a barcode from photos, and offers the right action for each', async ({ page }) => {
  await page.goto('/qr-code-scanner/');
  const input = page.locator('.scan input[type=file]');
  const results = page.getByRole('list', { name: 'Codes found' });

  await input.setInputFiles(photo('wifi.png', await makeCode('WIFI:T:WPA;S:Home Net;P:secret;;', 'QRCode')));
  await expect(page.locator('.scan .status')).toHaveText('Found 1.');
  await expect(results).toContainText('Wi-Fi network: Home Net');
  await expect(results.getByRole('button', { name: 'Copy password' })).toBeVisible();

  await input.setInputFiles(photo('ean.png', await makeCode('5901234123457', 'EAN13')));
  await expect(results.locator('li').first()).toContainText('EAN-13');
  await expect(results.locator('li').first()).toContainText('5901234123457');

  await input.setInputFiles(photo('upi.png', await makeCode('upi://pay?pa=shop%40okicici&pn=Ram%20Stores&am=250&cu=INR', 'QRCode')));
  await expect(results.locator('li').first()).toContainText('Pay Ram Stores (shop@okicici) ₹250');
  await expect(results.getByRole('link', { name: 'Pay with a UPI app' })).toHaveAttribute('href', /^upi:\/\/pay/);

  await input.setInputFiles(photo('link.png', await makeCode('https://fizzdoc.com/', 'QRCode')));
  const open = results.getByRole('link', { name: 'Open' });
  await expect(open).toHaveAttribute('href', 'https://fizzdoc.com/');
  await expect(open).toHaveAttribute('rel', 'noopener noreferrer');
  await expect(results.locator('li')).toHaveCount(4);

  // Everything read in this visit, as a spreadsheet.
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download list (CSV)' }).click()]);
  expect(download.suggestedFilename()).toBe('scanned-codes.csv');
});

test('on a phone, the home page has a Scan QR button that opens the camera, already in view', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ baseURL, viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  // A stand-in camera: a plain canvas stream, so the test needs no real device or permission prompt.
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      const canvas = Object.assign(document.createElement('canvas'), { width: 640, height: 480 });
      canvas.getContext('2d')!.fillRect(0, 0, 640, 480);
      return canvas.captureStream();
    };
  });
  await page.goto('/');
  const scan = page.getByRole('link', { name: 'Scan QR', exact: true });
  await expect(scan).toBeInViewport();
  await expect(scan).toHaveAttribute('href', '/qr-code-scanner/#camera');
  await scan.click();
  await expect(page.getByLabel('Camera view')).toBeInViewport();
  await context.close();
});

test('a picture with no code says so', async ({ page }) => {
  await page.goto('/qr-code-scanner/');
  await page.locator('.scan input[type=file]').setInputFiles('tests/fixtures/photo.png');
  await expect(page.locator('.scan .status')).toHaveText('No code found. Try a sharper or closer photo.');
});

test('the camera says when it finds nothing, reads a small distant code, and flashes green', async ({ page }) => {
  test.setTimeout(60_000);
  await page.addInitScript(() => {
    const seen = Object.assign(document.createElement('canvas'), { width: 1920, height: 1080 });
    const paper = seen.getContext('2d')!;
    const picture = new Image();
    setInterval(() => {
      paper.fillStyle = '#ddd';
      paper.fillRect(0, 0, 1920, 1080);
      if (picture.width) paper.drawImage(picture, 930, 510, 60, 60); // far away: 60 of 1920 pixels
    }, 100);
    Object.assign(window, { show: (url: string) => void (picture.src = url) });
    navigator.mediaDevices.getUserMedia = async () => seen.captureStream(10);
  });
  await page.goto('/qr-code-scanner/#camera');
  await expect(page.locator('.scan .status')).toHaveText('No code found yet. Move closer, hold steady and fit the whole code in the picture.', { timeout: 15_000 });
  const code = (await makeCode('https://fizzdoc.com/', 'QRCode')).toString('base64');
  await page.evaluate((url) => (window as unknown as { show(url: string): void }).show(url), `data:image/png;base64,${code}`);
  await expect(page.locator('.scan .status')).toHaveText('Found 1.', { timeout: 15_000 });
  await expect(page.locator('.scan-stage')).toHaveClass(/scan-hit/);
  await expect(page.locator('.live-note')).toBeHidden();
  await expect(page.getByRole('list', { name: 'Codes found' })).toContainText('https://fizzdoc.com/');
});

test('knows a FizzDrop code and opens the transfer page with it, and explains passkey and reply codes', async ({ page, context }) => {
  // A real code from a second device that has started FizzDrop.
  const other = await context.newPage();
  await other.goto('/drop/');
  await other.getByRole('button', { name: 'Send from this device' }).click();
  const offer = (await other.locator('.drop-code-text').getAttribute('data-code'))!;

  await page.goto('/hi/qr-code-scanner/');
  const input = page.locator('.scan input[type=file]');
  // The link's own address doesn't matter: only the code is used, on this site.
  await input.setInputFiles(photo('drop.png', await makeCode(`https://example.com/drop/#j=${offer}`, 'QRCode')));
  await page.waitForURL(/\/hi\/drop\/$/);
  await expect(page.locator('.drop-app .button.primary')).toBeVisible(); // it asks first, and never connects by itself

  // The answer to that code belongs on the first device.
  await page.locator('.drop-app .button.primary').click();
  const answer = (await page.locator('.drop-code-text').getAttribute('data-code'))!;
  await page.goto('/qr-code-scanner/');
  await input.setInputFiles(photo('reply.png', await makeCode(answer, 'QRCode')));
  await expect(page.locator('.scan-result').first()).toContainText('Scan it with the device that started FizzDrop');

  await input.setInputFiles(photo('passkey.png', await makeCode('FIDO:/0123456789012345678901234567890123456789', 'QRCode')));
  const passkey = page.locator('.scan-result').first();
  await expect(passkey).toContainText('This is a passkey sign-in code.');
  await expect(passkey.getByRole('link', { name: 'Open' })).toHaveAttribute('href', /^FIDO:\/0123/);
});
