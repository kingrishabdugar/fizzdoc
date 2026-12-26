// FizzDrop's answer as sound: the second device plays it and the first one hears it, so there is no second scan.
// It holds the same things as the answer's QR code, packed into at most 140 bytes, the most one sound can carry.
import { type Ticket } from './p2p';

const KIND = 0xfd;
const MOST = 140;
const PROTOCOL = 'GGWAVE_PROTOCOL_AUDIBLE_FAST';

const bytesOf = (text: string) => [text.length, ...new TextEncoder().encode(text)];
const pairs = (hex: string) => hex.match(/../g)!.map((h) => parseInt(h, 16));

/** An address as bytes: 0 for a .local name, 1 for IPv4, 2 for IPv6. Undefined when it is something else. */
function packAddress(text: string): number[] | undefined {
  const [address, port] = text.split(' ');
  const end = [Number(port) >> 8, Number(port) & 255];
  const name = /^([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})\.local$/i.exec(address);
  if (name) return [0, ...pairs(name[1].replace(/-/g, '')), ...end];
  if (/^\d+(\.\d+){3}$/.test(address)) return [1, ...address.split('.').map(Number), ...end];
  if (!/^[0-9a-f:]+$/i.test(address) || !address.includes(':')) return undefined;
  const [head, tail] = address.split('::').map((part) => part.split(':').filter(Boolean));
  const groups = tail ? [...head, ...Array<string>(8 - head.length - tail.length).fill('0'), ...tail] : head;
  return groups.length === 8 ? [2, ...groups.flatMap((g) => pairs(g.padStart(4, '0'))), ...end] : undefined;
}

/** The answer to one offer. It starts with a piece of that offer's fingerprint, so only that device takes it. */
export function packAnswer(answer: Ticket, offer: Ticket): Uint8Array {
  const out = [KIND, ...offer.fingerprint.slice(0, 4), ...bytesOf(answer.ufrag), ...bytesOf(answer.pwd), ...answer.fingerprint];
  for (const candidate of answer.candidates) {
    const packed = packAddress(candidate);
    if (packed && out.length + packed.length <= MOST) out.push(...packed);
  }
  return Uint8Array.from(out);
}

/** Reads a heard answer; undefined when it is anything else or answers another device. decodeTicket checks the fields. */
export function unpackAnswer(data: Uint8Array, mine: Ticket): Ticket | undefined {
  if (data[0] !== KIND || mine.fingerprint.slice(0, 4).some((b, i) => b !== data[i + 1])) return undefined;
  let at = 5;
  const take = (n: number) => data.slice(at, (at += n));
  const text = () => new TextDecoder().decode(take(take(1)[0] ?? 0));
  const [ufrag, pwd, fingerprint] = [text(), text(), take(32)];
  const candidates: string[] = [];
  while (at < data.length) {
    const kind = take(1)[0];
    const address = take(kind === 1 ? 4 : 16);
    const [high, low] = take(2);
    if (low === undefined || kind > 2) return undefined;
    const hex = [...address].map((b) => b.toString(16).padStart(2, '0')).join('');
    const written =
      kind === 1 ? address.join('.') : kind === 2 ? hex.match(/.{4}/g)!.join(':') : `${hex.replace(/^(.{8})(.{4})(.{4})(.{4})/, '$1-$2-$3-$4-')}.local`;
    candidates.push(`${written} ${high * 256 + low}`);
  }
  return fingerprint.length === 32 ? { role: 'a', ufrag, pwd, fingerprint, candidates } : undefined;
}

/** Turns bytes into sound samples and back, at one sample rate. */
export async function modem(sampleRate: number) {
  const { default: factory } = await import('./ggwave.js');
  const wave = await factory({ print: () => {}, printErr: () => {} });
  wave.disableLog();
  const instance = wave.init({ ...wave.getDefaultParameters(), sampleRateInp: sampleRate, sampleRateOut: sampleRate });
  return {
    encode: (data: Uint8Array) => new Float32Array(new Int8Array(wave.encode(instance, data, wave.ProtocolId[PROTOCOL], 25)).buffer),
    /** Takes the next samples; returns the data once a whole message was heard. */
    decode(samples: Float32Array): Uint8Array | undefined {
      const heard = wave.decode(instance, new Int8Array(samples.slice().buffer));
      return heard.length ? Uint8Array.from(heard, (b) => b & 255) : undefined;
    },
  };
}

/** Plays the data up to `times` times, with a pause in between; returns a function that stops it. */
export async function play(context: AudioContext, data: Uint8Array, times = 4): Promise<() => void> {
  await context.resume();
  const samples = (await modem(context.sampleRate)).encode(data);
  const gap = context.sampleRate; // one second of silence, so the other side can tell two apart
  const buffer = context.createBuffer(1, samples.length + gap, context.sampleRate);
  buffer.getChannelData(0).set(samples);
  const source = context.createBufferSource();
  source.buffer = buffer;
  source.loop = true;
  source.connect(context.destination);
  source.start();
  source.stop(context.currentTime + buffer.duration * times);
  return () => source.stop();
}

/** Listens with the microphone until stopped. Rejects when there is none, or it isn't allowed. */
export async function listen(context: AudioContext, heard: (data: Uint8Array) => void): Promise<() => void> {
  // Phones clean up speech by removing steady tones, which is exactly what this sound is.
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
  const off = () => stream.getTracks().forEach((track) => track.stop());
  try {
    await context.resume();
    const { decode } = await modem(context.sampleRate);
    const source = context.createMediaStreamSource(stream);
    // ponytail: the old script node, one file and works everywhere; move to an audio worklet if it drops samples
    const node = context.createScriptProcessor(4096, 1, 1);
    node.onaudioprocess = (event) => {
      const data = decode(event.inputBuffer.getChannelData(0));
      if (data) heard(data);
    };
    source.connect(node);
    node.connect(context.destination); // some browsers only run it when connected; it outputs silence
    return () => {
      node.onaudioprocess = null;
      source.disconnect();
      node.disconnect();
      off();
    };
  } catch (error) {
    off();
    throw error;
  }
}
