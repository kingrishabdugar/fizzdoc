// Shared by "Add image to PDF" and "Sign PDF": shows the pages, places one image on them
// (click, drag, corner resize, arrow keys) and turns the placement into PDF points.
import './place-on-page.css';
import { openPdf, type Output } from '../engine/local';
import { stampBox, type StampPlacement } from '../engine/stamp';
import { t } from '../i18n';

interface PlacementFractions { page: number; x: number; y: number; width: number; height: number } // fractions of the displayed page

export async function openPagePlacer(
  file: File,
  labels: 'stamp' | 'sign',
  /** False when there is nothing to place yet; otherwise resolves once the image is known to be good or bad. */
  ready: () => false | Promise<boolean>,
  onChange?: () => void,
) {
  const doc = await openPdf(file);
  const sizes: { width: number; height: number }[] = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const page = await doc.getPage(n);
    const v = page.getViewport({ scale: 1 });
    // The viewport is scaled by /UserUnit, but placements are saved in the page's
    // own points, so divide it back out or the stamp lands at the wrong size.
    sizes.push({ width: v.width / page.userUnit, height: v.height / page.userUnit });
  }
  let imageUrl = '';
  let aspect = 1;
  let placement: PlacementFractions | undefined;
  let allPages = false;
  let generation = 0; // bumped on every edit, so a save can tell it went stale mid-flight

  const all = document.createElement('label');
  all.className = 'check';
  const allBox = document.createElement('input');
  allBox.type = 'checkbox';
  all.append(allBox, document.createTextNode(` ${t(`${labels}.allPages`)}`));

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
  // The placement as fractions of one page's displayed size. On pages of a different
  // shape this differs from the saved fractions, and dragging must start from what
  // is on screen, or the box stops short and leaves a dead zone.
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
  const changed = () => {
    generation++;
    onChange?.();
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
    // Rebuilding the boxes must not drop keyboard focus (it did when the image changed).
    const active = document.activeElement as HTMLElement | null;
    const focusedPage = active?.classList.contains('stamp-box') ? overlays.findIndex((o) => o.contains(active)) : -1;
    overlays.forEach((overlay, page) => {
      overlay.tabIndex = placement ? -1 : 0;
      overlay.replaceChildren();
      if (!placement || !imageUrl || (!allPages && placement.page !== page)) return;
      const box = document.createElement('div');
      box.className = 'stamp-box';
      box.tabIndex = !allPages || page === placement.page ? 0 : -1; // one tab stop when applied to all pages
      box.setAttribute('role', 'group');
      box.setAttribute('aria-label', t(`${labels}.keys`));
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
        overlays[page].querySelector<HTMLElement>('.stamp-box')?.focus();
      });
    });
    if (focusedPage >= 0 && document.activeElement !== overlays[focusedPage].querySelector('.stamp-box'))
      (overlays[focusedPage].querySelector<HTMLElement>('.stamp-box') ??
        overlays[placement?.page ?? 0]?.querySelector<HTMLElement>('.stamp-box'))?.focus({ preventScroll: true });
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
          // Pulling the corner down resizes too, not only pulling it sideways:
          // follow whichever way the pointer moved more.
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
      // Wait for the image to load, so its real ratio is used, not the last one's.
      if (!(await ready())) return;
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
      changed();
      drawStamp();
      // Focus the box so arrow keys work straight after placing.
      overlay.querySelector<HTMLElement>('.stamp-box')?.focus({ preventScroll: true });
    };
    overlay.tabIndex = 0;
    overlay.setAttribute('role', 'button');
    overlay.setAttribute('aria-label', t(`${labels}.page`, { n }));
    overlay.addEventListener('keydown', (event) => {
      if ((event.key !== 'Enter' && event.key !== ' ') || !ready()) return;
      event.preventDefault();
      const rect = overlay.getBoundingClientRect();
      void place(rect.left + rect.width / 2, rect.top + rect.height / 2);
    });
    overlay.addEventListener('pointerdown', (event) => {
      if (event.button !== 0 || !ready()) return; // right/middle click must not place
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
  allBox.addEventListener('change', () => {
    allPages = allBox.checked;
    changed();
    drawStamp();
  });

  return {
    all,
    pagesEl,
    changed,
    isPlaced: () => !!placement,
    /** Shows this image in the box, keeping its place and width. An empty url hides the box. */
    setImage(url: string, ratio = aspect) {
      imageUrl = url;
      aspect = ratio;
      if (placement) placement = { ...fittedOn(placement.page), page: placement.page };
      drawStamp();
    },
    clear() {
      imageUrl = '';
      placement = undefined;
      drawStamp();
    },
    focusBox() {
      if (placement) overlays[placement.page].querySelector<HTMLElement>('.stamp-box')?.focus({ preventScroll: true });
    },
    // The editor stays usable while saving. If the placement or image changes
    // mid-save, that result no longer matches the preview, so save again
    // with the latest state instead of handing back a stale download.
    async save(settled: () => Promise<void>, stamp: (placements: StampPlacement[]) => Promise<Output>): Promise<Output> {
      for (;;) {
        const atGeneration = generation;
        // Saving before the image finished loading would use a stale ratio.
        await settled();
        if (atGeneration !== generation) continue;
        const at = placement;
        const pages = !at ? [] : allPages ? sizes.map((_, page) => page) : [at.page];
        try {
          const output = await stamp(pages.map((page) => ({ page, ...stampBox(at!, sizes[page], aspect) })));
          if (atGeneration === generation) return output;
        } catch (error) {
          // The image changed mid-save and the old one failed: retry with the new
          // state instead of showing an error for a file no longer chosen.
          if (atGeneration === generation) throw error;
        }
      }
    },
    destroy() {
      observer.disconnect();
      void doc.loadingTask.destroy();
    },
  };
}
