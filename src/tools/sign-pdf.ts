// "Sign PDF": draw or type a signature, click a page to place it, drag to move,
// pull the corner to resize. Save embeds the transparent PNG with pdf-lib (engine/sign.ts).
import '@fontsource/kalam/700.css';
import './sign-pdf.css';
import { LocalError, openPdf, type Output } from '../engine/local';
import { stampBox } from '../engine/stamp';
import { t } from '../i18n';

interface PlacementFractions { page: number; x: number; y: number; width: number; height: number } // fractions of the displayed page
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
  const doc = await openPdf(file);
  const sizes: { width: number; height: number }[] = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const page = await doc.getPage(n);
    const v = page.getViewport({ scale: 1 });
    // The viewport is scaled by /UserUnit, but placements are saved in the page's
    // own points, so divide it back out or the signature lands at the wrong size.
    sizes.push({ width: v.width / page.userUnit, height: v.height / page.userUnit });
  }

  let signature: File | undefined;
  let signatureUrl = '';
  let objectUrl = '';
  let aspect = 1;
  let placement: PlacementFractions | undefined;
  let allPages = false;
  let generation = 0; // bumped on every edit, so a save can tell it went stale mid-flight
  let signatureSeq = 0;
  let pendingRefresh: Promise<void> = Promise.resolve();
  let destroyed = false;
  let mode: 'draw' | 'type' = 'draw';
  let hasInk = false;
  let activePointer: number | undefined;
  let lastPoint: { x: number; y: number } | undefined;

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
  bar.className = 'sign-bar';
  const all = document.createElement('label');
  all.className = 'check';
  const allBox = document.createElement('input');
  allBox.type = 'checkbox';
  all.append(allBox, document.createTextNode(` ${t('sign.allPages')}`));
  const hint = document.createElement('span');
  hint.className = 'hint';
  hint.textContent = t('sign.hint');
  bar.append(all, hint);

  const pagesEl = document.createElement('div');
  pagesEl.className = 'sign-pages';
  const overlays: HTMLElement[] = [];

  const changed = () => {
    generation++;
    hooks.onChange?.();
  };
  const setHint = () => {
    hint.textContent = signature ? t('sign.placed') : t('sign.hint');
  };
  const updateClear = () => {
    clearBtn.disabled = mode === 'draw' ? !hasInk : !typeInput.value;
  };

  // ---- placement ----
  // Puts a box at the placement on its page. On other pages the height comes from
  // the signature ratio again, same as saving does, so the preview is not stretched
  // on pages of a different shape.
  const positionBox = (box: HTMLElement, page: number) => {
    if (!placement) return;
    const fitted = stampBox(placement, sizes[page], aspect);
    box.style.left = `${(fitted.x / sizes[page].width) * 100}%`;
    box.style.top = `${(fitted.y / sizes[page].height) * 100}%`;
    box.style.width = `${(fitted.width / sizes[page].width) * 100}%`;
    box.style.height = `${(fitted.height / sizes[page].height) * 100}%`;
  };
  // The placement as fractions of one page's displayed size. On pages of a
  // different shape this differs from the saved fractions, and dragging must start
  // from what is on screen, or the box stops short and leaves a dead zone.
  const fittedOn = (page: number): PlacementFractions => {
    const fitted = stampBox(placement!, sizes[page], aspect);
    return {
      page,
      x: fitted.x / sizes[page].width,
      y: fitted.y / sizes[page].height,
      width: fitted.width / sizes[page].width,
      height: fitted.height / sizes[page].height,
    };
  };
  const positionBoxes = () => {
    overlays.forEach((overlay, page) => {
      const box = overlay.querySelector<HTMLElement>('.sign-box');
      if (box) positionBox(box, page);
    });
  };

  const drawStamp = () => {
    // Rebuilding the boxes must not drop keyboard focus (it did when the image changed).
    const active = document.activeElement as HTMLElement | null;
    const focusedPage = active?.classList.contains('sign-box') ? overlays.findIndex((o) => o.contains(active)) : -1;
    overlays.forEach((overlay, page) => {
      overlay.tabIndex = placement ? -1 : 0;
      overlay.replaceChildren();
      if (!placement || (!allPages && placement.page !== page)) return;
      const box = document.createElement('div');
      box.className = 'sign-box';
      box.tabIndex = !allPages || page === placement.page ? 0 : -1; // one tab stop when applied to all pages
      box.setAttribute('role', 'group');
      box.setAttribute('aria-label', t('sign.keys'));
      positionBox(box, page);
      if (signatureUrl) {
        const img = document.createElement('img');
        img.src = signatureUrl;
        img.alt = '';
        img.draggable = false;
        box.append(img);
      }
      const handle = document.createElement('span');
      handle.className = 'sign-handle';
      box.append(handle);
      overlay.append(box);
      drag(box, overlay, page, false);
      drag(handle, overlay, page, true);
      // Without a pointer: arrow keys move the box, Shift for bigger steps.
      box.addEventListener('keydown', (event) => {
        if (!placement) return;
        const here = fittedOn(page);
        const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
        if (step) {
          event.preventDefault();
          const by = event.shiftKey ? 0.05 : 0.01;
          here.x = Math.min(1 - here.width, Math.max(0, here.x + step[0] * by));
          here.y = Math.min(1 - here.height, Math.max(0, here.y + step[1] * by));
        } else if (event.key === '+' || event.key === '=' || event.key === '-' || event.key === '_') {
          event.preventDefault();
          const widest = Math.min(1 - here.x, ((1 - here.y) * aspect * sizes[page].height) / sizes[page].width);
          const by = (event.key === '+' || event.key === '=' ? 1 : -1) * (event.shiftKey ? 0.05 : 0.01);
          here.width = Math.min(widest, Math.max(Math.min(0.03, widest), here.width + by));
          here.height = (here.width * sizes[page].width) / aspect / sizes[page].height;
        } else return;
        placement = { ...here, page: placement.page };
        changed();
        drawStamp();
        overlays[page].querySelector<HTMLElement>('.sign-box')?.focus();
      });
    });
    if (focusedPage >= 0 && document.activeElement !== overlays[focusedPage].querySelector('.sign-box'))
      (overlays[focusedPage].querySelector<HTMLElement>('.sign-box') ??
        overlays[placement?.page ?? 0]?.querySelector<HTMLElement>('.sign-box'))?.focus({ preventScroll: true });
  };

  function drag(el: HTMLElement, overlay: HTMLElement, page: number, resize: boolean) {
    el.addEventListener('pointerdown', (event) => {
      if (!placement || event.button !== 0) return; // right/middle click is not a drag
      event.preventDefault();
      event.stopPropagation();
      el.setPointerCapture(event.pointerId);
      const rect = overlay.getBoundingClientRect();
      const start = { ...fittedOn(page), px: event.clientX, py: event.clientY };
      const move = (e: PointerEvent) => {
        if (e.pointerId !== event.pointerId) return; // a second finger is not this drag
        const dx = (e.clientX - start.px) / rect.width;
        const dy = (e.clientY - start.py) / rect.height;
        if (resize) {
          // Clamp the height as well as the width, so a tall image cannot be pulled
          // past the bottom of the page. Height follows from the width and the ratio.
          const widest = Math.min(1 - start.x, ((1 - start.y) * aspect * sizes[page].height) / sizes[page].width);
          // Follow the pointer along the box's diagonal, so pulling down, sideways or
          // diagonally all resize smoothly instead of jumping at 45 degrees.
          const wPx = start.width * rect.width;
          const hPx = start.height * rect.height;
          const along = ((e.clientX - start.px) * wPx + (e.clientY - start.py) * hPx) / (wPx * wPx + hPx * hPx);
          const wanted = start.width + (along * wPx) / rect.width;
          placement!.x = start.x;
          placement!.y = start.y;
          placement!.width = Math.min(widest, Math.max(Math.min(0.03, widest), wanted));
          placement!.height = (placement!.width * sizes[page].width) / aspect / sizes[page].height;
        } else {
          placement!.x = Math.min(1 - start.width, Math.max(0, start.x + dx));
          placement!.y = Math.min(1 - start.height, Math.max(0, start.y + dy));
        }
        placement!.page = resize || !allPages ? page : placement!.page;
        changed();
        positionBoxes();
      };
      const up = (e: PointerEvent) => {
        if (e.pointerId !== event.pointerId) return;
        el.removeEventListener('pointermove', move);
        el.removeEventListener('pointerup', up);
        el.removeEventListener('pointercancel', up);
        // Keep the keyboard on the box, so arrow keys work straight after a drag.
        overlays[page].querySelector<HTMLElement>('.sign-box')?.focus({ preventScroll: true });
      };
      el.addEventListener('pointermove', move);
      el.addEventListener('pointerup', up);
      el.addEventListener('pointercancel', up);
    });
  }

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
      if (placement) {
        if (hadSignature) {
          changed();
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
      signatureUrl = '';
      changed();
      drawStamp();
      setHint();
      return;
    }
    signature = next.file;
    if (objectUrl) URL.revokeObjectURL(objectUrl);
    objectUrl = URL.createObjectURL(next.file);
    signatureUrl = objectUrl;
    aspect = next.width / next.height;
    if (placement) placement = { ...fittedOn(placement.page), page: placement.page };
    previewImg.src = signatureUrl;
    preview.hidden = false;
    changed();
    drawStamp();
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

  // ---- page rendering and placement ----
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        observer.unobserve(entry.target);
        void draw(entry.target as HTMLCanvasElement);
      }
    },
    { rootMargin: '800px 0px' },
  );
  const draw = async (canvas: HTMLCanvasElement) => {
    const page = await doc.getPage(Number(canvas.dataset.page));
    const natural = page.getViewport({ scale: 1 });
    const dpr = Math.min(devicePixelRatio || 1, 2);
    const viewport = page.getViewport({ scale: (Math.min(pagesEl.clientWidth, natural.width * 1.5) / natural.width) * dpr });
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    canvas.style.aspectRatio = `${viewport.width} / ${viewport.height}`;
    await page.render({ canvas, canvasContext: canvas.getContext('2d')!, viewport }).promise;
  };

  for (let n = 1; n <= doc.numPages; n++) {
    const wrap = document.createElement('div');
    wrap.className = 'sign-page';
    const canvas = document.createElement('canvas');
    canvas.dataset.page = String(n);
    canvas.style.aspectRatio = `${sizes[n - 1].width} / ${sizes[n - 1].height}`;
    const overlay = document.createElement('div');
    overlay.className = 'sign-overlay';
    const place = async (clientX: number, clientY: number) => {
      // A click straight after drawing or typing may arrive before the PNG is trimmed.
      await pendingRefresh;
      if (!signature || destroyed) return;
      const rect = overlay.getBoundingClientRect();
      // A tall signature starts narrower, so its height still fits the page.
      const width = Math.min(0.25, (aspect * sizes[n - 1].height) / sizes[n - 1].width);
      const height = (width * sizes[n - 1].width) / aspect / sizes[n - 1].height;
      placement = {
        page: n - 1,
        x: Math.min(1 - width, Math.max(0, (clientX - rect.left) / rect.width - width / 2)),
        y: Math.min(1 - height, Math.max(0, (clientY - rect.top) / rect.height - height / 2)),
        width,
        height,
      };
      changed();
      drawStamp();
      // Focus the box so arrow keys work straight after placing.
      overlay.querySelector<HTMLElement>('.sign-box')?.focus({ preventScroll: true });
    };
    overlay.tabIndex = 0;
    overlay.setAttribute('role', 'button');
    overlay.setAttribute('aria-label', t('sign.page', { n }));
    overlay.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      event.preventDefault();
      const rect = overlay.getBoundingClientRect();
      void place(rect.left + rect.width / 2, rect.top + rect.height / 2);
    });
    overlay.addEventListener('pointerdown', (event) => {
      if (event.button !== 0) return; // right/middle click must not place
      if (event.pointerType !== 'touch') {
        // Stop the browser moving focus to the page body, so the box keeps it.
        event.preventDefault();
        void place(event.clientX, event.clientY);
        return;
      }
      // Touch: a tap places, a swipe scrolls. Placing on touch-down would move the
      // signature every time someone scrolls over the page, so wait for the finger to lift.
      const startX = event.clientX;
      const startY = event.clientY;
      const done = (e: PointerEvent) => {
        if (e.pointerId !== event.pointerId) return;
        overlay.removeEventListener('pointerup', done);
        overlay.removeEventListener('pointercancel', done);
        if (e.type === 'pointerup' && Math.hypot(e.clientX - startX, e.clientY - startY) < 8) void place(e.clientX, e.clientY);
      };
      overlay.addEventListener('pointerup', done);
      overlay.addEventListener('pointercancel', done);
    });
    overlays.push(overlay);
    wrap.append(canvas, overlay);
    pagesEl.append(wrap);
    observer.observe(canvas);
  }
  if (hooks.isCurrent && !hooks.isCurrent()) {
    observer.disconnect();
    void doc.loadingTask.destroy();
    viewer.classList.remove('sign');
    return { save: async () => { throw new LocalError('NO_SIGNATURE'); }, destroy() {} };
  }
  viewer.replaceChildren(pad, bar, pagesEl);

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
  allBox.addEventListener('change', () => {
    allPages = allBox.checked;
    changed();
    drawStamp();
  });

  return {
    async save(): Promise<Output> {
      // The editor stays usable while saving. If the signature or placement
      // changes mid-save, that result no longer matches the preview, so save again
      // with the latest state instead of handing back a stale download.
      for (;;) {
        await pendingRefresh;
        if (destroyed) throw new LocalError('NO_SIGNATURE');
        const atGeneration = generation;
        if (!signature || !placement) throw new LocalError('NO_SIGNATURE');
        const chosen = signature;
        const at = placement;
        const ratio = aspect;
        const pages = allPages ? sizes.map((_, page) => page) : [at.page];
        const placements = pages.map((page) => ({ page, ...stampBox(at, sizes[page], ratio) }));
        try {
          const output = await (await import('../engine/sign')).signPdf(file, chosen, placements);
          if (atGeneration === generation) return output;
        } catch (error) {
          // The signature changed mid-save and the old one failed: retry with the new
          // state instead of showing an error for a file no longer chosen.
          if (atGeneration === generation) throw error;
        }
      }
    },
    destroy() {
      destroyed = true;
      signatureSeq++;
      observer.disconnect();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      objectUrl = '';
      void doc.loadingTask.destroy();
      viewer.classList.remove('sign');
    },
  };
}
