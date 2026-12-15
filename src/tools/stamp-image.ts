// "Add image to PDF": pick a PNG/JPG (logo, seal, signature), click a page to place it,
// drag to move, drag the corner to resize. Save draws it with pdf-lib (engine/stamp.ts).
import './stamp-image.css';
import { LocalError, openPdf, type Output } from '../engine/local';
import { stampBox } from '../engine/stamp';
import { t } from '../i18n';

interface Placement { page: number; x: number; y: number; width: number; height: number } // fractions of the displayed page

export async function openStampEditor(file: File, viewer: HTMLElement) {
  const doc = await openPdf(file);
  const sizes: { width: number; height: number }[] = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const v = (await doc.getPage(n)).getViewport({ scale: 1 });
    sizes.push({ width: v.width, height: v.height });
  }
  let image: File | undefined;
  let imageUrl = ''; // set once the image has loaded, so a broken file never shows as a preview
  let objectUrl = '';
  let aspect = 1;
  let placement: Placement | undefined;
  let allPages = false;
  let imageReady: Promise<void> = Promise.resolve();
  let imageBad = false;
  let chooseSeq = 0;

  viewer.classList.add('stamp');
  const bar = document.createElement('div');
  bar.className = 'stamp-bar';
  const pick = document.createElement('label');
  pick.className = 'button';
  pick.textContent = t('stamp.choose');
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = 'image/png,image/jpeg';
  input.hidden = true;
  pick.append(input);
  const all = document.createElement('label');
  all.className = 'check';
  const allBox = document.createElement('input');
  allBox.type = 'checkbox';
  all.append(allBox, document.createTextNode(` ${t('stamp.allPages')}`));
  const hint = document.createElement('span');
  hint.className = 'hint';
  hint.textContent = t('stamp.hint');
  bar.append(pick, all, hint);

  const pagesEl = document.createElement('div');
  pagesEl.className = 'stamp-pages';
  const overlays: HTMLElement[] = [];

  // Puts a box at the placement on its page. On other pages the height comes from the
  // image ratio again, same as saving does, so the preview is not stretched on pages
  // of a different shape.
  const positionBox = (box: HTMLElement, page: number) => {
    if (!placement) return;
    const fitted = stampBox(placement, sizes[page], aspect);
    box.style.left = `${(fitted.x / sizes[page].width) * 100}%`;
    box.style.top = `${(fitted.y / sizes[page].height) * 100}%`;
    box.style.width = `${(fitted.width / sizes[page].width) * 100}%`;
    box.style.height = `${(fitted.height / sizes[page].height) * 100}%`;
  };
  // Moves the boxes already on screen without rebuilding them. Rebuilding mid-drag
  // would throw away the element holding the pointer, and the drag would stop.
  const positionBoxes = () => {
    overlays.forEach((overlay, page) => {
      const box = overlay.querySelector<HTMLElement>('.stamp-box');
      if (box) positionBox(box, page);
    });
  };

  const drawStamp = () => {
    overlays.forEach((overlay, page) => {
      overlay.replaceChildren();
      if (!placement || !imageUrl || (!allPages && placement.page !== page)) return;
      const box = document.createElement('div');
      box.className = 'stamp-box';
      box.tabIndex = 0;
      box.setAttribute('role', 'group');
      box.setAttribute('aria-label', t('stamp.keys'));
      positionBox(box, page);
      const img = document.createElement('img');
      img.src = imageUrl;
      img.alt = '';
      img.draggable = false;
      const handle = document.createElement('span');
      handle.className = 'stamp-handle';
      box.append(img, handle);
      overlay.append(box);
      drag(box, overlay, page, false);
      drag(handle, overlay, page, true);
      // Without a pointer: arrow keys move the box, Shift for bigger steps, like the photo editor.
      box.addEventListener('keydown', (event) => {
        const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
        if (!step || !placement) return;
        event.preventDefault();
        const by = event.shiftKey ? 0.05 : 0.01;
        placement.x = Math.min(1 - placement.width, Math.max(0, placement.x + step[0] * by));
        placement.y = Math.min(1 - placement.height, Math.max(0, placement.y + step[1] * by));
        drawStamp();
        overlays[page].querySelector<HTMLElement>('.stamp-box')?.focus();
      });
    });
  };

  function drag(el: HTMLElement, overlay: HTMLElement, page: number, resize: boolean) {
    el.addEventListener('pointerdown', (event) => {
      if (!placement) return;
      event.preventDefault();
      event.stopPropagation();
      el.setPointerCapture(event.pointerId);
      const rect = overlay.getBoundingClientRect();
      const start = { ...placement, px: event.clientX, py: event.clientY };
      const move = (e: PointerEvent) => {
        const dx = (e.clientX - start.px) / rect.width;
        const dy = (e.clientY - start.py) / rect.height;
        if (resize) {
          // Clamp the height as well as the width, so a tall image cannot be pulled
          // past the bottom of the page. Height follows from the width and the ratio.
          // Pulling the corner down resizes too, not only pulling it sideways:
          // follow whichever way the pointer moved more.
          const widest = Math.min(1 - start.x, ((1 - start.y) * aspect * sizes[page].height) / sizes[page].width);
          const byWidth = start.width + dx;
          const byHeight = ((start.height + dy) * aspect * sizes[page].height) / sizes[page].width;
          const wanted = Math.abs(e.clientY - start.py) > Math.abs(e.clientX - start.px) ? byHeight : byWidth;
          placement!.width = Math.min(widest, Math.max(Math.min(0.03, widest), wanted));
          placement!.height = (placement!.width * sizes[page].width) / aspect / sizes[page].height;
        } else {
          placement!.x = Math.min(1 - start.width, Math.max(0, start.x + dx));
          placement!.y = Math.min(1 - start.height, Math.max(0, start.y + dy));
        }
        positionBoxes();
      };
      const up = () => {
        el.removeEventListener('pointermove', move);
        el.removeEventListener('pointerup', up);
        el.removeEventListener('pointercancel', up);
        // Keep the keyboard on the box, so arrow keys work straight after a drag.
        overlays[page].querySelector<HTMLElement>('.stamp-box')?.focus({ preventScroll: true });
      };
      el.addEventListener('pointermove', move);
      el.addEventListener('pointerup', up);
      el.addEventListener('pointercancel', up);
    });
  }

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
    wrap.className = 'stamp-page';
    const canvas = document.createElement('canvas');
    canvas.dataset.page = String(n);
    canvas.style.aspectRatio = `${sizes[n - 1].width} / ${sizes[n - 1].height}`;
    const overlay = document.createElement('div');
    overlay.className = 'stamp-overlay';
    const place = async (clientX: number, clientY: number) => {
      if (!image) return;
      // Wait for the image to load, so its real ratio is used, not the last one's.
      await imageReady;
      if (!image || imageBad) return;
      const rect = overlay.getBoundingClientRect();
      // A tall image starts narrower, so its height still fits the page.
      const width = Math.min(0.25, (aspect * sizes[n - 1].height) / sizes[n - 1].width);
      const height = (width * sizes[n - 1].width) / aspect / sizes[n - 1].height;
      placement = {
        page: n - 1,
        x: Math.min(1 - width, Math.max(0, (clientX - rect.left) / rect.width - width / 2)),
        y: Math.min(1 - height, Math.max(0, (clientY - rect.top) / rect.height - height / 2)),
        width,
        height,
      };
      drawStamp();
      // Focus the box so arrow keys work straight after placing.
      overlay.querySelector<HTMLElement>('.stamp-box')?.focus({ preventScroll: true });
    };
    overlay.addEventListener('pointerdown', (event) => {
      if (!image) return;
      if (event.pointerType !== 'touch') {
        // Stop the browser moving focus to the page body, so the box keeps it.
        event.preventDefault();
        void place(event.clientX, event.clientY);
        return;
      }
      // Touch: a tap places, a swipe scrolls. Placing on touch-down would stamp
      // the page every time someone scrolls over it, so wait for the finger to lift.
      const startX = event.clientX;
      const startY = event.clientY;
      const done = (e: PointerEvent) => {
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
  viewer.replaceChildren(bar, pagesEl);

  input.addEventListener('change', () => {
    const chosen = input.files?.[0];
    if (!chosen) return;
    const mine = ++chooseSeq;
    image = chosen;
    imageBad = false;
    if (objectUrl) URL.revokeObjectURL(objectUrl);
    objectUrl = URL.createObjectURL(chosen);
    // Hide the old preview until this image loads; a broken file must not leave
    // the previous image on screen looking like it was chosen.
    imageUrl = '';
    drawStamp();
    imageReady = new Promise<void>((resolve) => {
      const probe = new Image();
      probe.onload = () => {
        if (mine === chooseSeq) {
          aspect = probe.naturalWidth / Math.max(1, probe.naturalHeight);
          imageUrl = objectUrl;
          if (placement) {
            const fitted = stampBox(placement, sizes[placement.page], aspect);
            placement.width = fitted.width / sizes[placement.page].width;
            placement.height = fitted.height / sizes[placement.page].height;
            placement.x = fitted.x / sizes[placement.page].width;
            placement.y = fitted.y / sizes[placement.page].height;
          }
          drawStamp();
          hint.textContent = t('stamp.placed');
        }
        resolve();
      };
      probe.onerror = () => {
        if (mine === chooseSeq) {
          imageBad = true;
          imageUrl = '';
          placement = undefined;
          drawStamp();
          hint.textContent = t('error.BAD_IMAGE');
        }
        resolve();
      };
      probe.src = objectUrl;
    });
  });
  allBox.addEventListener('change', () => {
    allPages = allBox.checked;
    drawStamp();
  });

  return {
    async save(): Promise<Output> {
      // Saving before the image finished loading would use a stale ratio.
      await imageReady;
      if (imageBad) throw new LocalError('BAD_IMAGE');
      if (!image || !placement) throw new LocalError('NO_STAMP');
      const at = placement;
      const pages = allPages ? sizes.map((_, page) => page) : [at.page];
      const placements = pages.map((page) => ({ page, ...stampBox(at, sizes[page], aspect) }));
      return (await import('../engine/stamp')).addImageStamp(file, image, placements);
    },
    destroy() {
      observer.disconnect();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      void doc.loadingTask.destroy();
      viewer.classList.remove('stamp');
    },
  };
}
