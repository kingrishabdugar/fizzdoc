import { expect, test } from '@playwright/test';

// Two pages in one browser stand in for two devices on the same network: the connection codes go
// across by paste instead of by camera, and a file and a message travel both ways with no server.
test('FizzDrop connects two devices directly and sends a file and text', async ({ browser }) => {
  const context = await browser.newContext({ permissions: ['clipboard-read', 'clipboard-write'] });
  const requests: string[] = [];
  context.on('request', (request) => requests.push(request.url()));
  const a = await context.newPage();
  const b = await context.newPage();

  await a.goto('/drop/');
  await a.getByRole('button', { name: 'Send from this device' }).click();
  const offer = await a.locator('.drop-code-text').getAttribute('data-code');
  expect(offer).toMatch(/^[\w-]{100,300}$/);

  // The second device opens the link from the QR code; the code leaves the address bar at once.
  await b.goto(`/drop/#j=${offer}`);
  // A link never connects by itself, and the code leaves the address bar at once.
  expect(new URL(b.url()).hash).toBe('');
  await expect(b.getByText('Connect to the device that showed this FizzDrop code?')).toBeVisible();
  await b.getByRole('button', { name: 'Connect' }).click();
  await expect(b.getByText('Now show this code to the first device.')).toBeVisible();
  const answer = await b.locator('.drop-code-text').getAttribute('data-code');

  await a.getByRole('textbox', { name: 'Or paste a code' }).fill(answer!);
  await a.getByRole('button', { name: 'Connect' }).click();
  // Both devices show the same 12-digit safety code; nothing can be sent until both confirm it.
  await expect(a.locator('.drop-safety')).toBeVisible({ timeout: 15_000 });
  await expect(b.locator('.drop-safety')).toBeVisible();
  const code = await a.locator('.drop-safety').textContent();
  expect(code).toMatch(/^\d{3} \d{3} \d{3} \d{3}$/);
  expect(await b.locator('.drop-safety').textContent()).toBe(code);
  await a.getByRole('button', { name: 'Codes match' }).click();
  await expect(a.getByText('Waiting for the other device to confirm the codes…')).toBeVisible();
  await b.getByRole('button', { name: 'Codes match' }).click();
  await expect(a.getByText('Connected.')).toBeVisible();
  await expect(b.getByText('Connected.')).toBeVisible();

  // A file from A to B, byte for byte.
  const bytes = Buffer.from(Array.from({ length: 300_000 }, (_, i) => i % 251));
  await a.locator('input[type=file]').setInputFiles({ name: 'report.pdf', mimeType: 'application/pdf', buffer: bytes });
  // The receiver accepts it first, then saves it.
  await b.getByRole('button', { name: 'Accept' }).click();
  const save = b.getByRole('link', { name: 'Save report.pdf' });
  await expect(save).toBeVisible();
  const [download] = await Promise.all([b.waitForEvent('download'), save.click()]);
  expect(download.suggestedFilename()).toBe('report.pdf');
  const received = await download.createReadStream().then(async (stream) => Buffer.concat(await stream.toArray()));
  expect(received.equals(bytes)).toBe(true);

  // Text from B to A, shown as text, never as HTML.
  await b.getByRole('textbox', { name: 'Type or paste text or a link to send' }).fill('<img src=x onerror=alert(1)> hello');
  await b.getByRole('button', { name: 'Send text' }).click();
  await expect(a.getByText('<img src=x onerror=alert(1)> hello')).toBeVisible();
  expect(await a.locator('.drop-list img').count()).toBe(0);

  // Nothing went to any server: every request is this site's own page or code.
  for (const url of requests) expect(new URL(url).origin === new URL(a.url()).origin || url.startsWith('blob:') || url.startsWith('data:'), url).toBe(true);
  await context.close();
});
