/**
 * Brings quiet stretches (a far-off speaker, the weak side of a call) up to where the speech detector hears
 * them; loud ones stay as they are. `peaks` holds the loudest value of each `half` samples of `sound`. The gain
 * slides from one half to the next, starting from the last one of the block before.
 */
export function lift(sound: Float32Array, peaks: number[], half: number, last: number) {
  const gains = peaks.map((_, k) => Math.min(30, Math.max(1, 0.25 / Math.max(...peaks.slice(Math.max(0, k - 1), k + 2), 1e-6))));
  const lifted = sound.map((value, i) => {
    const k = Math.floor(i / half);
    const from = gains[k - 1] ?? last;
    return value * (from + (gains[k] - from) * Math.min(1, ((i % half) / half) * 8));
  });
  return { lifted, gain: gains.at(-1) ?? last };
}
