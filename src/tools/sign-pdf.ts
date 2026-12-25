// "Sign PDF": draw or type a signature, click a page to place it, drag to move,
// pull the corner to resize. Save embeds the transparent PNG with pdf-lib (engine/sign.ts).
import '@fontsource/kalam/700.css';
import './sign-pdf.css';
import { LocalError, type Output } from '../engine/local';
import { t } from '../i18n';
import { openPagePlacer } from './place-on-page';

interface SignatureImage { file: File; width: number; height: number }

const DRAW_WIDTH = 720;
const DRAW_HEIGHT = 240;
const TYPE_SIZE = 128;
const TYPE_FONT = `700 ${TYPE_SIZE}px Kalam, cursive`;
const TRIM_PAD = 12;

/** Crops a transparent canvas to its visible ink and encodes the result as a PNG file. */
async function trimmedSignature(canvas: HTMLCanvasElement): Promise<SignatureImage | undefined> {
  const { width, height } = canvas;
  const data = canvas.getContext('2d')!.getImageData(0, 0, width, height).data;
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (data[(y * width + x) * 4 + 3] <= 4) continue;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  if (maxX < minX || maxY < minY) return undefined;
  const left = Math.max(0, minX - TRIM_PAD);
  const top = Math.max(0, minY - TRIM_PAD);
  const right = Math.min(width - 1, maxX + TRIM_PAD);
  const bottom = Math.min(height - 1, maxY + TRIM_PAD);
  const cropped = document.createElement('canvas');
  cropped.width = right - left + 1;
  cropped.height = bottom - top + 1;
  cropped.getContext('2d')!.drawImage(canvas, left, top, cropped.width, cropped.height, 0, 0, cropped.width, cropped.height);
  const blob = await new Promise<Blob | null>((resolve) => cropped.toBlob(resolve, 'image/png'));
  if (!blob) return undefined;
  return {
    file: new File([blob], 'signature.png', { type: 'image/png' }),
    width: cropped.width,
    height: cropped.height,
  };
}

/** Draws typed text in the bundled handwriting font on a transparent canvas. */
async function typedSignature(text: string): Promise<HTMLCanvasElement> {
  try {
    await document.fonts.load(`700 ${TYPE_SIZE}px Kalam`, text);
    await document.fonts.ready;
  } catch {
    // If the font API is unavailable, the canvas still renders with a local fallback.
  }
  const probe = document.createElement('canvas').getContext('2d')!;
  probe.font = TYPE_FONT;
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.ceil(probe.measureText(text).width) + TYPE_SIZE * 2);
  canvas.height = Math.ceil(TYPE_SIZE * 2);
  const context = canvas.getContext('2d')!;
  context.font = TYPE_FONT;
  context.fillStyle = '#111';
  context.textBaseline = 'alphabetic';
  context.fillText(text, TYPE_SIZE / 2, TYPE_SIZE * 1.25);
  return canvas;
}

export async function openSignEditor(
  file: File,
  viewer: HTMLElement,
  hooks: { isCurrent?: () => boolean; onChange?: () => void } = {},
) {
  let signature: File | undefined;
  let objectUrl = '';
  let signatureSeq = 0;
  let pendingRefresh: Promise<void> = Promise.resolve();
  let destroyed = false;
  let mode: 'draw' | 'type' = 'draw';
  let hasInk = false;
  let activePointer: number | undefined;
  let lastPoint: { x: number; y: number } | undefined;

  // A click straight after drawing or typing may arrive before the PNG is trimmed.
  const ready = () => pendingRefresh.then(() => !!signature && !destroyed);
  const placer = await openPagePlacer(file, 'sign', ready, hooks.onChange);

  viewer.classList.add('sign');

  // ---- signature pad ----
  const pad = document.createElement('div');
  pad.className = 'sign-pad';
  const tabs = document.createElement('div');
  tabs.className = 'sign-tabs';
  tabs.setAttribute('role', 'group');
  tabs.setAttribute('aria-label', t('sign.mode'));
  const drawTab = document.createElement('button');
  drawTab.type = 'button';
  drawTab.className = 'sign-tab';
  drawTab.textContent = t('sign.draw');
  drawTab.setAttribute('aria-pressed', 'true');
  const typeTab = document.createElement('button');
  typeTab.type = 'button';
  typeTab.className = 'sign-tab';
  typeTab.textContent = t('sign.type');
  typeTab.setAttribute('aria-pressed', 'false');
  tabs.append(drawTab, typeTab);

  const drawPane = document.createElement('div');
  drawPane.className = 'sign-pane';
  const padCanvas = document.createElement('canvas');
  padCanvas.className = 'sign-canvas';
  padCanvas.width = DRAW_WIDTH;
  padCanvas.height = DRAW_HEIGHT;
  padCanvas.setAttribute('role', 'img');
  padCanvas.setAttribute('aria-label', t('sign.drawLabel'));
  const padCtx = padCanvas.getContext('2d')!;
  padCtx.lineCap = 'round';
  padCtx.lineJoin = 'round';
  padCtx.lineWidth = 5;
  padCtx.strokeStyle = '#111';
  const drawHint = document.createElement('p');
  drawHint.className = 'sign-draw-hint';
  drawHint.textContent = t('sign.drawHint');
  drawPane.append(padCanvas, drawHint);

  const typePane = document.createElement('div');
  typePane.className = 'sign-pane';
  typePane.hidden = true;
  const typeLabel = document.createElement('label');
  typeLabel.className = 'sign-type-label';
  const typeText = document.createElement('span');
  typeText.textContent = t('sign.typeLabel');
  const typeInput = document.createElement('input');
  typeInput.type = 'text';
  typeInput.maxLength = 80;
  typeInput.autocomplete = 'name';
  typeInput.spellcheck = false;
  typeInput.placeholder = t('sign.typePlaceholder');
  typeLabel.append(typeText, typeInput);
  typePane.append(typeLabel);

  const foot = document.createElement('div');
  foot.className = 'sign-foot';
  const preview = document.createElement('div');
  preview.className = 'sign-preview';
  preview.hidden = true;
  const previewImg = document.createElement('img');
  previewImg.alt = t('sign.preview');
  previewImg.draggable = false;
  preview.append(previewImg);
  const clearBtn = document.createElement('button');
  clearBtn.type = 'button';
  clearBtn.className = 'button sign-clear';
  clearBtn.textContent = t('sign.clear');
  clearBtn.disabled = true;
  foot.append(preview, clearBtn);
  pad.append(tabs, drawPane, typePane, foot);

  const bar = document.createElement('div');
  bar.className = 'stamp-bar sign-bar';
  const hint = document.createElement('span');
  hint.className = 'hint';
  hint.textContent = t('sign.hint');
  bar.append(placer.all, hint);

  const setHint = () => {
    hint.textContent = signature ? t('sign.placed') : t('sign.hint');
  };
  const updateClear = () => {
    clearBtn.disabled = mode === 'draw' ? !hasInk : !typeInput.value;
  };

  // ---- signature image state ----
  const applySignature = (next: SignatureImage | undefined) => {
    if (destroyed) return;
    if (!next) {
      const hadSignature = Boolean(signature);
      signature = undefined;
      preview.hidden = true;
      previewImg.removeAttribute('src');
      // Keep the placed box (and its last preview) when the name is cleared for
      // retyping: the next signature updates it in place instead of deleting it.
      if (placer.isPlaced()) {
        if (hadSignature) {
          placer.changed();
          setHint();
        }
        return;
      }
      if (!hadSignature && !objectUrl) {
        setHint();
        return;
      }
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      objectUrl = '';
      placer.changed();
      placer.clear();
      setHint();
      return;
    }
    signature = next.file;
    if (objectUrl) URL.revokeObjectURL(objectUrl);
    objectUrl = URL.createObjectURL(next.file);
    previewImg.src = objectUrl;
    preview.hidden = false;
    placer.changed();
    placer.setImage(objectUrl, next.width / next.height);
    setHint();
  };

  const refreshSignature = () => {
    const mine = ++signatureSeq;
    pendingRefresh = (async () => {
      let next: SignatureImage | undefined;
      if (mode === 'draw') {
        if (hasInk) next = await trimmedSignature(padCanvas);
      } else {
        const text = typeInput.value.trim();
        if (text && !destroyed) next = await trimmedSignature(await typedSignature(text));
      }
      if (destroyed || mine !== signatureSeq) return;
      applySignature(next);
    })();
    return pendingRefresh;
  };

  const setMode = (next: 'draw' | 'type') => {
    if (mode === next) return;
    mode = next;
    drawTab.setAttribute('aria-pressed', String(mode === 'draw'));
    typeTab.setAttribute('aria-pressed', String(mode === 'type'));
    drawPane.hidden = mode !== 'draw';
    typePane.hidden = mode !== 'type';
    updateClear();
    void refreshSignature();
  };

  if (hooks.isCurrent && !hooks.isCurrent()) {
    placer.destroy();
    viewer.classList.remove('sign');
    return { save: async () => { throw new LocalError('NO_SIGNATURE'); }, destroy() {} };
  }
  viewer.replaceChildren(pad, bar, placer.pagesEl);

  // ---- pad wiring ----
  const atCanvas = (event: PointerEvent) => {
    const rect = padCanvas.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * padCanvas.width,
      y: ((event.clientY - rect.top) / rect.height) * padCanvas.height,
    };
  };
  padCanvas.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || !event.isPrimary) return;
    event.preventDefault();
    padCanvas.setPointerCapture(event.pointerId);
    activePointer = event.pointerId;
    const point = atCanvas(event);
    lastPoint = point;
    padCtx.beginPath();
    padCtx.moveTo(point.x, point.y);
    padCtx.lineTo(point.x + 0.01, point.y);
    padCtx.stroke();
    if (!hasInk) {
      hasInk = true;
      updateClear();
    }
  });
  padCanvas.addEventListener('pointermove', (event) => {
    if (event.pointerId !== activePointer || !lastPoint) return;
    const point = atCanvas(event);
    padCtx.beginPath();
    padCtx.moveTo(lastPoint.x, lastPoint.y);
    padCtx.lineTo(point.x, point.y);
    padCtx.stroke();
    lastPoint = point;
  });
  const endStroke = (event: PointerEvent) => {
    if (event.pointerId !== activePointer) return;
    activePointer = undefined;
    lastPoint = undefined;
    if (hasInk) void refreshSignature();
  };
  padCanvas.addEventListener('pointerup', endStroke);
  padCanvas.addEventListener('pointercancel', endStroke);

  drawTab.addEventListener('click', () => setMode('draw'));
  typeTab.addEventListener('click', () => setMode('type'));
  typeInput.addEventListener('input', () => {
    updateClear();
    void refreshSignature();
  });
  clearBtn.addEventListener('click', () => {
    if (mode === 'draw') {
      padCtx.clearRect(0, 0, padCanvas.width, padCanvas.height);
      hasInk = false;
      activePointer = undefined;
      lastPoint = undefined;
    } else {
      typeInput.value = '';
    }
    updateClear();
    void refreshSignature();
  });

  return {
    save: (): Promise<Output> =>
      placer.save(
        () => pendingRefresh,
        async (placements) => {
          if (!signature || destroyed) throw new LocalError('NO_SIGNATURE');
          return (await import('../engine/sign')).signPdf(file, signature, placements);
        },
      ),
    destroy() {
      destroyed = true;
      signatureSeq++;
      placer.destroy();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      objectUrl = '';
      viewer.classList.remove('sign');
    },
  };
}
