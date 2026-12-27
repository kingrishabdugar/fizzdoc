import { expect, test, type Browser } from '@playwright/test';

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

  // The second device opens the link from the QR code. A link never connects by itself, and the
  // code leaves the address bar as soon as the page reads it.
  await b.goto(`/drop/#j=${offer}`);
  await expect(b.getByText('Connect to the device that showed this FizzDrop code?')).toBeVisible();
  expect(new URL(b.url()).hash).toBe('');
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

// A drawing stands in for the first phone's camera, so the test controls what it "sees".
test('the first phone scans the answer by itself, with code and camera on one screen, and slow links get a tip', async ({ browser }) => {
  test.setTimeout(90_000);
  const context = await browser.newContext({ viewport: { width: 390, height: 664 } });
  const a = await context.newPage();
  const b = await context.newPage();
  await a.addInitScript(() => {
    const seen = Object.assign(document.createElement('canvas'), { width: 640, height: 640 });
    const paper = seen.getContext('2d')!;
    const picture = new Image();
    // Drawn again and again, because a canvas stream only sends a frame when something is painted.
    setInterval(() => {
      paper.fillStyle = '#fff';
      paper.fillRect(0, 0, 640, 640);
      if (picture.width) paper.drawImage(picture, 120, 120, 400, 400);
    }, 100);
    const opened: MediaStream[] = [];
    Object.assign(window, { show: (url: string) => void (picture.src = url), cameras: opened });
    navigator.mediaDevices.getUserMedia = async () => {
      opened.push(seen.captureStream(10));
      return opened.at(-1)!;
    };
  });
  // Time runs 200 times faster for the receiver, so even this fast link looks slow to it.
  await b.addInitScript(() => {
    const now = performance.now.bind(performance);
    performance.now = () => now() * 200;
  });
  const qrOf = (page: typeof a) => page.locator('.drop-qr').evaluate((canvas) => (canvas as HTMLCanvasElement).toDataURL());
  const look = (url: string) => a.evaluate((picture) => (window as unknown as { show(url: string): void }).show(picture), url);

  await a.goto('/drop/');
  await a.getByRole('button', { name: 'Send from this device' }).click();
  await expect(a.locator('.drop-camera')).toBeInViewport({ ratio: 1 });
  await expect(a.locator('.drop-qr')).toBeInViewport({ ratio: 1 });
  await expect(a.getByRole('button', { name: 'Scan their code' })).toBeHidden();

  // The wrong code (here its own) is pointed out, not taken as an answer.
  await look(await qrOf(a));
  await expect(a.locator('.live-note')).toHaveText('That’s a different code. Point the camera at the code on the other device.');
  await expect(a.locator('.drop-camera')).toBeVisible();

  await b.goto(`/drop/#j=${await a.locator('.drop-code-text').getAttribute('data-code')}`);
  await b.getByRole('button', { name: 'Connect' }).click();
  await expect(b.getByText('Now show this code to the first device.')).toBeInViewport();
  await look(await qrOf(b));
  await expect(a.locator('.drop-camera')).toHaveClass(/scan-hit/); // the green tick
  await a.getByRole('button', { name: 'Codes match' }).click({ timeout: 15_000 });
  await b.getByRole('button', { name: 'Codes match' }).click();
  expect(await a.evaluate(() => (window as unknown as { cameras: MediaStream[] }).cameras.every((s) => s.getTracks().every((track) => track.readyState === 'ended')))).toBe(true);

  await expect(a.locator('.drop-tip')).toBeHidden();
  await a.locator('input[type=file]').setInputFiles({ name: 'film.mp4', mimeType: 'video/mp4', buffer: Buffer.alloc(20_000_000) });
  await b.getByRole('button', { name: 'Accept' }).click();
  await expect(b.getByText('This connection is slow')).toBeVisible();
  await expect(a.getByText('This connection is slow')).toBeVisible();
  await context.close();
});

/** Two devices in one room: whatever one plays, the other one's microphone hears. Neither has a camera. */
async function room(browser: Browser) {
  const [a, b] = await Promise.all([browser.newContext(), browser.newContext()].map(async (c) => (await c).newPage()));
  const errors: string[] = [];
  for (const [page, other] of [[a, b], [b, a]]) {
    page.on('console', (m) => /Content Security Policy/i.test(m.text()) && errors.push(m.text()));
    await page.exposeFunction('carry', (rate: number, sound: string) =>
      other.evaluate(([r, s]) => (window as unknown as { hear(rate: number, sound: string): Promise<void> }).hear(r, s), [rate, sound] as const).catch(() => {}),
    );
    await page.addInitScript(() => {
      // Machines without speakers never move the audio clock, so everything plays into a silent output.
      const Real = window.AudioContext;
      window.AudioContext = class extends Real {
        constructor() {
          super({ sinkId: { type: 'none' } } as AudioContextOptions);
        }
      };
      const air = new AudioContext();
      const microphone = air.createMediaStreamDestination();
      navigator.mediaDevices.getUserMedia = async (wanted) => {
        if (wanted?.video) throw new Error('no camera');
        return microphone.stream.clone();
      };
      const start = AudioBufferSourceNode.prototype.start;
      Object.assign(window, {
        // One letter a sample: a list of numbers takes the test many seconds to carry over.
        hear: async (rate: number, sound: string) => {
          await air.resume();
          const samples = Float32Array.from(atob(sound), (letter) => letter.charCodeAt(0) / 127 - 1);
          const buffer = air.createBuffer(1, samples.length, rate);
          buffer.getChannelData(0).set(samples);
          const source = air.createBufferSource();
          source.buffer = buffer;
          source.connect(microphone);
          start.call(source);
        },
      });
      AudioBufferSourceNode.prototype.start = function (...when) {
        const sound = btoa(Array.from(this.buffer!.getChannelData(0), (v) => String.fromCharCode(Math.round((v + 1) * 127))).join(''));
        void (window as unknown as { carry(rate: number, sound: string): void }).carry(this.buffer!.sampleRate, sound);
        return start.apply(this, when);
      };
    });
    await page.goto('/drop/');
  }
  return { a, b, errors };
}

test('one scan is enough: the second device answers with a sound', async ({ browser }) => {
  test.setTimeout(90_000);
  const { a, b, errors } = await room(browser);
  await a.getByRole('button', { name: 'Send from this device' }).click();
  await expect(a.locator('.drop-stage')).toContainText('Also listening');
  const offer = await a.locator('.drop-code-text').getAttribute('data-code');
  await b.goto('about:blank');
  await b.goto(`/drop/#j=${offer}`);
  await b.getByRole('button', { name: 'Connect' }).click();
  await expect(b.locator('.drop-stage')).toContainText('Answering with a sound');
  await expect(a.locator('.drop-safety')).toBeVisible({ timeout: 40_000 });
  await expect(b.locator('.drop-safety')).toHaveText((await a.locator('.drop-safety').textContent())!);
  expect(errors).toEqual([]);
});

test('with Sound picked on both devices nothing has to be scanned', async ({ browser }) => {
  test.setTimeout(90_000);
  const { a, b, errors } = await room(browser);
  await b.getByRole('button', { name: 'Receive on this device' }).click();
  await b.getByRole('button', { name: 'Sound' }).click();
  await expect(b.locator('.drop-radar.hearing')).toBeVisible();
  await a.getByRole('button', { name: 'Send from this device' }).click();
  await a.getByRole('button', { name: 'Sound' }).click();
  await expect(a.locator('.drop-qr')).toHaveCount(0);
  await expect(a.locator('.drop-safety')).toBeVisible({ timeout: 60_000 });
  await expect(b.locator('.drop-safety')).toHaveText((await a.locator('.drop-safety').textContent())!);
  expect(errors).toEqual([]);
});
