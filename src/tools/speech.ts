// The panel on the Audio to Text pages: what the recording sounds like, how long the work will take on
// this device, and the words as they are heard.
import './speech.css';
import { formatTime } from '../engine/audio';
import { speechThreads } from '../engine/cores';
import { packOf, SPEECH_LANGUAGES } from '../engine/speech-packs';
import { hear, joinWords, write, type CaptionFormat } from '../engine/transcribe';
import type { Word } from '../engine/transcribe-worker';
import { t, type UiKey } from '../i18n';

const BARS = 80;
/** Work longer than this gets a word of advice. */
const LONG = 10 * 60;
const SPEED = 'fizzdoc-speech-speed';

/**
 * Seconds of sound this device gets through in a second: what it managed last time with this language's
 * pack (some are three times slower than others; no language means the last run), or else a careful
 * guess from the little a browser tells (cores and memory; the engine doesn't use the graphics chip).
 */
const speedKey = (language: string) => (language ? `${SPEED}-${packOf(language)}` : SPEED);

function speed(language: string) {
  try {
    const known = Number(localStorage.getItem(speedKey(language)));
    if (known > 0) return known;
  } catch {
    // storage blocked: guess
  }
  const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 4;
  return (speechThreads() > 1 ? 6 : 3) * (memory < 4 ? 0.4 : memory < 8 ? 0.7 : 1);
}

/** "3 min" or "1 hr, 20 min" in the page's language, rounded the way people say it. */
export function sayTime(seconds: number) {
  const unit = (value: number, name: string) =>
    new Intl.NumberFormat(document.documentElement.lang, { style: 'unit', unit: name, unitDisplay: 'short' }).format(value);
  if (seconds < 55) return unit(Math.max(5, Math.ceil(seconds / 5) * 5), 'second');
  const minutes = Math.ceil(seconds / 60);
  if (minutes < 60) return unit(minutes, 'minute');
  return [unit(Math.floor(minutes / 60), 'hour'), ...(minutes % 60 ? [unit(minutes % 60, 'minute')] : [])].join(' ');
}

const label = (code: string) => SPEECH_LANGUAGES.find(([c]) => c === code)?.[1] ?? '';

async function lengthOf(file: File) {
  const { ALL_FORMATS, BlobSource, Input } = await import('mediabunny');
  const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
  try {
    return await (await input.getPrimaryAudioTrack())?.computeDuration();
  } catch {
    return undefined; // not readable here; the run says so plainly
  } finally {
    input.dispose();
  }
}

export async function openSpeech(file: File, host: HTMLElement) {
  host.innerHTML = `<section class="speech">
    <div class="speech-head"><strong></strong><span></span></div>
    <div class="speech-wave" aria-hidden="true">${'<i></i>'.repeat(BARS)}</div>
    <p class="speech-clock"></p>
    <p class="speech-live" dir="auto" hidden></p>
    <p class="speech-advice" hidden></p>
    <p class="speech-wrong" hidden></p>
  </section>`;
  const find = (name: string) => host.querySelector<HTMLElement>(name)!;
  const [state, left, wave, clock, live, advice, wrong] = ['strong', 'span', '.speech-wave', '.speech-clock', '.speech-live', '.speech-advice', '.speech-wrong'].map(find);
  const panel = find('.speech');
  state.textContent = t('sp.ready');
  advice.textContent = t('sp.long');
  wrong.textContent = t('sp.wrong');

  const showWork = (seconds: number | undefined, key: UiKey) => {
    left.textContent = seconds === undefined ? '' : t(key, { time: sayTime(seconds) });
    // Once the advice is up it stays, so the page doesn't jump as the estimate moves.
    if ((seconds ?? 0) > LONG) advice.hidden = false;
  };
  const open = new AbortController();
  const length = await lengthOf(file);
  if (length) {
    clock.textContent = formatTime(length, false);
    const select = document.querySelector<HTMLSelectElement>('select[name=language]');
    const estimate = () => panel.dataset.state !== 'busy' && showWork(length / speed(select?.value ?? ''), 'sp.about');
    estimate();
    select?.addEventListener('change', estimate, { signal: open.signal });
  }

  let heard: { language: string; words: Word[] } | undefined;
  let job: AbortController | undefined;

  return {
    async save(options: Record<string, string>, onProgress: (fraction: number) => void, say: (text: string) => void) {
      const language = options.language ?? '';
      const format = (options.format === 'srt' || options.format === 'vtt' ? options.format : 'txt') as CaptionFormat;
      // Another format of the same recording needs no second listen.
      if (heard?.language === language) return write(file, heard.words, format);

      job = new AbortController();
      const { signal } = job;
      panel.dataset.state = 'busy';
      state.textContent = t('app.working');
      left.textContent = '';
      wrong.hidden = true;
      wave.querySelectorAll('i').forEach((bar) => bar.removeAttribute('style'));
      // A phone that locks its screen stops the work, so keep it awake where the browser lets us.
      const awake = await navigator.wakeLock?.request('screen').catch(() => undefined);
      const levels = new Float32Array(BARS);
      let name = label(language);
      let spoken = language;
      let began = 0;
      try {
        const words = await hear(file, {
          language: language || null,
          signal,
          onSetup(loaded, total) {
            const size = { done: Math.round(loaded / 1e6), total: Math.round(total / 1e6) };
            state.textContent = name ? `${name} · ${size.done} / ${size.total} MB` : t('sp.finding');
            onProgress(loaded / total);
            say(t('app.setup', size));
          },
          onLanguage(code) {
            spoken = code;
            name = label(code);
            wrong.hidden = false;
          },
          onSound(at, total, loudness) {
            loudness.forEach((level, i) => {
              const bar = Math.min(BARS - 1, Math.floor(((at + i / 2) / total) * BARS));
              if (level <= levels[bar]) return;
              levels[bar] = level;
              (wave.children[bar] as HTMLElement).style.setProperty('--level', level.toFixed(2));
            });
          },
          onProgress(done, total, words, remaining) {
            began ||= performance.now();
            state.textContent = t('sp.listening', { language: name });
            clock.textContent = `${formatTime(done, false)} / ${formatTime(total, false)}`;
            onProgress(total ? done / total : 0);
            showWork(remaining, 'sp.left');
            live.hidden = !words.length;
            live.textContent = joinWords(words.slice(-40));
            const worked = (performance.now() - began) / 1000;
            if (worked > 5 && done > 20) {
              try {
                for (const key of [SPEED, speedKey(spoken)]) localStorage.setItem(key, (done / worked).toFixed(2));
              } catch {
                // storage blocked: guess again next time
              }
            }
          },
        });
        const output = write(file, words, format);
        heard = { language, words };
        state.textContent = name;
        return output;
      } catch (error) {
        state.textContent = t('sp.ready');
        throw error;
      } finally {
        panel.dataset.state = '';
        left.textContent = '';
        live.hidden = advice.hidden = true;
        void awake?.release();
      }
    },
    cancel: () => job?.abort(),
    destroy() {
      job?.abort();
      open.abort();
      host.replaceChildren();
    },
  };
}
