import { describe, expect, it } from 'vitest';
import type { Ticket } from '../src/engine/p2p';
import { modem, packTicket, unpackTicket } from '../src/engine/sound';

const ticket = (role: 'o' | 'a', seed: number, candidates: string[]): Ticket => ({
  role,
  ufrag: 'aB3+',
  pwd: 'abcdefghijklmnopqrstuv/+',
  fingerprint: Uint8Array.from({ length: 32 }, (_, i) => (i * 37 + seed) & 255),
  candidates,
});
const offer = ticket('o', 1, []);
const answer = ticket('a', 90, ['0f9d3c1a-1b2c-4d3e-8f90-a1b2c3d4e5f6.local 54321', '192.168.1.7 80', '2001:db8::7 65535']);

describe('FizzDrop answer as sound', () => {
  it('packs into one sound and reads back the same, only on the device it answers', () => {
    const data = packTicket(answer, offer);
    expect(data.length).toBeLessThanOrEqual(110);
    expect(unpackTicket(data, offer)).toEqual({ ...answer, candidates: answer.candidates.slice(0, 2) });
    expect(unpackTicket(data, ticket('o', 2, []))).toBeUndefined();
    expect(unpackTicket(data)).toBeUndefined();
    const v6 = ticket('o', 3, ['2001:db8::7 65535']);
    expect(unpackTicket(packTicket(v6))).toEqual({ ...v6, candidates: ['2001:0db8:0000:0000:0000:0000:0000:0007 65535'] });
    expect(unpackTicket(packTicket(v6), offer)).toBeUndefined();
    expect(unpackTicket(data.slice(0, 60), offer)).toBeUndefined();
    expect(unpackTicket(Uint8Array.from([1, 2, 3]), offer)).toBeUndefined();
  });

  it('survives being played quietly in a noisy room', async () => {
    const data = packTicket(answer, offer);
    const samples = (await modem(48_000)).encode(data);
    expect(samples.length / 48_000).toBeLessThan(5); // quick enough to be fun
    const { decode } = await modem(48_000);
    const room = new Float32Array(samples.length + 48_000);
    let seed = 7;
    const noise = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * 0.05;
    for (let i = 0; i < room.length; i++) room[i] = (samples[i - 24_000] ?? 0) * 0.2 + noise();
    let heard: Uint8Array | undefined;
    for (let i = 0; i + 4096 <= room.length; i += 4096) heard = decode(room.slice(i, i + 4096)) ?? heard;
    expect(heard).toEqual(data);
  }, 20_000);
});
