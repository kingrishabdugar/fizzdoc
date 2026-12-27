interface Ggwave {
  ProtocolId: Record<string, unknown>;
  getDefaultParameters(): { sampleRateInp: number; sampleRateOut: number };
  init(parameters: object): number;
  free(instance: number): void;
  disableLog(): void;
  /** The sound as 32-bit float samples, in memory the next call reuses. */
  encode(instance: number, data: Uint8Array, protocol: unknown, volume: number): Int8Array;
  /** The data heard, or nothing yet, in memory the next call reuses. */
  decode(instance: number, samples: Int8Array): Int8Array;
}
export default function factory(options?: { print?: (text: string) => void; printErr?: (text: string) => void }): Promise<Ggwave>;
