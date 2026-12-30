// The stage on the Audio to Text pages: the recording's waveform and how long the work will take on this
// device, then the words as they are heard, then the text to play, read and click through.
import './speech.css';
import { formatTime } from '../engine/audio';
import { speechThreads } from '../engine/cores';
import { packOf, SPEECH_LANGUAGES } from '../engine/speech-packs';
import { cut, hear, write, type CaptionFormat } from '../engine/transcribe';
import type { Word } from '../engine/transcribe-worker';
import { t, type UiKey } from '../i18n';
import { waveHtml } from '../wave';

const BARS = 96;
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

/** The recording's length straight away, then its waveform from three short listens per bar, so a long file is as quick as a short one. */
async function preview(file: File, signal: AbortSignal, onLength: (seconds: number) => void) {
  const { ALL_FORMATS, AudioSampleSink, BlobSource, Input } = await import('mediabunny');
  const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
  const levels = new Array<number>(BARS).fill(0);
  try {
    const track = await input.getPrimaryAudioTrack();
    const length = await track?.computeDuration();
    if (!track || !length || signal.aborted) return;
    onLength(length);
    const spots = Array.from({ length: BARS * 3 }, (_, i) => ((i + 0.5) / BARS / 3) * length);
    let spot = 0;
    for await (const sample of new AudioSampleSink(track).samplesAtTimestamps(spots)) {
      const bar = Math.floor(spot++ / 3);
      if (sample) {
        const sound = new Float32Array(sample.numberOfFrames);
        sample.copyTo(sound, { planeIndex: 0, format: 'f32-planar' });
        sample.close();
        levels[bar] = Math.max(levels[bar], Math.sqrt(sound.reduce((sum, value) => sum + value * value, 0) / sound.length));
      }
      if (signal.aborted) return;
    }
    const top = Math.max(...levels);
    return top > 0 ? levels.map((level) => Math.sqrt(level / top)) /* so a quiet speaker shows too */ : undefined;
  } catch {
    return undefined; // this browser can't decode it here: the bars fill in as it is transcribed
  } finally {
    input.dispose();
  }
}

export async function openSpeech(file: File, host: HTMLElement) {
  host.innerHTML = `<section class="speech" data-state="ready">
    <div class="speech-head"><strong></strong><div class="speech-facts"><span></span><span></span><span></span></div></div>
    <div class="speech-player">
      <button type="button" class="speech-play" hidden><svg class="play-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg><svg class="pause-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5h4v14H7zM13 5h4v14h-4z"/></svg></button>
      <div class="speech-wave"><input class="speech-seek" type="range" min="0" step="0.1" value="0" hidden>${waveHtml(new Array<number>(BARS).fill(0))}</div>
    </div>
    <div class="speech-setup" hidden><p></p><span class="waiting"><i></i></span></div>
    <div class="heard" hidden></div>
    <p class="speech-tip" hidden></p>
    <p class="speech-tip" hidden></p>
  </section>`;
  const find = <T extends HTMLElement = HTMLElement>(name: string) => host.querySelector<T>(name)!;
  const panel = find('.speech');
  const state = find('.speech-head strong');
  const [clock, spokenLabel, left] = host.querySelectorAll<HTMLElement>('.speech-facts span');
  const wave = find('.wave');
  const play = find<HTMLButtonElement>('.speech-play');
  const seek = find<HTMLInputElement>('.speech-seek');
  const setup = find('.speech-setup');
  const heard = find('.heard');
  const [advice, wrong] = host.querySelectorAll<HTMLElement>('.speech-tip');
  const rows = [...wave.querySelectorAll('.wave-bars')].map((row) => [...row.children] as HTMLElement[]);
  rows.forEach((row) => row.forEach((bar, i) => bar.style.setProperty('--i', String(i))));
  const setLevel = (bar: number, level: number) => rows.forEach((row) => row[bar].style.setProperty('--l', level.toFixed(2)));
  const fill = (at: number) => wave.style.setProperty('--done', at.toFixed(4));
  advice.textContent = t('sp.long');
  wrong.textContent = t('sp.wrong');
  seek.setAttribute('aria-label', t('au.position'));

  const open = new AbortController(); // until the file changes
  const sampling = new AbortController(); // until the work starts
  const select = document.querySelector<HTMLSelectElement>('select[name=language]');
  let length = 0;
  let sampled = false;
  const showWork = (seconds: number | undefined, key: UiKey) => {
    left.textContent = seconds === undefined ? '' : t(key, { time: sayTime(seconds) });
    // Once the advice is up it stays, so the page doesn't jump as the estimate moves.
    if ((seconds ?? 0) > LONG) advice.hidden = false;
  };

  function toReady() {
    audio?.pause();
    panel.dataset.state = 'ready';
    state.textContent = t('sp.ready');
    spokenLabel.textContent = select?.selectedOptions[0].textContent ?? '';
    play.hidden = seek.hidden = heard.hidden = setup.hidden = wrong.hidden = true;
    fill(0);
    if (!length) return;
    clock.textContent = formatTime(length, false);
    showWork(length / speed(select?.value ?? ''), 'sp.about');
  }

  // Playing the recording back, with the word being said marked in the text.
  let audio: HTMLAudioElement | undefined;
  let words: Word[] = [];
  let marked: Element | undefined;
  const follow = () => {
    if (!audio || panel.dataset.state !== 'done') return;
    const at = audio.currentTime;
    fill(length ? at / length : 0);
    seek.value = String(at);
    seek.setAttribute('aria-valuetext', formatTime(at, false));
    clock.textContent = `${formatTime(at, false)} / ${formatTime(length, false)}`;
    const word = heard.children[words.findLastIndex(({ start }) => start <= at)] as HTMLElement | undefined;
    if (word !== marked) {
      marked?.classList.remove('now');
      word?.classList.add('now');
      marked = word;
      if (word && (word.offsetTop < heard.scrollTop || word.offsetTop + word.offsetHeight > heard.scrollTop + heard.clientHeight)) heard.scrollTo({ top: word.offsetTop - heard.clientHeight / 3 });
    }
    if (!audio.paused) requestAnimationFrame(follow);
  };
  const go = (seconds: number) => {
    if (!audio) return;
    audio.currentTime = seconds;
    follow();
  };
  const showPlaying = () => {
    play.setAttribute('aria-pressed', String(!audio!.paused));
    play.setAttribute('aria-label', t(audio!.paused ? 'au.play' : 'au.pause'));
    follow();
  };
  play.onclick = () => void (audio?.paused ? audio.play().catch(() => {}) : audio?.pause());
  seek.oninput = () => go(Number(seek.value));
  heard.onclick = (event) => {
    const word = words[[...heard.children].indexOf(event.target as Element)];
    if (!word || panel.dataset.state !== 'done') return;
    go(word.start);
    void audio?.play().catch(() => {});
  };

  /** The whole text on the paper, each word a place in the recording. */
  function toDone(all: Word[], name: string) {
    words = all.flatMap(cut);
    marked = undefined;
    let text = '';
    heard.replaceChildren(
      ...words.flatMap((word) => {
        const gap = word.join || !text || text.endsWith('\n') ? '' : ' ';
        text = word.text;
        return [gap, Object.assign(document.createElement('span'), { textContent: text })];
      }),
    );
    heard.className = 'heard transcript-preview';
    heard.tabIndex = 0; // so the keyboard can scroll it
    heard.hidden = false;
    panel.dataset.state = 'done';
    state.textContent = t('sp.ready');
    spokenLabel.textContent = name;
    clock.textContent = formatTime(length, false);
    left.textContent = '';
    wrong.hidden = true;
    fill(1);
    if (!audio) {
      audio = new Audio(URL.createObjectURL(file));
      audio.onplay = audio.onpause = showPlaying;
      // Shown only if this browser can play the file.
      audio.onloadedmetadata = () => {
        if (Number.isFinite(audio!.duration)) length = audio!.duration;
        seek.max = String(length);
        play.setAttribute('aria-label', t('au.play'));
        play.hidden = seek.hidden = panel.dataset.state !== 'done';
      };
    } else play.hidden = seek.hidden = !audio.readyState;
  }

  toReady();
  // Choosing another language while it works cancels the job, ready to start again with the right one.
  select?.addEventListener('change', () => (panel.dataset.state === 'busy' ? document.getElementById('cancel')!.click() : toReady()), { signal: open.signal });
  void preview(file, sampling.signal, (seconds) => {
    length = seconds;
    if (panel.dataset.state === 'ready') toReady();
  }).then((levels) => {
    if (!levels || sampling.signal.aborted) return;
    sampled = true;
    levels.forEach((level, i) => setLevel(i, level));
  });

  let result: { language: string; name: string; words: Word[] } | undefined;
  let job: AbortController | undefined;

  /** The file in the format asked for, with the other two beside it. */
  const output = (all: Word[], format: string | undefined) => {
    const [chosen, ...also] = (['txt', 'srt', 'vtt'] as CaptionFormat[]).sort((a, b) => Number(b === format) - Number(a === format)).map((one) => write(file, all, one));
    return { ...chosen, also };
  };

  return {
    async save(options: Record<string, string>, onProgress: (fraction: number) => void, say: (text: string) => void) {
      const language = options.language ?? '';
      // Another format of the same recording needs no second listen.
      if (result?.language === language) {
        if (panel.dataset.state !== 'done') toDone(result.words, result.name);
        return output(result.words, options.format);
      }

      job = new AbortController();
      const { signal } = job;
      sampling.abort();
      toReady();
      panel.dataset.state = 'busy';
      state.textContent = t('app.working');
      left.textContent = '';
      const live = document.createElement('p');
      heard.className = 'heard live';
      heard.removeAttribute('tabindex');
      heard.replaceChildren(live);
      heard.hidden = false;
      panel.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      // A phone that locks its screen stops the work, so keep it awake where the browser lets us.
      const awake = await navigator.wakeLock?.request('screen').catch(() => undefined);
      const levels = new Float32Array(BARS);
      let name = label(language);
      let spoken = language;
      let began = 0;
      let shown = 0;
      let wait = 0;
      try {
        const all = await hear(file, {
          language: language || null,
          signal,
          onSetup(loaded, total) {
            const size = { done: Math.round(loaded / 1e6), total: Math.round(total / 1e6) };
            state.textContent = name ? t('sp.getting', { language: name }) : t('sp.finding');
            heard.hidden = true;
            setup.hidden = false;
            setup.firstElementChild!.textContent = t('sp.once', size);
            // Nothing in yet, or all of it in and starting up: the bar moves instead of standing still.
            setup.lastElementChild!.classList.toggle('waiting', !loaded || loaded >= total);
            setup.style.setProperty('--got', (loaded / total).toFixed(3));
            onProgress(loaded / total);
            say(t('app.setup', size));
          },
          onLanguage(code) {
            spoken = code;
            name = label(code);
            spokenLabel.textContent = name;
            wrong.hidden = false;
          },
          onSound(at, total, loudness) {
            if (sampled) return;
            loudness.forEach((level, i) => {
              const bar = Math.min(BARS - 1, Math.floor(((at + i / 2) / total) * BARS));
              if (level > levels[bar]) setLevel(bar, (levels[bar] = level));
            });
          },
          onProgress(done, total, sofar, remaining) {
            began ||= performance.now();
            length ||= total;
            setup.hidden = true;
            heard.hidden = false;
            state.textContent = t('sp.listening', { language: name });
            clock.textContent = `${formatTime(done, false)} / ${formatTime(total, false)}`;
            fill(total ? done / total : 0);
            onProgress(total ? done / total : 0);
            // The time left only goes down, unless the first guess was well off.
            if (remaining !== undefined && (!wait || remaining < wait || remaining > wait * 1.4)) wait = remaining;
            showWork(wait || undefined, 'sp.left');
            for (const word of sofar.slice(Math.max(shown, sofar.length - 60)))
              live.append(Object.assign(document.createElement('span'), { textContent: (word.join || !live.childNodes.length ? '' : ' ') + word.text }));
            while (live.childNodes.length > 60) live.firstChild!.remove();
            shown = sofar.length;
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
        result = { language, name, words: all };
        toDone(all, name);
        return output(all, options.format);
      } catch (error) {
        toReady();
        throw error;
      } finally {
        setup.hidden = advice.hidden = true;
        void awake?.release();
      }
    },
    cancel: () => job?.abort(),
    destroy() {
      job?.abort();
      sampling.abort();
      open.abort();
      if (audio) {
        audio.pause();
        URL.revokeObjectURL(audio.src);
      }
      host.replaceChildren();
    },
  };
}
