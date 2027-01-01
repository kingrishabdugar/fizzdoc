// QR codes, made on the device: what goes in the code (payload) and how it looks (svg).
// uqr turns text into the grid of dark and light squares; everything visual is drawn here, so the
// preview and every download come from the same SVG.
import { encode } from 'uqr';

export type Kind = 'url' | 'text' | 'email' | 'phone' | 'sms' | 'whatsapp' | 'upi' | 'wifi' | 'vcard' | 'event' | 'location' | 'crypto';
export type Fields = Record<string, string>;

/** Wi-Fi and MECARD-style fields escape these with a backslash. */
const esc = (value = '') => value.replace(/([\\;,:"])/g, '\\$1');
/** vCard and iCal text values escape commas, semicolons and backslashes, and fold newlines. */
const ical = (value = '') => value.replace(/([\\;,])/g, '\\$1').replace(/\r?\n/g, '\\n');
const digits = (value = '') => value.replace(/[^\d+]/g, '');
const query = (pairs: [string, string | undefined][]) => {
  const kept = pairs.filter(([, value]) => value);
  return kept.length ? `?${kept.map(([key, value]) => `${key}=${encodeURIComponent(value!)}`).join('&')}` : '';
};
/** 0.1 (an amount in XNO) as 100000000000000000000000000000: Nano's nano: URI carries the amount in raw, 1 XNO = 10^30 raw. */
const nanoRaw = (value = '') => {
  const match = value.trim().match(/^(\d*)(?:\.(\d{0,30}))?$/);
  if (!match || (!match[1] && !match[2])) return '';
  return `${match[1]}${(match[2] ?? '').padEnd(30, '0')}`.replace(/^0+(?=\d)/, '');
};
/** 2026-11-20T09:30 (a datetime-local value) as 20261120T093000. */
const stamp = (value = '') => value.replace(/[-:]/g, '').replace(/^(\d{8}T\d{4})$/, '$100');

/** The text a phone reads from the code: a link, a Wi-Fi login, a contact card, a UPI payment… */
export function payload(kind: Kind, f: Fields): string {
  switch (kind) {
    case 'url': {
      const url = (f.url ?? '').trim();
      return !url || /^[a-z][a-z\d+.-]*:/i.test(url) ? url : `https://${url}`;
    }
    case 'text':
      return f.text ?? '';
    case 'email':
      return f.to || f.subject || f.body ? `mailto:${f.to ?? ''}${query([['subject', f.subject], ['body', f.body]])}` : '';
    case 'phone':
      return f.phone ? `tel:${digits(f.phone)}` : '';
    case 'sms':
      return f.phone ? `SMSTO:${digits(f.phone)}:${f.message ?? ''}` : '';
    case 'whatsapp':
      return f.phone ? `https://wa.me/${digits(f.phone).replace(/^\+/, '')}${query([['text', f.message]])}` : '';
    case 'upi':
      // NPCI's UPI deep link; every UPI app (GPay, PhonePe, Paytm, BHIM) reads it.
      return f.pa ? `upi://pay${query([['pa', f.pa.trim()], ['pn', f.pn], ['am', f.am], ['cu', 'INR'], ['tn', f.tn]])}` : '';
    case 'wifi':
      return f.ssid
        ? `WIFI:T:${f.security === 'nopass' ? 'nopass' : f.security || 'WPA'};S:${esc(f.ssid)};${f.security === 'nopass' || !f.password ? '' : `P:${esc(f.password)};`}${f.hidden === 'true' ? 'H:true;' : ''};`
        : '';
    case 'vcard': {
      if (!f.first && !f.last && !f.org && !f.phone && !f.email) return '';
      const lines = [
        'BEGIN:VCARD',
        'VERSION:3.0',
        `N:${ical(f.last)};${ical(f.first)};;;`,
        `FN:${ical([f.first, f.last].filter(Boolean).join(' ') || f.org)}`,
        f.org && `ORG:${ical(f.org)}`,
        f.title && `TITLE:${ical(f.title)}`,
        f.phone && `TEL;TYPE=CELL:${digits(f.phone)}`,
        f.email && `EMAIL:${f.email}`,
        f.website && `URL:${f.website}`,
        f.address && `ADR:;;${ical(f.address)};;;;`,
        'END:VCARD',
      ];
      return lines.filter(Boolean).join('\n');
    }
    case 'event':
      return f.summary
        ? ['BEGIN:VEVENT', `SUMMARY:${ical(f.summary)}`, f.start && `DTSTART:${stamp(f.start)}`, f.end && `DTEND:${stamp(f.end)}`, f.location && `LOCATION:${ical(f.location)}`, 'END:VEVENT']
            .filter(Boolean)
            .join('\n')
        : '';
    case 'location':
      return f.lat && f.lng ? `geo:${Number(f.lat)},${Number(f.lng)}` : '';
    case 'crypto':
      if (f.coin === 'nano') return f.wallet ? `nano:${f.wallet.trim()}${query([['amount', f.amount && nanoRaw(f.amount)]])}` : '';
      return f.wallet ? `${f.coin || 'bitcoin'}:${f.wallet.trim()}${query([['amount', f.amount]])}` : '';
  }
}

export type Dots = 'square' | 'rounded' | 'extra' | 'classy' | 'dots';
export type Eye = 'square' | 'rounded' | 'circle';
export interface Style {
  dots: Dots;
  eyeFrame: Eye;
  eyeBall: Eye;
  color: string;
  /** Second colour of the gradient; unused when gradient is 'none'. */
  color2: string;
  gradient: 'none' | 'linear' | 'radial';
  eyeColor: string;
  /** A colour, or '' for a see-through background. */
  background: string;
  /** Quiet zone, in modules. */
  margin: number;
  ecc: 'L' | 'M' | 'Q' | 'H';
  /** A data: URL, so the SVG stays one self-contained file. */
  logo?: string;
  /** A picture behind the code, softened so the dots stay readable (a data: URL). */
  image?: string;
  /** Logo width as a share of the code, 0.1–0.3. */
  logoSize: number;
  frame: 'none' | 'label' | 'box';
  frameText: string;
  frameColor: string;
}

export const DEFAULT_STYLE: Style = {
  dots: 'square',
  eyeFrame: 'square',
  eyeBall: 'square',
  color: '#000000',
  color2: '#1e6fd9',
  gradient: 'none',
  eyeColor: '#000000',
  background: '#ffffff',
  margin: 4,
  ecc: 'M',
  logoSize: 0.22,
  frame: 'none',
  frameText: 'SCAN ME',
  frameColor: '#000000',
};

/** Corner radius (in modules) and which corners may round: top-left, top-right, bottom-right, bottom-left. */
const CORNERS: Record<Exclude<Dots, 'dots'>, [number, boolean[]]> = {
  square: [0, [false, false, false, false]],
  rounded: [0.3, [true, true, true, true]],
  extra: [0.5, [true, true, true, true]],
  classy: [0.5, [true, false, true, false]],
};
const EYE_RADIUS: Record<Eye, number> = { square: 0, rounded: 0.25, circle: 0.5 };

const xml = (value: string) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const n = (value: number) => +value.toFixed(3);

/** WCAG contrast ratio of two #rrggbb colours (1–21). Phone cameras want about 3 or more. */
export function contrast(a: string, b: string): number {
  const lum = (hex: string) => {
    const [r, g, bl] = [1, 3, 5].map((i) => {
      const c = parseInt(hex.slice(i, i + 2), 16) / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** Where everything goes, in modules: shared by the SVG and the vector PDF so they always match. */
function layout(text: string, style: Style) {
  // A logo hides some modules, so it needs the strongest error correction.
  const qr = encode(text, { ecc: style.logo ? 'H' : style.ecc, border: 0 });
  const size = qr.size;
  const dark = (x: number, y: number) => x >= 0 && y >= 0 && x < size && y < size && qr.data[y][x];
  const eye = (x: number, y: number) => (x < 7 && y < 7) || (x >= size - 7 && y < 7) || (x < 7 && y >= size - 7);
  // The logo's square, centred, with the modules under it left out.
  const logoSide = style.logo ? Math.round(size * style.logoSize) | 1 : 0;
  const logoAt = (size - logoSide) / 2;
  const underLogo = (x: number, y: number) => logoSide > 0 && x >= logoAt - 0.5 && y >= logoAt - 0.5 && x < logoAt + logoSide + 0.5 && y < logoAt + logoSide + 0.5;

  let dots = '';
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      if (!dark(x, y) || eye(x, y) || underLogo(x, y)) continue;
      if (style.dots === 'dots') {
        dots += `M${x + 0.5} ${y + 0.05}a0.45 0.45 0 1 1 0 0.9a0.45 0.45 0 1 1 0-0.9z`;
        continue;
      }
      // A corner rounds only where both of its neighbours are light, so joined modules stay joined.
      const [r, allowed] = CORNERS[style.dots];
      const up = dark(x, y - 1);
      const down = dark(x, y + 1);
      const left = dark(x - 1, y);
      const right = dark(x + 1, y);
      const [tl, tr, br, bl] = [!up && !left, !up && !right, !down && !right, !down && !left].map((free, i) => (free && allowed[i] ? r : 0));
      dots +=
        `M${x + tl} ${y}H${x + 1 - tr}` +
        (tr ? `a${tr} ${tr} 0 0 1 ${tr} ${tr}` : '') +
        `V${y + 1 - br}` +
        (br ? `a${br} ${br} 0 0 1 -${br} ${br}` : '') +
        `H${x + bl}` +
        (bl ? `a${bl} ${bl} 0 0 1 -${bl} -${bl}` : '') +
        `V${y + tl}` +
        (tl ? `a${tl} ${tl} 0 0 1 ${tl} -${tl}` : '') +
        'z';
    }

  // The frame: a label under the code, or a border around it with the label at the bottom.
  const m = style.margin;
  const box = style.frame === 'box';
  const pad = box ? 1.5 : 0;
  const label = style.frame !== 'none' && style.frameText.trim() ? size * 0.16 : 0;
  const outer = size + 2 * m + 2 * pad;
  return {
    size,
    dots,
    eyes: [[0, 0], [size - 7, 0], [0, size - 7]],
    frameR: EYE_RADIUS[style.eyeFrame] * 6,
    ballR: EYE_RADIUS[style.eyeBall] * 3,
    logoAt,
    logoSide,
    m,
    box,
    pad,
    label,
    outer,
    height: outer + (label ? label + (box ? 0 : 1) : 0),
    textColor: contrast(style.frameColor, '#ffffff') >= 3 ? '#ffffff' : '#000000',
  };
}

/** The code as an SVG document. Units are modules; the caller sets the pixel size. */
export function svg(text: string, style: Style): { svg: string; width: number; height: number } {
  const { size, dots, eyes, frameR, ballR, logoAt, logoSide, m, box, pad, label, outer, height, textColor } = layout(text, style);
  const eyeMarks = eyes
    .map(
      ([x, y]) =>
        `<rect x="${x + 0.5}" y="${y + 0.5}" width="6" height="6" rx="${frameR}" fill="none" stroke="${style.eyeColor}" stroke-width="1"/>` +
        `<rect x="${x + 2}" y="${y + 2}" width="3" height="3" rx="${ballR}" fill="${style.eyeColor}"/>`,
    )
    .join('');

  const fill = style.gradient === 'none' ? style.color : 'url(#qr-fill)';
  const gradient =
    style.gradient === 'linear'
      ? `<linearGradient id="qr-fill" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="${size}" y2="${size}"><stop offset="0" stop-color="${style.color}"/><stop offset="1" stop-color="${style.color2}"/></linearGradient>`
      : style.gradient === 'radial'
        ? `<radialGradient id="qr-fill" gradientUnits="userSpaceOnUse" cx="${size / 2}" cy="${size / 2}" r="${size * 0.7}"><stop offset="0" stop-color="${style.color}"/><stop offset="1" stop-color="${style.color2}"/></radialGradient>`
        : '';
  const logo = style.logo
    ? `<image href="${xml(style.logo)}" x="${n(logoAt + 0.15)}" y="${n(logoAt + 0.15)}" width="${n(logoSide - 0.3)}" height="${n(logoSide - 0.3)}" preserveAspectRatio="xMidYMid meet"/>`
    : '';
  const frame =
    style.frame === 'none'
      ? ''
      : (box ? `<rect x="0.5" y="0.5" width="${n(outer - 1)}" height="${n(height - 1)}" rx="2" fill="none" stroke="${style.frameColor}" stroke-width="1"/>` : '') +
        (label
          ? `<rect x="${box ? 0 : m}" y="${n(height - label)}" width="${n(box ? outer : size)}" height="${n(label)}" rx="${box ? 0 : 1}" fill="${style.frameColor}"/>` +
            `<text x="${n(outer / 2)}" y="${n(height - label / 2)}" fill="${textColor}" font-family="system-ui, sans-serif" font-weight="700" font-size="${n(label * 0.55)}" text-anchor="middle" dominant-baseline="central">${xml(style.frameText.trim())}</text>`
          : '');
  // A background picture shows through a light veil, so dark dots on it keep enough contrast.
  const background =
    (style.image ? `<image href="${xml(style.image)}" width="${n(outer)}" height="${n(height)}" preserveAspectRatio="xMidYMid slice"/>` : '') +
    (style.background || style.image
      ? `<rect width="${n(outer)}" height="${n(height)}" fill="${style.background || '#ffffff'}"${style.image ? ' fill-opacity="0.6"' : ''}${box ? ' rx="2"' : ''}/>`
      : '');

  return {
    width: outer,
    height,
    svg:
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n(outer)} ${n(height)}" shape-rendering="${style.dots === 'square' ? 'crispEdges' : 'geometricPrecision'}">` +
      (gradient ? `<defs>${gradient}</defs>` : '') +
      background +
      frame +
      `<g transform="translate(${n(m + pad)} ${n(m + pad)})"><path d="${dots}" fill="${fill}"/>${eyeMarks}${logo}</g>` +
      '</svg>',
  };
}

/** A rounded rectangle as an SVG path. */
const roundRect = (x: number, y: number, w: number, h: number, r: number) =>
  r
    ? `M${x + r} ${y}H${x + w - r}a${r} ${r} 0 0 1 ${r} ${r}V${y + h - r}a${r} ${r} 0 0 1 -${r} ${r}H${x + r}a${r} ${r} 0 0 1 -${r} -${r}V${y + r}a${r} ${r} 0 0 1 ${r} -${r}z`
    : `M${x} ${y}H${x + w}V${y + h}H${x}z`;

/**
 * The code as a one-page PDF drawn with real vector shapes, so it stays sharp at any print size;
 * `width` is in points. Null for what a PDF page can't draw the same way (a colour gradient, a
 * background picture, or label text outside the standard PDF fonts): use a high-resolution image then.
 */
export async function pdf(text: string, style: Style, width: number): Promise<Uint8Array | null> {
  const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib');
  const caption = style.frameText.trim();
  if (style.gradient !== 'none' || style.image || (style.frame !== 'none' && caption.replace(/[\x20-\x7e\xa0-\xff]/g, ''))) return null;
  const { dots, eyes, frameR, ballR, logoAt, logoSide, m, box, pad, label, outer, height, textColor } = layout(text, style);
  const k = width / outer;
  const doc = await PDFDocument.create();
  const page = doc.addPage([width, height * k]);
  const colour = (hex: string) => rgb(...([1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number]));
  // drawSvgPath takes SVG coordinates (y down) from a top-left origin, scaled from modules to points.
  const draw = (d: string, at: number, fill?: string, stroke?: string) =>
    page.drawSvgPath(d, { x: at * k, y: page.getHeight() - at * k, scale: k, color: fill ? colour(fill) : undefined, borderColor: stroke ? colour(stroke) : undefined, borderWidth: stroke ? 1 : undefined });

  if (style.background) draw(roundRect(0, 0, outer, height, box ? 2 : 0), 0, style.background);
  if (box) draw(roundRect(0.5, 0.5, outer - 1, height - 1, 2), 0, undefined, style.frameColor);
  if (label) {
    draw(roundRect(box ? 0 : m, height - label, box ? outer : outer - 2 * m, label, box ? 0 : 1), 0, style.frameColor);
    const font = await doc.embedFont(StandardFonts.HelveticaBold);
    const size = label * 0.55 * k;
    page.drawText(caption, {
      x: (outer * k - font.widthOfTextAtSize(caption, size)) / 2,
      y: (label / 2) * k - font.heightAtSize(size, { descender: false }) / 2,
      size,
      font,
      color: colour(textColor),
    });
  }
  const at = m + pad;
  draw(dots, at, style.color);
  for (const [x, y] of eyes) {
    draw(roundRect(x + 0.5, y + 0.5, 6, 6, frameR), at, undefined, style.eyeColor);
    draw(roundRect(x + 2, y + 2, 3, 3, ballR), at, style.eyeColor);
  }
  if (style.logo) {
    const bytes = Uint8Array.from(atob(style.logo.slice(style.logo.indexOf(',') + 1)), (c) => c.charCodeAt(0));
    const image = style.logo.startsWith('data:image/png') ? await doc.embedPng(bytes) : await doc.embedJpg(bytes);
    // preserveAspectRatio="xMidYMid meet", as in the SVG.
    const room = logoSide - 0.3;
    const fit = Math.min(room / image.width, room / image.height);
    const [w, h] = [image.width * fit, image.height * fit];
    const [x, y] = [at + logoAt + 0.15 + (room - w) / 2, at + logoAt + 0.15 + (room - h) / 2];
    page.drawImage(image, { x: x * k, y: page.getHeight() - (y + h) * k, width: w * k, height: h * k });
  }
  return doc.save();
}
