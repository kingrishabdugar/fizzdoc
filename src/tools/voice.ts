// Text to Speech: type, pick a voice, listen. While it reads, the text turns into sentences that light up in turn
// and can be clicked to jump there. Playing starts as soon as it can go on without stopping.
import './voice.css';
import { formatTime, sayTime } from '../engine/audio';
import { convertAudioToMp3 } from '../engine/audio-mp3';
import { hasGpu } from '../engine/cores';
import { LocalError } from '../engine/local';
import { effort, speak, spokenTime, toPassages, toWav, type Passage } from '../engine/voice';
import { VOICE_FILES, VOICE_LANGUAGES, voiceFiles, type VoiceLanguage } from '../engine/voice-packs';
import { t, type UiKey } from '../i18n';

/** About an hour and a half of speech: more would not fit in a phone's memory. */
const MOST = 80_000;
/** Work longer than this gets a word of advice. */
const LONG = 10 * 60;
const BARS = 72;
/** Letters only one or two of our languages use: text in another script than the chosen language switches it. */
const SCRIPTS: [RegExp, string[]][] = [
  [/\p{Script=Devanagari}/gu, ['hi', 'mr']],
  [/\p{Script=Bengali}/gu, ['bn']],
  [/\p{Script=Gurmukhi}/gu, ['pa']],
  [/\p{Script=Tamil}/gu, ['ta']],
  [/\p{Script=Telugu}/gu, ['te']],
  [/\p{Script=Hangul}/gu, ['ko']],
  [/[\p{Script=Hiragana}\p{Script=Katakana}]/gu, ['ja']],
  [/\p{Script=Han}/gu, ['zh', 'ja']],
];
/** The language a text must be in, when its letters say so. */
export function scriptOf(text: string, language: string) {
  for (const [letters, languages] of SCRIPTS)
    if ((text.match(letters)?.length ?? 0) > text.replace(/\P{L}/gu, '').length * 0.4) return languages.includes(language) ? language : languages[0];
  return language;
}

const ICON = {
  play: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13a1 1 0 0 0 1.5.86l11-6.5a1 1 0 0 0 0-1.72l-11-6.5A1 1 0 0 0 8 5.5z"/></svg>',
  pause: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="5" width="4.2" height="14" rx="1.3"/><rect x="13.8" y="5" width="4.2" height="14" rx="1.3"/></svg>',
};

interface Made {
  sound: Int16Array<ArrayBuffer>;
  /** Seconds from the start. */
  at: number;
  length: number;
}

export function openVoice(host: HTMLElement) {
  const page = document.documentElement.lang.split('-')[0];
  host.innerHTML = `<div class="vo" data-state="write">
    <div class="vo-sheet">
      <textarea class="vo-text" maxlength="${MOST}" dir="auto" autocomplete="off"></textarea>
      <div class="vo-read" dir="auto" hidden></div>
      <p class="vo-length"></p>
    </div>
    <div class="vo-side">
      <label class="vo-field"><span>${t('lang.label')}</span><select></select></label>
      <fieldset class="vo-voices"><legend>${t('vo.voice')}</legend><div></div></fieldset>
      <label class="vo-field vo-speed"><span>${t('vm.speed')} <output></output></span><input type="range" min="0.7" max="1.5" step="0.1" value="1"></label>
    </div>
    <div class="vo-dock">
      <button class="vo-orb" type="button">${ICON.play}</button>
      <div class="vo-line">
        <strong role="status" aria-live="polite"></strong>
        <div class="vo-track"><div class="vo-wave" aria-hidden="true">${'<i></i>'.repeat(BARS)}</div><input class="vo-seek" type="range" min="0" step="0.1" value="0" aria-label="${t('vo.position')}"></div>
        <span class="vo-time"></span>
      </div>
      <div class="vo-actions">
        <button class="button" type="button" data-save="mp3">${t('app.downloadExt', { ext: 'MP3' })}</button>
        <button class="button" type="button" data-save="wav">${t('app.downloadExt', { ext: 'WAV' })}</button>
        <button class="button" type="button" data-edit>${t('ed.editText')}</button>
      </div>
    </div>
    <p class="vo-note"></p>
  </div>`;
  const find = <E extends HTMLElement>(selector: string) => host.querySelector<E>(selector)!;
  const root = find('.vo');
  const text = find<HTMLTextAreaElement>('.vo-text');
  const read = find('.vo-read');
  const length = find('.vo-length');
  const select = find<HTMLSelectElement>('select');
  const voices = find('.vo-voices div');
  const speed = find<HTMLInputElement>('.vo-speed input');
  const orb = find<HTMLButtonElement>('.vo-orb');
  const state = find('.vo-line strong');
  const wave = find('.vo-wave');
  const seek = find<HTMLInputElement>('.vo-seek');
  const time = find('.vo-time');
  const note = find('.vo-note');
  text.setAttribute('aria-label', t('vo.text'));
  VOICE_LANGUAGES.forEach(({ code, label }) => select.add(new Option(label, code, false, code === page)));

  let gpu = false;
  void hasGpu().then((yes) => ((gpu = yes), measure()));

  // ---- Choosing ----------------------------------------------------------------------------------

  const language = () => VOICE_LANGUAGES.find(({ code }) => code === select.value)!;
  const own = () => !language().model;
  const written = () => text.value.trim() || language().sample;
  /** The device's own voices for the language that work without the internet. */
  const deviceVoices = ({ code }: VoiceLanguage) => (window.speechSynthesis?.getVoices() ?? []).filter((voice) => voice.localService && voice.lang.toLowerCase().split(/[-_]/)[0] === code);

  function showVoices() {
    const now = language();
    const list = now.model ? now.voices : deviceVoices(now).map((voice) => [voice.voiceURI, voice.name, ''] as const);
    voices.replaceChildren(
      ...list.map(([id, name, kind], i) => {
        const chip = document.createElement('label');
        chip.className = 'vo-chip';
        chip.innerHTML = '<input type="radio" name="voice"><i aria-hidden="true"></i><span><b></b><small></small></span>';
        chip.style.setProperty('--turn', `${(i * 137) % 360}deg`);
        const radio = chip.querySelector('input')!;
        radio.value = id;
        radio.checked = i === 0;
        chip.querySelector('b')!.textContent = name || t('vo.voiceN', { n: i + 1 });
        chip.querySelector('small')!.textContent = kind && t(`vo.${kind}`);
        return chip;
      }),
    );
    voices.parentElement!.hidden = !list.length;
    text.placeholder = now.sample;
    text.lang = read.lang = now.code;
    const megabytes = (voiceFiles(now).reduce((sum, file) => sum + VOICE_FILES[file][0], 0) + (gpu && now.model !== 'nano' ? 27e6 : 14e6)) / 1e6;
    note.textContent = t(now.model ? 'vo.once' : list.length ? 'vo.device' : 'vo.none', { language: now.label, mb: Math.round(megabytes) });
    orb.disabled = !list.length;
    measure();
  }

  function measure() {
    const seconds = spokenTime(written().length, language(), Number(speed.value));
    const work = own() ? 0 : seconds * effort(language(), gpu);
    length.textContent = text.value.trim() ? t(own() ? 'vo.lengthOnly' : 'vo.length', { speech: sayTime(seconds), work: sayTime(work) }) : '';
    if (root.dataset.state === 'write') state.textContent = work > LONG ? t('sp.long') : t('vo.listen');
  }

  // ---- Playing -----------------------------------------------------------------------------------

  let passages: Passage[] = [];
  let made: Made[] = [];
  let rate = 24000;
  let finished = false;
  let job: AbortController | undefined;
  let context: AudioContext | undefined;
  let source: AudioBufferSourceNode | undefined;
  let playing = false;
  /** The passage being said, and when on the context's clock its first moment was. */
  let index = 0;
  let zero = 0;
  let rest = 0; // where a paused reading goes on, in seconds
  let frame = 0;

  const total = () => (made.length ? made[made.length - 1].at + made[made.length - 1].length : 0);
  /** The length so far, plus a guess for what is still to come. */
  const whole = () => total() + (finished ? 0 : passages.slice(made.length).reduce((sum, { text, gap }) => sum + spokenTime(text.length, language(), Number(speed.value)) + gap, 0));
  const now = () => (playing && source ? Math.min(total(), context!.currentTime - zero) : rest);

  function show() {
    orb.innerHTML = playing ? ICON.pause : ICON.play;
    orb.setAttribute('aria-label', t(root.dataset.state === 'write' ? 'vo.listen' : playing ? 'au.pause' : 'au.play'));
    root.toggleAttribute('data-playing', playing);
  }

  function light(i: number) {
    if (read.querySelector('[aria-current]') === read.querySelector(`[data-i="${i}"]`)) return;
    read.querySelector('[aria-current]')?.removeAttribute('aria-current');
    const sentence = read.querySelector<HTMLElement>(`[data-i="${i}"]`);
    sentence?.setAttribute('aria-current', 'true');
    // Only the sheet scrolls, never the page.
    if (sentence) read.scrollTo({ top: sentence.offsetTop - read.clientHeight / 3, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }

  function draw() {
    const at = now();
    const end = whole() || 1;
    seek.max = String(end);
    seek.value = String(at);
    seek.setAttribute('aria-valuetext', formatTime(at, false));
    time.textContent = `${formatTime(at, false)} / ${finished ? '' : '~'}${formatTime(end, false)}`;
    [...wave.children].forEach((bar, i) => bar.classList.toggle('said', (i + 0.5) / BARS <= at / end));
    if (!playing) return;
    if (source) light(index);
    frame = requestAnimationFrame(draw);
  }

  /** How loud each stretch is; the part still to come stays flat. */
  function drawWave() {
    const end = whole();
    const levels = new Float32Array(BARS);
    for (const { sound, at } of made)
      for (let i = 0; i < sound.length; i += 480) {
        const bar = Math.min(BARS - 1, Math.floor(((at + i / rate) / end) * BARS));
        levels[bar] = Math.max(levels[bar], Math.abs(sound[i]) / 24000);
      }
    levels.forEach((level, i) => (wave.children[i] as HTMLElement).style.setProperty('--level', Math.min(1, level).toFixed(2)));
  }

  function hush() {
    cancelAnimationFrame(frame);
    if (source) source.onended = null;
    source?.stop();
    source = undefined;
    window.speechSynthesis?.cancel();
  }

  function pause() {
    rest = now();
    hush();
    playing = false;
    show();
    draw();
  }

  function play(from: number) {
    hush();
    playing = true;
    rest = from;
    if (own()) sayOwn(Math.floor(from));
    else {
      index = made.findIndex(({ at, length }) => from < at + length);
      // Caught up with the work: goes on when the next passage is there. At the very end: from the top again.
      if (index < 0 && finished) return play(0);
      if (index >= 0) start(from - made[index].at);
    }
    show();
    draw();
  }

  function start(offset: number) {
    const { sound, at } = made[index];
    const buffer = context!.createBuffer(1, sound.length, rate);
    const channel = buffer.getChannelData(0);
    for (let i = 0; i < sound.length; i++) channel[i] = sound[i] / 32768;
    source = context!.createBufferSource();
    source.buffer = buffer;
    source.connect(context!.destination);
    source.start(0, offset);
    zero = context!.currentTime - offset - at;
    source.onended = () => {
      source = undefined;
      index++;
      rest = made[index]?.at ?? total();
      if (made[index]) start(0);
      else if (finished) {
        rest = 0;
        playing = false;
        light(-1);
        show();
        draw();
      }
    };
  }

  /** The device's own voice: a sentence at a time, and "seconds" are sentences. */
  function sayOwn(i: number) {
    if (i >= passages.length) {
      rest = 0;
      playing = false;
      light(-1);
      return show();
    }
    index = i;
    rest = i;
    light(i);
    const words = new SpeechSynthesisUtterance(passages[i].text);
    words.voice = deviceVoices(language()).find(({ voiceURI }) => voiceURI === chosen()) ?? null;
    words.lang = words.voice?.lang ?? language().code;
    words.rate = Number(speed.value);
    words.onend = () => playing && index === i && sayOwn(i + 1);
    speechSynthesis.speak(words);
  }

  const chosen = () => voices.querySelector<HTMLInputElement>('input:checked')?.value ?? '';

  // ---- Making ------------------------------------------------------------------------------------

  /** Back to writing; the finished sound goes. */
  function edit() {
    job?.abort();
    job = undefined;
    playing = false;
    hush();
    made = [];
    rest = 0;
    root.dataset.state = 'write';
    read.hidden = true;
    text.hidden = false;
    state.removeAttribute('data-tone');
    show();
    measure();
  }

  async function listen() {
    passages = toPassages(written(), language().code);
    if (!passages.length) return text.focus();
    // Made in the click itself: browsers allow sound only then.
    context ??= new AudioContext();
    void context.resume();
    made = [];
    finished = false;
    rest = 0;
    index = 0;
    root.dataset.state = 'read';
    root.toggleAttribute('data-own', own());
    read.replaceChildren(
      ...passages.flatMap(({ text, gap }, i): (Node | string)[] => {
        const sentence = document.createElement('button');
        sentence.type = 'button';
        sentence.dataset.i = String(i);
        sentence.textContent = text;
        sentence.disabled = !own();
        return gap > 0.5 ? [sentence, document.createElement('br')] : [sentence, ' '];
      }),
    );
    read.hidden = false;
    text.hidden = true;
    read.scrollTop = 0;
    if (own()) {
      state.textContent = '';
      return play(0);
    }

    const mine = (job = new AbortController());
    let begun = false; // the first play is ours to start; after that it's the listener's button
    let speaking = false;
    saves(false);
    drawWave();
    draw();
    show();
    // A phone that locks its screen stops the work, so keep it awake where the browser lets us.
    const awake = await navigator.wakeLock?.request('screen').catch(() => undefined);
    try {
      state.textContent = t('app.working');
      await speak(passages, {
        language: language(),
        voice: chosen(),
        speed: Number(speed.value),
        signal: mine.signal,
        onSetup: (loaded, all) => (state.textContent = t('vo.getting', { language: language().label, done: Math.round(loaded / 1e6), total: Math.round(all / 1e6) })),
        onReady: () => (state.textContent = t('vo.making')),
        onSound(i, sound, hertz, pace) {
          rate = hertz;
          made.push({ sound, at: total(), length: sound.length / rate });
          read.querySelector<HTMLButtonElement>(`[data-i="${i}"]`)!.disabled = false;
          finished = made.length === passages.length;
          const left = (whole() - total()) * pace;
          state.textContent = finished ? '' : `${t('vo.making')} · ${t('sp.left', { time: sayTime(left) })}`;
          drawWave();
          // Starts once the rest will be ready before it is needed.
          if (!begun && (finished || left <= whole() * 0.9)) {
            begun = true;
            play(0);
          } else if (playing && !source) play(made[i].at);
          else if (!playing) draw();
          speaking ||= begun;
        },
      });
      saves(true);
      state.textContent = t('vo.ready');
    } catch (error) {
      if (mine.signal.aborted) return;
      edit();
      state.dataset.tone = 'error';
      state.textContent = t(`error.${error instanceof LocalError ? error.code : 'VOICE_FAILED'}` as UiKey);
    } finally {
      void awake?.release();
    }
  }

  const buttons = [...host.querySelectorAll<HTMLButtonElement>('[data-save]')];
  const saves = (on: boolean) => buttons.forEach((button) => (button.disabled = !on));
  async function save(kind: string) {
    const name = `${passages[0].text.replace(/[\\/:*?"<>|.\s]+/g, ' ').trim().slice(0, 40).trim() || 'speech'}.wav`;
    const wav = toWav(made.map(({ sound }) => sound), rate);
    saves(false);
    try {
      const file = kind === 'wav' ? { blob: wav, name } : await convertAudioToMp3(new File([wav], name), { bitrate: 128_000 });
      const url = URL.createObjectURL(file.blob);
      Object.assign(document.createElement('a'), { href: url, download: file.name }).click();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
      state.textContent = t('qr.saved', { name: file.name });
    } catch (error) {
      state.textContent = t(`error.${(error as { code?: string }).code ?? 'VOICE_FAILED'}` as UiKey);
    } finally {
      saves(true);
    }
  }

  // ---- Wiring ------------------------------------------------------------------------------------

  orb.addEventListener('click', () => (root.dataset.state === 'write' ? void listen() : playing ? pause() : play(rest)));
  read.addEventListener('click', (event) => {
    const i = Number((event.target as HTMLElement).closest('button')?.dataset.i ?? -1);
    if (i >= 0) play(own() ? i : made[i].at);
  });
  seek.addEventListener('input', () => {
    const to = Math.min(Number(seek.value), Math.max(0, total() - 0.05));
    if (playing) return play(to);
    rest = to;
    draw();
  });
  buttons.forEach((button) => button.addEventListener('click', () => void save(button.dataset.save!)));
  host.querySelector('[data-edit]')!.addEventListener('click', () => {
    edit();
    text.focus();
  });
  text.addEventListener('input', () => {
    const script = scriptOf(text.value, select.value);
    if (script !== select.value) {
      select.value = script;
      showVoices();
    } else measure();
  });
  // Another voice, language or speed means making the sound again.
  select.addEventListener('change', () => (edit(), showVoices()));
  voices.addEventListener('change', edit);
  speed.addEventListener('input', () => {
    find('.vo-speed output').textContent = `${Number(speed.value).toLocaleString(page)}×`;
    root.dataset.state === 'write' ? measure() : edit();
  });
  // Browsers list the device's voices a moment after the page opens.
  window.speechSynthesis?.addEventListener?.('voiceschanged', () => own() && root.dataset.state === 'write' && showVoices());
  addEventListener('pagehide', () => window.speechSynthesis?.cancel());

  speed.dispatchEvent(new Event('input'));
  showVoices();
  show();
}
