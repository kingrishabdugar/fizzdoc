// FizzDrop: send files and text straight to another device, best on the same Wi-Fi or hotspot.
// The two devices swap short connection codes by QR code (camera) or by copy and paste, then talk
// directly over an encrypted WebRTC channel. There is no server: nothing is uploaded or relayed.
//
// Safety rules, in order: a FizzDrop link never connects by itself (Accept first); nothing can be
// sent or received until both people confirm the safety codes match; every incoming file is
// accepted by the receiver before a byte arrives, within this device's memory budget; anything a
// peer sends is shown as text and saved as a plain download, never opened or rendered.
import { encode } from 'uqr';
import { inputBudget } from '../budget';
import { acceptAnswer, answerOffer, codeFrom, decodeTicket, encodeTicket, safetyCode, startOffer, type Ticket } from '../engine/p2p';
import { t } from '../i18n';
import { listen, packTicket, play, unpackTicket } from '../engine/sound';
import { DROP_MARK } from './drop-mark';
import { cameraFor, flash, liveScan } from './live-scan';
import './drop.css';

const element = <K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = '') => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
};
const button = (text: string, className = 'button') => Object.assign(element('button', className, text), { type: 'button' as const });

/** Static markup from this file only (never from the other device). */
const html = (className: string, markup: string) => Object.assign(element('span', className), { innerHTML: markup });
const ARROW_UP = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19V5M5 12l7-7 7 7"/></svg>';
const ARROW_DOWN = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12l7 7 7-7"/></svg>';
/** Three bars at the top: pair, check the code, send. */
const steps = (done: number) => {
  const bar = element('div', 'drop-steps');
  bar.setAttribute('aria-hidden', 'true');
  for (let i = 1; i <= 3; i++) bar.append(element('i', i <= done ? 'on' : ''));
  return bar;
};
const radar = () => {
  const node = element('div', 'drop-radar');
  node.setAttribute('aria-hidden', 'true');
  node.append(element('span', 'drop-ring'), element('span', 'drop-ring'), element('span', 'drop-ring'), html('drop-core', DROP_MARK));
  return node;
};
/** Little moving bars, shown while a sound is played or listened for. */
const wave = () => {
  const node = element('span', 'drop-wave');
  node.setAttribute('aria-hidden', 'true');
  for (let i = 0; i < 5; i++) node.append(element('i'));
  return node;
};
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
/** A coloured badge with the file's extension, in Fizzdoc's format colours. */
const KINDS: [RegExp, string][] = [
  [/^pdf$/, 'pdf'],
  [/^(docx?|odt|rtf|txt|md)$/, 'word'],
  [/^(xlsx?|ods|csv)$/, 'excel'],
  [/^(pptx?|odp|key)$/, 'powerpoint'],
  [/^(jpe?g|png|gif|webp|heic|avif|svg|bmp)$/, 'image'],
  [/^(mp3|m4a|wav|ogg|opus|flac|aac)$/, 'audio'],
  [/^(mp4|mov|webm|mkv|avi)$/, 'video'],
];
const badge = (name: string) => {
  const ext = (/\.([a-z0-9]{1,5})$/i.exec(name)?.[1] ?? '').toLowerCase();
  const node = element('span', 'drop-type', ext.slice(0, 4).toUpperCase() || '•');
  node.dataset.kind = KINDS.find(([test]) => test.test(ext))?.[1] ?? 'other';
  node.setAttribute('aria-hidden', 'true');
  return node;
};
/** Network speed the way Wi-Fi is sold: megabits or gigabits per second. */
const rate = (bytesPerSecond: number) => {
  const bits = bytesPerSecond * 8;
  return bits >= 1e9 ? `${(bits / 1e9).toFixed(2)} Gbps` : `${(bits / 1e6).toFixed(bits < 1e7 ? 1 : 0)} Mbps`;
};
/** "12.4 MB / 48 MB · 168 Mbps", updated at most a few times a second. */
const meter = (total: number) => {
  const node = element('span', 'drop-meter', size(total));
  let last = 0; // when the text last changed
  let lastDone = 0;
  let speed = 0; // bytes a second, smoothed so the number doesn't jump around
  return {
    node,
    update(done: number) {
      const now = performance.now();
      if (!last) return void ((last = now), (lastDone = done)); // the clock starts with the first bytes, not while waiting for Accept
      if (done < total && now - last < 500) return;
      const live = ((done - lastDone) * 1000) / (now - last);
      speed = speed ? speed * 0.6 + live * 0.4 : live;
      last = now;
      lastDone = done;
      node.textContent = done < total ? `${size(done)} / ${size(total)} · ${rate(speed)}` : size(total);
    },
  };
};

const CHUNK = 64 * 1024;
const BLOCK = 4 * 1024 * 1024;
const HIGH_WATER = 4 * 1024 * 1024;
const MAX_TEXT = 100_000;
const MAX_ROWS = 200;

/** A received file name that is safe to save: no folders, control or text-direction characters. */
export function safeName(name: string): string {
  const clean = name
    .replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '')
    .replace(/[\\/:*?"<>|\u0000-\u001f\u007f]+/g, '_')
    .replace(/^\.+/, '')
    .slice(0, 120)
    .trim();
  return clean || 'file';
}

/** Worth a tip: under 10 Mbps after 4 seconds, with more than 5 seconds still to go. */
export const isSlow = (done: number, total: number, ms: number) => ms >= 4000 && done * 8 < ms * 10_000 && (total - done) * ms > done * 5000;

const size = (bytes: number) =>
  bytes < 1024 ? `${bytes} B` : bytes < 1024 ** 2 ? `${(bytes / 1024).toFixed(0)} KB` : bytes < 1024 ** 3 ? `${(bytes / 1024 ** 2).toFixed(1)} MB` : `${(bytes / 1024 ** 3).toFixed(2)} GB`;

/** A QR code drawn on a canvas, black on white, big enough to scan from a screen. */
function qrCanvas(text: string) {
  const { data, size: n } = encode(text, { ecc: 'L', border: 2 });
  const scale = Math.max(4, Math.floor(320 / n));
  const canvas = Object.assign(element('canvas', 'drop-qr'), { width: n * scale, height: n * scale });
  const context = canvas.getContext('2d')!;
  context.fillStyle = '#fff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = '#000';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (data[y][x]) context.fillRect(x * scale, y * scale, scale, scale);
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', t('drop.qrLabel'));
  const frame = element('div', 'drop-qr-frame');
  frame.append(canvas);
  return frame;
}

/**
 * The camera, looking for the other device's connection code ('o' the first one, 'a' the answer).
 * Any other code is pointed out and passed over, since the camera may see this device's own code too.
 */
function camera(role: Ticket['role'], onCode: (code: string) => void) {
  const box = Object.assign(element('div', 'drop-camera live-box'), { hidden: true });
  const video = Object.assign(element('video'), { muted: true, playsInline: true });
  video.setAttribute('aria-label', t('scan.cameraView'));
  const overlay = element('canvas');
  overlay.setAttribute('aria-hidden', 'true');
  const note = element('p', 'live-note');
  note.setAttribute('role', 'status');
  box.append(video, overlay, note);
  let stream: MediaStream | undefined;
  let scan: ReturnType<typeof liveScan> | undefined;
  let run = 0; // so a permission answered, or a code taken, after stop() does nothing
  const stop = () => {
    run++;
    scan?.stop();
    stream?.getTracks().forEach((track) => track.stop());
    stream = undefined;
    video.srcObject = null;
    box.hidden = true;
  };
  const wanted = (text: string) => {
    try {
      return decodeTicket(codeFrom(text)).role === role;
    } catch {
      return false;
    }
  };
  const start = async () => {
    const mine = ++run;
    let opened: MediaStream;
    try {
      opened = await navigator.mediaDevices.getUserMedia(cameraFor('environment'));
    } catch {
      return false;
    }
    if (mine !== run) {
      opened.getTracks().forEach((track) => track.stop());
      return true;
    }
    stream = opened;
    video.srcObject = stream;
    note.textContent = '';
    box.hidden = false;
    await video.play();
    if (mine !== run) return true;
    const found = (codes: { text: string }[]) => {
      const hit = codes.find((code) => wanted(code.text));
      if (!hit) return void (note.textContent = t('scan.wrong'));
      scan!.stop();
      note.textContent = t('scan.got');
      flash(box);
      setTimeout(() => {
        if (mine !== run) return;
        stop();
        onCode(codeFrom(hit.text));
      }, 700); // long enough to see the green tick
    };
    // The first device's camera also runs while its own code is being scanned, so it waits longer before it says anything.
    scan = liveScan(video, overlay, { codes: found, quiet: () => (note.textContent = t('scan.far')) }, role === 'a' ? 15_000 : 6000);
    return true;
  };
  return { box, start, stop };
}

interface Incoming {
  id: number;
  name: string;
  size: number;
  parts: ArrayBuffer[];
  received: number;
  /** When its first bytes came, not when it was accepted. */
  began?: number;
  row: HTMLLIElement;
  bar: HTMLProgressElement;
  meter: ReturnType<typeof meter>;
}

export function openDrop(root: HTMLElement) {
  root.classList.add('drop-app');
  const status = element('p', 'status');
  status.setAttribute('role', 'status');
  const stage = element('div', 'drop-stage');
  root.replaceChildren(stage, status);

  // Everything one connection attempt owns, so Cancel or Disconnect can undo all of it.
  let session = 0;
  let pc: RTCPeerConnection | undefined;
  let channel: RTCDataChannel | undefined;
  let stopCamera = () => {};
  let timer: ReturnType<typeof setTimeout> | undefined;
  let urls: string[] = [];
  let held = 0; // bytes received and kept in memory this session

  const say = (text: string) => (status.textContent = text);
  /** Swaps the screen, brings it into view and moves keyboard focus to its first line, so nothing is lost. */
  const show = (...nodes: Node[]) => {
    stage.replaceChildren(...nodes);
    const first = stage.firstElementChild as HTMLElement | null;
    if (first) {
      first.tabIndex = -1;
      first.focus({ preventScroll: true });
      if (!first.matches('.drop-radar')) stage.scrollIntoView({ block: 'start' }); // the start screen stays below the page title
    }
  };
  const clearHash = () => location.hash && history.replaceState(null, '', location.pathname + location.search);
  // Sound may only start from a tap, so it is woken by the button that starts or joins.
  let audio: AudioContext | undefined;
  let stopSound = () => {};
  function wakeSound() {
    try {
      audio ??= new AudioContext();
      void audio.resume();
    } catch {
      audio = undefined;
    }
  }

  function reset() {
    stopSound();
    stopSound = () => {};
    session++;
    clearTimeout(timer);
    stopCamera();
    if (channel) channel.onclose = channel.onmessage = null;
    channel?.close();
    pc?.close();
    pc = channel = undefined;
    urls.forEach((url) => URL.revokeObjectURL(url));
    urls = [];
    held = 0;
    clearHash();
    home();
  }
  addEventListener('pagehide', () => stopCamera());

  /** Shows the "can't reach each other" help if the devices haven't connected in 15 seconds (`ms`). */
  const watch = (connection: RTCPeerConnection, mine: number, ms = 15_000) => {
    clearTimeout(timer);
    const fail = () => mine === session && say(t('drop.noLink'));
    timer = setTimeout(fail, ms);
    connection.addEventListener('connectionstatechange', () => connection.connectionState === 'failed' && fail());
  };

  /** A code box for when a camera isn't handy: copy it, or paste the other device's code. */
  const codeBox = (code: string) => {
    const row = element('div', 'drop-code');
    const copy = button(t('drop.copyCode'));
    copy.onclick = async () => {
      await navigator.clipboard.writeText(code).catch(() => {});
      copy.textContent = t('scan.copied');
      setTimeout(() => (copy.textContent = t('drop.copyCode')), 1500);
    };
    const output = element('output', 'drop-code-text', code);
    output.dataset.code = code;
    row.append(output, copy);
    return row;
  };
  const pasteBox = (onCode: (code: string) => void) => {
    const form = element('form', 'drop-paste');
    const input = Object.assign(element('input'), { type: 'text', autocomplete: 'off', spellcheck: false, name: 'code' });
    input.setAttribute('aria-label', t('drop.pasteLabel'));
    input.placeholder = t('drop.pasteLabel');
    const go = Object.assign(button(t('drop.connect')), { type: 'submit' as const });
    form.append(input, go);
    form.onsubmit = (event) => {
      event.preventDefault();
      if (input.value.trim()) onCode(codeFrom(input.value));
    };
    return form;
  };
  const cancelButton = () => Object.assign(button(t('drop.cancel')), { onclick: reset });

  function home() {
    const big = (label: string, arrow: string, className: string) => {
      const node = button('', `drop-big ${className}`);
      node.append(html('drop-big-icon', arrow), element('span', '', label));
      return node;
    };
    const start = big(t('drop.start'), ARROW_UP, 'send');
    const join = big(t('drop.join'), ARROW_DOWN, 'receive');
    const choices = element('div', 'drop-choices');
    choices.append(start, join);
    show(radar(), choices, element('p', 'note', t('drop.sameWifi')), element('p', 'drop-beta', t('drop.beta')));
    say('');
    start.onclick = () => {
      wakeSound();
      void host();
    };
    join.onclick = () => {
      wakeSound();
      joinByCamera();
    };
  }

  /** The progress bars, and the choice between a QR code and sound. */
  const top = (sound: boolean, pick: (sound: boolean) => void) => {
    const line = element('div', 'drop-top');
    line.append(steps(1));
    if (!audio) return line;
    const choice = element('div', 'drop-by');
    choice.setAttribute('role', 'group');
    choice.setAttribute('aria-label', t('drop.by'));
    for (const by of [false, true]) {
      const node = button(t(by ? 'drop.bySound' : 'drop.byCode'), 'drop-by-one');
      node.setAttribute('aria-pressed', String(by === sound));
      node.onclick = () => {
        if (by === sound) return;
        stopCamera();
        stopSound();
        pick(by);
      };
      choice.append(node);
    }
    line.append(choice);
    return line;
  };

  /** Runs `turn` again and again until stopped; each turn gives back how to end it early and when it is over. */
  const repeat = async (times: number, turn: (i: number) => Promise<{ stop(): void; ended: Promise<unknown> }>) => {
    let on = true;
    let stop = () => {};
    stopSound = () => {
      on = false;
      stop();
    };
    for (let i = 0; on && i < times; i++) {
      const now = await turn(i);
      stop = now.stop;
      if (!on) stop();
      else await now.ended;
    }
    return on; // true: ran out without being stopped
  };
  /** Hears codes for up to `ms`. */
  const hearFor = async (heard: (data: Uint8Array) => void, ms: number) => {
    const off = await listen(audio!, heard);
    let done = () => {};
    const ended = new Promise<void>((resolve) => (done = resolve));
    const clock = setTimeout(() => stop(), ms);
    const stop = () => {
      clearTimeout(clock);
      off();
      done();
    };
    return { stop, ended };
  };

  /** Device 1: shows its code, then scans (or is given) the other device's answer. */
  async function host() {
    const mine = session;
    say(t('drop.preparing'));
    let started: Awaited<ReturnType<typeof startOffer>>;
    try {
      started = await startOffer();
    } catch {
      return say(t('drop.noNetwork'));
    }
    if (mine !== session) return started.pc.close();
    pc = started.pc;
    if (!started.ticket.candidates.length) return say(t('drop.noNetwork'));
    const link = `${location.origin}${location.pathname}#j=${started.code}`;
    const heard = (data: Uint8Array) => {
      const answer = unpackTicket(data, started.ticket);
      if (answer) void finish(encodeTicket(answer));
    };
    const byCode = () => {
      const cam = camera('a', (code) => void finish(code));
      stopCamera = cam.stop;
      const scan = button(t('drop.scanBack'), 'button primary');
      const look = async () => {
        scan.hidden = true;
        scan.hidden = await cam.start();
        return scan.hidden;
      };
      scan.onclick = async () => {
        if (!(await look())) say(t('scan.noCamera'));
      };
      const actions = element('div', 'actions');
      actions.append(scan, cancelButton());
      const hint = element('p', 'note');
      // Code and camera together on one phone screen; typing a code is the fallback, so it goes last.
      cam.box.classList.add('beside-code');
      show(
        top(false, bySound),
        element('p', 'drop-step', t('drop.step1')),
        qrCanvas(link),
        element('p', 'drop-step', t('drop.step2')),
        cam.box,
        hint,
        actions,
        codeBox(started.code),
        pasteBox((code) => void finish(code)),
      );
      say('');
      let here = true;
      stopSound = () => (here = false);
      // The camera asks first, then the microphone. Without either the button stays, and so does pasting.
      void look().then(async () => {
        if (!here || !audio) return;
        const stop = await listen(audio, heard).catch(() => undefined);
        if (!stop) return;
        if (!here) return stop();
        stopSound = stop;
        hint.append(wave(), t('drop.listening'));
      });
    };
    /** No codes to scan: this device plays its code, then goes quiet to hear the answer, in turns. */
    const bySound = () => {
      const finding = radar();
      const now = element('p', 'note');
      show(top(true, byCode), finding, element('p', 'drop-step', t('drop.soundSend')), now, cancelButton());
      say('');
      void (async () => {
        const turn = async (i: number) => {
          const playing = i % 2 === 1; // it listens first, so the microphone question comes before any sound
          finding.classList.toggle('hearing', !playing);
          now.replaceChildren(wave(), t(playing ? 'drop.soundPlaying' : 'drop.soundHearing'));
          // Every third code is the slow one. The wait varies, so two devices don't keep talking over each other.
          return playing ? play(audio!, packTicket(started.ticket), i % 6 === 5) : hearFor(heard, i ? 8000 + Math.random() * 3000 : 300);
        };
        if (!(await repeat(20, turn))) return;
        now.remove();
        say(t('drop.soundNone'));
        finding.classList.add('still');
      })().catch(() => mine === session && say(t('drop.noMic')));
    };
    const finish = async (code: string) => {
      stopCamera();
      stopSound();
      let answer: Ticket;
      try {
        answer = await acceptAnswer(started.pc, code);
      } catch {
        return say(t('drop.badCode'));
      }
      if (mine !== session) return;
      watch(started.pc, mine);
      await connected(started.channel, started.ticket, answer, mine);
    };
    byCode();
  }

  /** Device 2: scans the first device's QR code with the in-page camera, or takes a pasted code. */
  function joinByCamera() {
    const cam = camera('o', (code) => void join(code));
    stopCamera = cam.stop;
    show(top(false, joinBySound), element('p', 'drop-step', t('drop.scanFirst')), cam.box, pasteBox((code) => void join(code)), cancelButton());
    void cam.start().then((ok) => ok || say(t('scan.noCamera')));
  }

  /** Device 2 without a camera: hears the first device's code, then answers the same way. */
  function joinBySound() {
    const finding = radar();
    finding.classList.add('hearing');
    const now = element('p', 'note');
    now.append(wave(), t('drop.soundHearing'));
    show(top(true, joinByCamera), finding, element('p', 'drop-step', t('drop.soundJoin')), now, cancelButton());
    say('');
    const mine = session;
    const heard = (data: Uint8Array) => {
      const offer = unpackTicket(data);
      if (!offer) return;
      stopSound();
      void join(encodeTicket(offer), true);
    };
    repeat(1, () => hearFor(heard, 120_000)).then(
      (alone) => {
        if (!alone) return;
        now.remove();
        say(t('drop.soundNone'));
        finding.classList.add('still');
      },
      () => mine === session && say(t('drop.noMic')),
    );
  }

  /** A FizzDrop link (opened from a phone's own camera app) never connects until the person agrees. */
  function confirmLink(code: string) {
    const go = button(t('drop.accept'), 'button primary');
    go.onclick = () => {
      wakeSound();
      void join(code);
    };
    const actions = element('div', 'actions');
    actions.append(go, cancelButton());
    show(steps(1), element('p', 'drop-step', t('drop.linkAsk')), element('p', 'note', t('drop.linkWarn')), actions);
  }

  /** `bySound`: the first device is only listening, so there is no code to show it. */
  async function join(code: string, bySound = false) {
    stopCamera();
    const mine = session;
    say(t('drop.preparing'));
    let joined: Awaited<ReturnType<typeof answerOffer>>;
    try {
      joined = await answerOffer(code);
    } catch {
      return say(t('drop.badCode'));
    }
    if (mine !== session) return joined.pc.close();
    pc = joined.pc;
    const hint = element('p', 'note');
    if (bySound) show(steps(1), radar(), hint, cancelButton());
    else show(steps(1), element('p', 'drop-step', t('drop.showBack')), hint, qrCanvas(joined.code), codeBox(joined.code), cancelButton());
    say('');
    watch(joined.pc, mine, audio ? 45_000 : undefined); // an answer by sound may need a few tries
    if (audio) {
      hint.append(wave(), t(bySound ? 'drop.soundPlaying' : 'drop.playing'));
      const answer = packTicket(joined.ticket, joined.offer);
      const turn = async (i: number) => {
        const { stop, ended } = await play(audio!, answer, i % 3 === 2);
        return { stop, ended: ended.then(() => pause(1000)) }; // a second of quiet, so the other side can tell two apart
      };
      repeat(8, turn).then(() => hint.remove(), () => hint.remove()); // no sound: the code on screen still works
    }
    const open = await joined.channel;
    stopSound();
    if (mine === session) await connected(open, joined.ticket, joined.offer, mine);
  }

  /** Both devices: check the safety code, then files and text can go either way. */
  async function connected(link: RTCDataChannel, mine: Ticket, theirs: Ticket, own: number) {
    channel = link;
    link.binaryType = 'arraybuffer';
    say(t('drop.connecting'));
    if (link.readyState !== 'open') await new Promise((resolve) => link.addEventListener('open', resolve, { once: true }));
    if (own !== session) return;
    clearTimeout(timer);
    const code = await safetyCode(mine.fingerprint, theirs.fingerprint);
    const send = (message: object) => link.readyState === 'open' && link.send(JSON.stringify(message));

    // ---- Step 1: both people confirm the codes match; until then nothing else is accepted ----
    let iConfirmed = false;
    let theyConfirmed = false;
    const shown = element('div', 'drop-safety-box');
    const tiles = element('code', 'drop-safety drop-tiles');
    code.split(' ').forEach((part, i) => tiles.append(...(i ? [' '] : []), element('span', '', part)));
    shown.append(element('span', '', t('drop.safety')), tiles);
    const match = button(t('drop.match'), 'button primary');
    const differ = button(t('drop.differ'));
    differ.onclick = reset;
    const actions = element('div', 'actions');
    actions.append(match, differ);
    show(steps(2), element('p', 'drop-step', t('drop.compare')), shown, element('p', 'note', t('drop.compareHint')), actions);
    say('');
    const ready = () => {
      if (iConfirmed && theyConfirmed) transfers();
      else if (iConfirmed) say(t('drop.waitOther'));
    };
    match.onclick = () => {
      iConfirmed = true;
      send({ t: 'ok' });
      ready();
    };
    link.onmessage = ({ data }) => {
      if (typeof data === 'string' && data === '{"t":"ok"}') {
        theyConfirmed = true;
        ready();
      }
    };
    link.onclose = () => own === session && say(t('drop.closed'));

    // ---- Step 2: transfers. Every file is offered, and sent only once the other side accepts ----
    function transfers() {
      const files = Object.assign(element('input'), { type: 'file', multiple: true, hidden: true });
      files.setAttribute('aria-label', t('drop.chooseFiles'));
      const choose = button('', 'drop-zone');
      choose.append(html('drop-zone-icon', ARROW_UP), element('strong', '', t('drop.chooseFiles')));
      choose.onclick = () => files.click();
      const text = element('textarea', 'drop-text');
      text.rows = 2;
      text.placeholder = t('drop.textLabel');
      text.setAttribute('aria-label', t('drop.textLabel'));
      const sendText = button(t('drop.sendText'));
      const end = button(t('drop.disconnect'));
      end.onclick = reset;
      const buttons = element('div', 'actions');
      buttons.append(sendText, end);
      const list = element('ol', 'drop-list');
      list.setAttribute('aria-label', t('drop.transfers'));
      list.setAttribute('aria-live', 'polite');
      const beam = element('div', 'drop-beam');
      beam.setAttribute('aria-hidden', 'true');
      beam.append(element('i'), element('i'), element('i'));
      let moving = 0;
      /** Counts transfers in flight; the sparks fly while any are, in the direction of the last one. */
      const busy = (step: 1 | -1, direction?: 'sent' | 'received') => {
        moving = Math.max(0, moving + step);
        stage.classList.toggle('busy', moving > 0);
        if (direction) stage.classList.toggle('incoming', direction === 'received');
      };
      const linked = element('p', 'drop-linked');
      linked.append(element('span', 'drop-live'), element('strong', '', t('drop.connected')), document.createTextNode(` ${t('drop.safety')} `), element('code', 'drop-safety', code));
      const tip = Object.assign(element('p', 'drop-tip', t('drop.slow')), { hidden: true });
      show(steps(3), linked, tip, beam, choose, files, text, buttons, list);
      say('');

      const row = (direction: 'sent' | 'received', label: string, total?: number, file?: string) => {
        const li = element('li', `drop-item ${direction}${file === undefined ? ' drop-message' : ''}`);
        if (file !== undefined) li.append(badge(file));
        const name = element('span', 'drop-name');
        name.append(element('span', 'visually-hidden', `${t(direction === 'sent' ? 'drop.sent' : 'drop.received')}: `), document.createTextNode(label));
        name.id = `drop-${Math.random().toString(36).slice(2)}`;
        li.append(name);
        const bar = element('progress');
        if (total !== undefined) {
          bar.max = total || 1;
          bar.value = 0;
          bar.setAttribute('aria-labelledby', name.id);
          li.append(bar);
        }
        list.prepend(li);
        while (list.children.length > MAX_ROWS) list.lastElementChild!.remove();
        return { li, bar };
      };
      const fail = (li: HTMLLIElement, note: string) => {
        li.classList.add('done', 'failed');
        li.append(element('span', 'drop-note', note));
      };

      // Sending: one file at a time, in chunks, waiting whenever the link is busy.
      let nextId = 1;
      const answers = new Map<number, (yes: boolean) => void>();
      link.bufferedAmountLowThreshold = HIGH_WATER / 4;
      const drained = () =>
        link.bufferedAmount < HIGH_WATER || link.readyState !== 'open'
          ? Promise.resolve()
          : new Promise<void>((resolve) => {
              link.addEventListener('bufferedamountlow', () => resolve(), { once: true });
              link.addEventListener('close', () => resolve(), { once: true });
            });
      let queue = Promise.resolve();
      const sendFile = async (file: File) => {
        const id = nextId++;
        const { li, bar } = row('sent', file.name, file.size, file.name);
        const sent = meter(file.size);
        li.append(sent.node);
        li.append(element('span', 'drop-note', t('drop.waiting')));
        const yes = await new Promise<boolean>((resolve) => {
          answers.set(id, resolve);
          send({ t: 'file', id, name: file.name, size: file.size });
        });
        li.querySelector('.drop-note')?.remove();
        if (!yes) return fail(li, t('drop.declined'));
        busy(1, 'sent');
        try {
          // Read the file in big blocks (fewer disk round trips), send it in message-sized pieces.
          for (let offset = 0; offset < file.size; offset += BLOCK) {
            const block = new Uint8Array(await file.slice(offset, offset + BLOCK).arrayBuffer());
            for (let at = 0; at < block.length; at += CHUNK) {
              await drained();
              if (link.readyState !== 'open') return fail(li, t('drop.closed'));
              link.send(block.subarray(at, at + CHUNK));
              bar.value = offset + Math.min(block.length, at + CHUNK);
              sent.update(bar.value);
            }
          }
        } finally {
          busy(-1);
        }
        sent.update(file.size);
        li.classList.add('done');
      };
      const enqueue = (list: Iterable<File>) => {
        for (const file of list)
          queue = queue.then(() => sendFile(file)).catch(() => void say(t('drop.closed')));
      };
      files.onchange = () => {
        enqueue(files.files ?? []);
        files.value = '';
      };
      stage.ondragover = (event) => event.preventDefault();
      stage.ondrop = (event) => {
        event.preventDefault();
        enqueue(event.dataTransfer?.files ?? []);
      };
      sendText.onclick = () => {
        const value = text.value.trim().slice(0, MAX_TEXT);
        if (!value) return;
        send({ t: 'text', value });
        row('sent', value.slice(0, 200)).li.classList.add('done');
        text.value = '';
      };

      // Receiving: JSON describes what comes next; binary messages are the accepted file's bytes.
      let incoming: Incoming | undefined;
      const protocolError = () => {
        say(t('drop.protocol'));
        reset();
      };
      link.onmessage = ({ data }) => {
        if (typeof data !== 'string') {
          if (!incoming || incoming.received + data.byteLength > incoming.size) return protocolError();
          incoming.parts.push(data);
          incoming.received += data.byteLength;
          incoming.bar.value = incoming.received;
          incoming.meter.update(incoming.received);
          incoming.began ||= performance.now();
          // Only the receiver sees the true speed (the sender's bytes sit in a buffer first), so it tells the other side.
          if (tip.hidden && isSlow(incoming.received, incoming.size, performance.now() - incoming.began)) {
            tip.hidden = false;
            send({ t: 'slow' });
          }
          if (incoming.received === incoming.size) finished(incoming);
          return;
        }
        if (data.length > MAX_TEXT * 2) return protocolError();
        let message: { t?: unknown; id?: unknown; name?: unknown; size?: unknown; value?: unknown };
        try {
          message = JSON.parse(data);
        } catch {
          return protocolError();
        }
        if ((message.t === 'yes' || message.t === 'no') && typeof message.id === 'number') {
          answers.get(message.id)?.(message.t === 'yes');
          answers.delete(message.id);
        } else if (message.t === 'file' && typeof message.id === 'number' && typeof message.name === 'string' && Number.isSafeInteger(message.size) && (message.size as number) >= 0) {
          if (incoming) return protocolError(); // one file at a time
          offer(message.id, safeName(message.name), message.size as number);
        } else if (message.t === 'slow') {
          tip.hidden = false;
        } else if (message.t === 'text' && typeof message.value === 'string') {
          const value = message.value.slice(0, MAX_TEXT);
          const { li } = row('received', value);
          const copy = button(t('drop.copy'));
          copy.onclick = () => void navigator.clipboard.writeText(value).catch(() => {});
          li.append(copy);
          li.classList.add('done');
          say(t('drop.gotText'));
        }
      };
      /** An incoming file waits for Accept, and only fits if this device has the memory for it. */
      const offer = (id: number, name: string, total: number) => {
        const { li, bar } = row('received', name, total, name);
        const got = meter(total);
        li.append(got.node);
        if (held + total > inputBudget()) {
          send({ t: 'no', id });
          return fail(li, t('drop.tooBig', { max: size(inputBudget()) }));
        }
        const yes = button(t('drop.acceptFile'), 'button primary');
        const no = button(t('drop.decline'));
        li.append(yes, no);
        say(t('drop.incoming', { name }));
        yes.onclick = () => {
          yes.remove();
          no.remove();
          held += total;
          incoming = { id, name, size: total, parts: [], received: 0, row: li, bar, meter: got };
          busy(1, 'received');
          send({ t: 'yes', id });
          if (total === 0) finished(incoming);
        };
        no.onclick = () => {
          yes.remove();
          no.remove();
          send({ t: 'no', id });
          fail(li, t('drop.declined'));
        };
      };
      function finished(file: Incoming) {
        incoming = undefined;
        busy(-1);
        // Always a plain download: the other device can't make it open as a web page here.
        const url = URL.createObjectURL(new Blob(file.parts, { type: 'application/octet-stream' }));
        urls.push(url);
        const save = Object.assign(element('a', 'button primary', t('drop.save')), { href: url, download: file.name });
        save.setAttribute('aria-label', `${t('drop.save')} ${file.name}`);
        file.row.append(save);
        file.row.classList.add('done');
        say(t('drop.gotFile', { name: file.name }));
      }
      link.onclose = () => {
        if (own !== session) return;
        if (incoming) {
          fail(incoming.row, t('drop.closed'));
          busy(-1);
        }
        incoming = undefined;
        say(t('drop.closed'));
      };
    }
  }

  // Opened from a FizzDrop QR link: read the code, take it out of the address bar, then ask first.
  const shared = location.hash.startsWith('#j=') ? codeFrom(location.hash) : '';
  clearHash();
  if (shared) confirmLink(shared);
  else home();
}
