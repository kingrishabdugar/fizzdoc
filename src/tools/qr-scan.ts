// QR & Barcode Scanner: reads codes from the camera, a photo or a pasted screenshot, on the device.
// Nothing is sent anywhere and nothing is kept: close the page and the results are gone.
import { codeFrom, decodeTicket } from '../engine/p2p';
import type { Found } from '../engine/scan';
import { t } from '../i18n';
import { cameraFor, cornersOf, flash, liveScan, outline } from './live-scan';
import './qr-scan.css';

const element = <K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = '') => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
};
const button = (text: string, className = 'button') => Object.assign(element('button', className, text), { type: 'button' as const });

/** A file the person keeps (a contact card, a calendar event), made from the code's own text. */
const saveFile = (text: string, name: string, type: string) => {
  const url = URL.createObjectURL(new Blob([text], { type }));
  Object.assign(element('a'), { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
};

/** Fields of a WIFI:T:WPA;S:name;P:pass;; code, with its backslash escapes undone. */
export function wifiFields(text: string): Record<string, string> {
  const fields: Record<string, string> = {};
  for (const [, key, value] of text.slice(5).matchAll(/([A-Z]):((?:\\.|[^;\\])*);/g)) fields[key] = value.replace(/\\(.)/g, '$1');
  return fields;
}

/** Signs that a link may not go where it seems to. Checked here, so the link is never sent anywhere. */
export function linkWarnings(text: string): string[] {
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return [];
  }
  const out: string[] = [];
  if (url.protocol === 'http:') out.push(t('scan.warnHttp'));
  if (url.hostname.split('.').some((part) => part.startsWith('xn--'))) out.push(t('scan.warnLookalike'));
  if (/^\d+\.\d+\.\d+\.\d+$|^\[/.test(url.hostname)) out.push(t('scan.warnIp'));
  if (url.username) out.push(t('scan.warnAt', { host: url.hostname }));
  if (SHORTENERS.includes(url.hostname.replace(/^www\./, ''))) out.push(t('scan.warnShort'));
  return out;
}
const SHORTENERS = ['bit.ly', 'tinyurl.com', 't.co', 'goo.gl', 'is.gd', 'cutt.ly', 'rb.gy', 'ow.ly', 'shorturl.at', 'tiny.cc', 'buff.ly', 'rebrand.ly'];

/** FizzDrop's own codes: 'o' starts a connection, 'a' answers one. Undefined for everything else. */
export function dropRole(text: string): 'o' | 'a' | undefined {
  try {
    return decodeTicket(codeFrom(text)).role;
  } catch {
    return undefined;
  }
}

/** What a code is and what can be done with it: open a link, join Wi-Fi, save a contact, pay… */
function actionsFor(text: string): HTMLElement[] {
  const out: HTMLElement[] = [];
  const link = (href: string, label: string) => {
    const a = Object.assign(element('a', 'button primary', label), { href, rel: 'noopener noreferrer', target: '_blank' });
    out.push(a);
  };
  const copy = (value: string, label: string) => {
    const b = button(label);
    b.onclick = async () => {
      await navigator.clipboard.writeText(value).catch(() => {});
      b.textContent = t('scan.copied');
      setTimeout(() => (b.textContent = label), 1500);
    };
    out.push(b);
  };
  // The device that started FizzDrop is the one waiting for this code, so it can't be used from here.
  if (dropRole(text) === 'a') return [element('p', 'scan-detail', t('scan.dropAnswer'))];
  if (/^FIDO:\/\d+$/i.test(text)) {
    out.push(element('p', 'scan-detail', t('scan.passkey')));
    link(text, t('scan.open'));
    out.push(element('p', 'scan-detail', t('scan.passkeyHelp')));
    return out;
  }
  if (/^https?:\/\//i.test(text)) {
    for (const warning of linkWarnings(text)) out.push(element('p', 'scan-warn', warning));
    link(text, t('scan.open'));
  }
  else if (/^WIFI:/i.test(text)) {
    const f = wifiFields(text);
    out.push(element('p', 'scan-detail', t('scan.wifi', { name: f.S ?? '' })));
    if (f.P) copy(f.P, t('scan.copyPassword'));
  } else if (/^upi:\/\/pay/i.test(text)) {
    const q = new URLSearchParams(text.slice(text.indexOf('?') + 1));
    out.push(element('p', 'scan-detail', t('scan.upi', { name: q.get('pn') || q.get('pa') || '', id: q.get('pa') ?? '', amount: q.get('am') ? `₹${q.get('am')}` : '' })));
    link(text, t('scan.pay'));
  } else if (/^BEGIN:VCARD/i.test(text)) {
    const b = button(t('scan.contact'), 'button primary');
    b.onclick = () => saveFile(text, 'contact.vcf', 'text/vcard');
    out.push(b);
  } else if (/^BEGIN:VEVENT/i.test(text)) {
    const b = button(t('scan.event'), 'button primary');
    b.onclick = () => saveFile(`BEGIN:VCALENDAR\r\nVERSION:2.0\r\n${text.replace(/\r?\n/g, '\r\n')}\r\nEND:VCALENDAR\r\n`, 'event.ics', 'text/calendar');
    out.push(b);
  } else if (/^(tel|mailto|sms|smsto|geo|otpauth|bitcoin|litecoin|ethereum):/i.test(text)) link(text.replace(/^smsto:([^:]*):?(.*)$/i, (_, n, m) => `sms:${n}${m ? `?body=${encodeURIComponent(m)}` : ''}`), t('scan.open'));
  copy(text, t('scan.copy'));
  return out;
}

export function openScanner(root: HTMLElement) {
  root.classList.add('scan');
  const controls = element('div', 'actions');
  const cameraButton = button(t('scan.camera'), 'button primary');
  const photoButton = button(t('scan.photo'));
  const photoInput = Object.assign(element('input'), { type: 'file', accept: 'image/*', hidden: true });
  photoInput.setAttribute('aria-label', t('scan.photo'));
  const csvButton = button(t('scan.csv'));
  csvButton.hidden = true;
  controls.append(cameraButton, photoButton, photoInput, csvButton);
  // Camera tools, shown only when the camera supports them: torch, zoom, and switching cameras.
  const cameraTools = element('div', 'actions scan-tools');
  cameraTools.hidden = true;
  const torch = button(t('scan.torch'));
  torch.setAttribute('aria-pressed', 'false');
  const flip = button(t('scan.flip'));
  const zoom = Object.assign(element('input'), { type: 'range' });
  zoom.setAttribute('aria-label', t('scan.zoom'));
  const zoomLabel = element('label', 'scan-zoom', t('scan.zoom'));
  zoomLabel.append(zoom);
  cameraTools.append(torch, flip, zoomLabel);
  const hint = element('p', 'hint', t('scan.hint'));
  const stage = element('div', 'scan-stage');
  stage.hidden = true;
  const video = Object.assign(element('video'), { muted: true, playsInline: true });
  video.setAttribute('aria-label', t('scan.cameraView'));
  const still = element('canvas', 'scan-still'); // the decoded pixels, never the file itself
  const overlay = element('canvas', 'scan-overlay');
  overlay.setAttribute('aria-hidden', 'true');
  const note = element('p', 'live-note'); // the status line says the same, for screen readers
  note.setAttribute('aria-hidden', 'true');
  stage.append(video, still, overlay, note);
  const status = element('p', 'status');
  status.setAttribute('role', 'status');
  const list = element('ol', 'scan-results');
  list.setAttribute('aria-label', t('scan.results'));
  root.replaceChildren(controls, hint, stage, cameraTools, status, list);

  const seen = new Set<string>();
  const rows: [string, string][] = [];
  // Every code read in this visit as a spreadsheet: format and text. Nothing is kept after the page closes.
  csvButton.onclick = () => {
    const cell = (value: string) => `"${value.replace(/"/g, '""')}"`;
    saveFile(['Format,Text', ...rows.map(([format, text]) => `${cell(format)},${cell(text)}`)].join('\r\n'), 'scanned-codes.csv', 'text/csv');
  };
  /** Lists the codes not seen before; returns whether there were any. */
  const show = (found: Found[]) => {
    const before = seen.size;
    // A FizzDrop code opens the transfer page with the code already in it, so nobody scans it twice. Only the
    // code is used, never the link's own address, and that page still asks before it connects.
    const drop = found.find((code) => dropRole(code.text) === 'o');
    if (drop) {
      stopCamera();
      status.textContent = t('scan.got');
      setTimeout(() => location.assign(new URL(`../drop/#j=${codeFrom(drop.text)}`, location.href)), 700); // time to see the green tick
      return true;
    }
    for (const code of found) {
      if (!code.text || seen.has(code.text)) continue;
      seen.add(code.text);
      rows.push([code.format, code.text]);
      csvButton.hidden = false;
      const item = element('li', 'scan-result');
      const head = element('p', 'scan-format', code.format.replace(/QRCode$/, 'QR code').replace(/^(EAN|UPC)(\w+)$/, '$1-$2'));
      const text = element('pre', 'scan-text', code.text);
      text.tabIndex = 0;
      const row = element('div', 'actions');
      row.append(...actionsFor(code.text));
      item.append(head, text, row);
      list.prepend(item);
    }
    return seen.size > before;
  };
  // ---- A photo, a dropped picture or a pasted screenshot ----
  const readPicture = async (file: Blob) => {
    stopCamera();
    status.textContent = t('scan.reading');
    const { readCodes } = await import('../engine/scan');
    const found = await readCodes(file);
    const bitmap = await createImageBitmap(file);
    Object.assign(still, { width: bitmap.width, height: bitmap.height }).getContext('2d')!.drawImage(bitmap, 0, 0);
    still.hidden = false;
    video.hidden = true;
    stage.hidden = false;
    outline(overlay, found.map(cornersOf), bitmap.width, bitmap.height);
    status.textContent = found.length ? t('scan.found', { n: found.length }) : t('scan.none');
    if (show(found)) flash(stage);
  };
  photoButton.onclick = () => photoInput.click();
  photoInput.onchange = () => {
    const file = photoInput.files?.[0];
    photoInput.value = '';
    if (file) void readPicture(file);
  };
  addEventListener('paste', (event) => {
    const file = [...(event.clipboardData?.files ?? [])].find((f) => f.type.startsWith('image/'));
    if (file) void readPicture(file);
  });
  root.addEventListener('dragover', (event) => event.preventDefault());
  root.addEventListener('drop', (event) => {
    event.preventDefault();
    const file = [...(event.dataTransfer?.files ?? [])].find((f) => f.type.startsWith('image/'));
    if (file) void readPicture(file);
  });

  // ---- Camera: frames are read a few times a second until it is turned off ----
  let stream: MediaStream | undefined;
  let scan: ReturnType<typeof liveScan> | undefined;
  function stopCamera() {
    scan?.stop();
    note.textContent = '';
    stream?.getTracks().forEach((track) => track.stop());
    stream = undefined;
    video.srcObject = null;
    cameraButton.textContent = t('scan.camera');
    cameraTools.hidden = true;
  }
  let facing: 'environment' | 'user' = 'environment';
  /** Offers the torch and zoom only where the camera has them. */
  const setUpTools = async () => {
    const track = stream!.getVideoTracks()[0];
    const can = (track.getCapabilities?.() ?? {}) as MediaTrackCapabilities & { torch?: boolean; zoom?: { min: number; max: number; step: number } };
    torch.hidden = !can.torch;
    torch.setAttribute('aria-pressed', 'false');
    zoomLabel.hidden = !can.zoom;
    if (can.zoom) Object.assign(zoom, { min: String(can.zoom.min), max: String(can.zoom.max), step: String(can.zoom.step || 0.1), value: String(can.zoom.min) });
    flip.hidden = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput').length < 2;
    cameraTools.hidden = torch.hidden && zoomLabel.hidden && flip.hidden;
  };
  const apply = (constraint: Record<string, unknown>) => stream?.getVideoTracks()[0].applyConstraints({ advanced: [constraint as MediaTrackConstraintSet] }).catch(() => {});
  torch.onclick = () => {
    const on = torch.getAttribute('aria-pressed') !== 'true';
    torch.setAttribute('aria-pressed', String(on));
    void apply({ torch: on });
  };
  zoom.oninput = () => {
    scan?.keepZoom();
    void apply({ zoom: Number(zoom.value) });
  };
  flip.onclick = async () => {
    facing = facing === 'environment' ? 'user' : 'environment';
    stopCamera();
    await startCamera();
  };
  cameraButton.onclick = () => (stream ? stopCamera() : startCamera());
  async function startCamera() {
    try {
      stream = await navigator.mediaDevices.getUserMedia(cameraFor(facing));
    } catch {
      status.textContent = t('scan.noCamera');
      return;
    }
    video.srcObject = stream;
    await video.play();
    still.hidden = true;
    video.hidden = false;
    stage.hidden = false;
    // Bring the camera box into view, so nobody has to scroll to find it.
    stage.scrollIntoView({ block: 'center' });
    cameraButton.textContent = t('scan.stop');
    status.textContent = t('scan.looking');
    void setUpTools();
    scan = liveScan(video, overlay, {
      codes: (found) => {
        note.textContent = '';
        status.textContent = t('scan.found', { n: found.length });
        if (show(found)) flash(stage);
      },
      quiet: () => (note.textContent = status.textContent = t('scan.far')),
      zoom: (value) => (zoom.value = String(value)),
    });
  }
  addEventListener('pagehide', stopCamera);
  // The Scan button on the home page opens this page with #camera: start right away.
  if (location.hash === '#camera') void startCamera();
}
