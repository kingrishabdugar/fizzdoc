// The waveform of the audio pages: quiet bars, the same bars lit up to --done (0 to 1), and a playhead.
// Only transforms move, so it stays smooth on small phones. Styles: "Sound" in style.css.

/** Bars that look like someone talking: syllables, with pauses between the words. */
export const TALK = Array.from({ length: 72 }, (_, i) => (i % 9 === 8 ? 0.06 : Math.min(1, Math.abs(Math.sin(i * 1.3) * 0.5 + Math.sin(i * 0.47) * 0.45) + 0.14)));

export function waveHtml(levels: number[]) {
  const bars = `<span class="wave-bars">${levels.map((level) => `<i style="--l:${level.toFixed(2)}"></i>`).join('')}</span>`;
  return `<span class="wave" aria-hidden="true">${bars}<span class="wave-lit">${bars}</span><span class="wave-head"></span></span>`;
}
