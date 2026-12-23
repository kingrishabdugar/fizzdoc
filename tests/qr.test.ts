import { describe, expect, it } from 'vitest';
import { DEFAULT_STYLE, contrast, payload, pdf, svg } from '../src/engine/qr';
import { linkWarnings, wifiFields } from '../src/tools/qr-scan';

describe('QR payloads', () => {
  it('adds https:// to a bare web address and keeps other schemes', () => {
    expect(payload('url', { url: 'fizzdoc.com' })).toBe('https://fizzdoc.com');
    expect(payload('url', { url: 'mailto:a@b.co' })).toBe('mailto:a@b.co');
    expect(payload('url', { url: '' })).toBe('');
  });

  it('escapes Wi-Fi names and passwords, and leaves the password out of open networks', () => {
    expect(payload('wifi', { ssid: 'Home;Net', password: 'a:b"c', security: 'WPA' })).toBe('WIFI:T:WPA;S:Home\\;Net;P:a\\:b\\"c;;');
    expect(payload('wifi', { ssid: 'Cafe', security: 'nopass', hidden: 'true' })).toBe('WIFI:T:nopass;S:Cafe;H:true;;');
  });

  it('builds a UPI link every UPI app reads', () => {
    expect(payload('upi', { pa: 'shop@okicici', pn: 'Ram & Sons', am: '250' })).toBe('upi://pay?pa=shop%40okicici&pn=Ram%20%26%20Sons&am=250&cu=INR');
  });

  it('makes WhatsApp, phone, SMS and email links', () => {
    expect(payload('whatsapp', { phone: '+91 98765-43210', message: 'Hi there' })).toBe('https://wa.me/919876543210?text=Hi%20there');
    expect(payload('phone', { phone: '+91 98765 43210' })).toBe('tel:+919876543210');
    expect(payload('sms', { phone: '12345', message: 'yes' })).toBe('SMSTO:12345:yes');
    expect(payload('email', { to: 'a@b.co', subject: 'Hello' })).toBe('mailto:a@b.co?subject=Hello');
  });

  it('writes a vCard and a calendar event', () => {
    const card = payload('vcard', { first: 'Asha', last: 'Rao', org: 'A, B', phone: '+91 1', email: 'a@b.co' });
    expect(card.split('\n')).toEqual(['BEGIN:VCARD', 'VERSION:3.0', 'N:Rao;Asha;;;', 'FN:Asha Rao', 'ORG:A\\, B', 'TEL;TYPE=CELL:+911', 'EMAIL:a@b.co', 'END:VCARD']);
    expect(payload('event', { summary: 'Launch', start: '2026-11-20T09:30' })).toBe('BEGIN:VEVENT\nSUMMARY:Launch\nDTSTART:20261120T093000\nEND:VEVENT');
  });

  it('makes location and crypto links', () => {
    expect(payload('location', { lat: '19.0760', lng: '72.8777' })).toBe('geo:19.076,72.8777');
    expect(payload('crypto', { coin: 'ethereum', wallet: '0xabc', amount: '0.1' })).toBe('ethereum:0xabc?amount=0.1');
  });

  it('writes a Nano link with the amount in raw (1 XNO = 10^30 raw)', () => {
    const nano = 'nano_3t6k35gi95xu6tergt6p69ck76ogmitsa8mnijtpxm9fkcm736xtoncuohr3';
    expect(payload('crypto', { coin: 'nano', wallet: ` ${nano} ` })).toBe(`nano:${nano}`);
    expect(payload('crypto', { coin: 'nano', wallet: nano, amount: '1' })).toBe(`nano:${nano}?amount=1${'0'.repeat(30)}`);
    expect(payload('crypto', { coin: 'nano', wallet: nano, amount: '0.1' })).toBe(`nano:${nano}?amount=1${'0'.repeat(29)}`);
    expect(payload('crypto', { coin: 'nano', wallet: nano, amount: '2.000001' })).toBe(`nano:${nano}?amount=2000001${'0'.repeat(24)}`);
    expect(payload('crypto', { coin: 'nano', wallet: nano, amount: 'abc' })).toBe(`nano:${nano}`);
  });
});

describe('QR drawing', () => {
  it('draws a self-contained SVG with the margin around the code', () => {
    const { svg: code, width, height } = svg('https://fizzdoc.com', DEFAULT_STYLE);
    // Version 2 is 25 modules; 4 modules of margin on each side.
    expect(width).toBe(25 + 8);
    expect(height).toBe(width);
    expect(code.startsWith('<svg xmlns="http://www.w3.org/2000/svg"')).toBe(true);
    expect(code.match(/<rect [^>]*stroke-width/g)).toHaveLength(3); // three corner eyes
  });

  it('adds a label under the code, a gradient and a logo when asked', () => {
    const { svg: code, height, width } = svg('hi', { ...DEFAULT_STYLE, frame: 'label', frameText: 'Pay <here>', gradient: 'radial', logo: 'data:image/png;base64,AA' });
    expect(height).toBeGreaterThan(width);
    expect(code).toContain('Pay &lt;here&gt;');
    expect(code).toContain('radialGradient');
    expect(code).toContain('<image href="data:image/png;base64,AA"');
  });

  it('measures contrast', () => {
    expect(contrast('#000000', '#ffffff')).toBeCloseTo(21);
    expect(contrast('#777777', '#888888')).toBeLessThan(1.5);
  });
});

describe('QR scanning', () => {
  it('reads Wi-Fi fields back, undoing the escapes the generator adds', () => {
    const code = payload('wifi', { ssid: 'Home;Net', password: 'a:b"c', security: 'WPA' });
    expect(wifiFields(code)).toEqual({ T: 'WPA', S: 'Home;Net', P: 'a:b"c' });
  });

  it('reads a hostile Wi-Fi code in linear time', () => {
    // Many "\\:" with no closing ";" used to make the pattern backtrack exponentially.
    const start = performance.now();
    expect(wifiFields(`WIFI:S:${'\\:'.repeat(5000)}`)).toEqual({});
    expect(performance.now() - start).toBeLessThan(200);
  });

  it('warns about links that may not go where they seem to', () => {
    expect(linkWarnings('https://fizzdoc.com/')).toEqual([]);
    expect(linkWarnings('http://xn--fizzdc-8va.com/')).toHaveLength(2); // not encrypted, look-alike letters
    expect(linkWarnings('https://paytm.com@203.0.113.9/login')).toHaveLength(2); // @ trick, bare number address
    expect(linkWarnings('https://bit.ly/abc')).toHaveLength(1);
  });
});

describe('vector PDF', () => {
  const url = 'https://fizzdoc.com';
  it('draws the code as shapes at the requested width, with the logo as the only image', async () => {
    const { PDFDict, PDFDocument, PDFName } = await import('pdf-lib');
    const images = async (bytes: Uint8Array) => {
      const page = (await PDFDocument.load(bytes)).getPage(0);
      const xobjects = page.node.Resources()?.lookupMaybe(PDFName.of('XObject'), PDFDict);
      return { size: [Math.round(page.getWidth()), Math.round(page.getHeight())], images: xobjects?.keys().length ?? 0 };
    };
    const plain = (await pdf(url, DEFAULT_STYLE, 200))!;
    expect(await images(plain)).toEqual({ size: [200, 200], images: 0 });
    expect(new TextDecoder().decode(plain)).not.toContain('/Subtype /Image');
    const framed = await images((await pdf(url, { ...DEFAULT_STYLE, frame: 'label', frameText: 'SCAN ME' }, 200))!);
    expect(framed.size[1]).toBeGreaterThan(200);
    const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
    expect((await images((await pdf(url, { ...DEFAULT_STYLE, logo: png }, 200))!)).images).toBe(1);
  });

  it('leaves what a PDF page cannot draw the same way to the image fallback', async () => {
    expect(await pdf(url, { ...DEFAULT_STYLE, gradient: 'linear' }, 200)).toBeNull();
    expect(await pdf(url, { ...DEFAULT_STYLE, image: 'data:image/jpeg;base64,' }, 200)).toBeNull();
    expect(await pdf(url, { ...DEFAULT_STYLE, frame: 'label', frameText: 'स्कैन करें' }, 200)).toBeNull();
  });
});
