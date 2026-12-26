import { describe, expect, it } from 'vitest';
import { decodeTicket, encodeTicket, safetyCode, sdpFromTicket, ticketFromSdp, type Ticket } from '../src/engine/p2p';
import { codeFrom, isSlow, safeName } from '../src/tools/drop';
import { nextZoom } from '../src/tools/live-scan';

const fingerprint = Uint8Array.from({ length: 32 }, (_, i) => i * 7);
const ticket: Ticket = { role: 'o', ufrag: 'aB3+', pwd: 'abcdefghijklmnopqrstuv/1', fingerprint, candidates: ['3f2b9a1c-0000-4a4a-9b9b-123456789abc.local 54321', '192.168.1.5 50000'] };

describe('FizzDrop connection codes', () => {
  it('round-trips a ticket through a short QR-friendly code', () => {
    const code = encodeTicket(ticket);
    expect(code).toMatch(/^[\w-]+$/);
    expect(code.length).toBeLessThan(300);
    expect(decodeTicket(code)).toEqual(ticket);
  });

  it('rebuilds an SDP the browser can read, and reads its own tickets back', () => {
    const sdp = sdpFromTicket(ticket);
    expect(sdp).toContain('a=setup:actpass');
    expect(sdp).toContain('m=application 9 UDP/DTLS/SCTP webrtc-datachannel');
    expect(ticketFromSdp(sdp, 'o')).toEqual(ticket);
  });

  it('rejects anything that is not a valid code', () => {
    for (const bad of ['', 'hello', btoa('[1,"x"]'), encodeTicket({ ...ticket, ufrag: 'a b"<' }), encodeTicket({ ...ticket, candidates: ['evil host; rm -rf 1'] })])
      expect(() => decodeTicket(bad), bad).toThrow('BAD_CODE');
    const tooMany = encodeTicket({ ...ticket, candidates: Array(6).fill('h.local 1') }).replace(/./, (c) => c); // six is the most
    expect(() => decodeTicket(tooMany)).not.toThrow();
  });

  it('shows the same safety code on both devices, whatever the order', async () => {
    const other = fingerprint.map((b) => 255 - b);
    expect(await safetyCode(fingerprint, other)).toBe(await safetyCode(other, fingerprint));
    expect(await safetyCode(fingerprint, other)).toMatch(/^\d{3} \d{3} \d{3} \d{3}$/);
  });

  it('reads a code from a FizzDrop link or on its own, and cleans received file names', () => {
    expect(codeFrom('https://fizzdoc.com/drop/#j=abc_-1')).toBe('abc_-1');
    expect(codeFrom(' abc ')).toBe('abc');
    expect(safeName('../../etc/passwd')).toBe('_.._etc_passwd'.replace(/^\./, ''));
    expect(safeName('ok photo.jpg')).toBe('ok photo.jpg');
    expect(safeName('\u0000')).toBe('_');
    // Text-direction tricks that make 'invoice\u202Efdp.exe' look like a PDF are removed.
    expect(safeName('invoice\u202Efdp.exe')).toBe('invoicefdp.exe');
  });
});

describe('FizzDrop speed tip', () => {
  const MB = 1e6;
  it('shows only for a slow transfer that still has a while to go', () => {
    expect(isSlow(2 * MB, 50 * MB, 5000)).toBe(true); // 3 Mbps
    expect(isSlow(30 * MB, 50 * MB, 5000)).toBe(false); // 48 Mbps
    expect(isSlow(1 * MB, 50 * MB, 3000)).toBe(false); // too early to tell
    expect(isSlow(2 * MB, 2.5 * MB, 5000)).toBe(false); // nearly done
  });
});

describe('Automatic camera zoom', () => {
  it('steps in, then back out, and stays within what the camera can do', () => {
    expect([1, 2, 3, 4].map((step) => nextZoom(step, { min: 1, max: 8 }))).toEqual([2, 3, 1, 2]);
    expect([1, 2, 3].map((step) => nextZoom(step, { min: 0.5, max: 2.5 }))).toEqual([2, 2.5, 1]);
  });
});
