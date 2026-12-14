// "Add image to PDF": pick a PNG/JPG (logo, seal, signature), click a page to place it,
// drag to move, drag the corner to resize. Save draws it with pdf-lib (engine/stamp.ts).
import './stamp-image.css';
import { LocalError, openPdf, type Output } from '../engine/local';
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
  let imageUrl = '';
  let aspect = 1;
  let placement: Placement | undefined;
  let allPages = false;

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

  const drawStamp = () => {
    overlays.forEach((overlay, page) => {
      overlay.replaceChildren();
      if (!placement || !imageUrl || (!allPages && placement.page !== page)) return;
      const box = document.createElement('div');
      box.className = 'stamp-box';
      box.style.left = `${placement.x * 100}%`;
      box.style.top = `${placement.y * 100}%`;
      box.style.width = `${placement.width * 100}%`;
      box.style.height = `${placement.height * 100}%`;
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
          placement!.width = Math.min(1 - start.x, Math.max(0.03, start.width + dx));
          placement!.height = (placement!.width * sizes[page].width) / aspect / sizes[page].height;
        } else {
          placement!.x = Math.min(1 - start.width, Math.max(0, start.x + dx));
          placement!.y = Math.min(1 - start.height, Math.max(0, start.y + dy));
        }
        drawStamp();
      };
      const up = () => {
        el.removeEventListener('pointermove', move);
        el.removeEventListener('pointerup', up);
      };
      el.addEventListener('pointermove', move);
      el.addEventListener('pointerup', up);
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
    overlay.addEventListener('pointerdown', (event) => {
      if (!image) return;
      const rect = overlay.getBoundingClientRect();
      const width = 0.25;
      const height = (width * sizes[n - 1].width) / aspect / sizes[n - 1].height;
      placement = {
        page: n - 1,
        x: Math.min(1 - width, Math.max(0, (event.clientX - rect.left) / rect.width - width / 2)),
        y: Math.min(1 - height, Math.max(0, (event.clientY - rect.top) / rect.height - height / 2)),
        width,
        height,
      };
      drawStamp();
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
    image = chosen;
    if (imageUrl) URL.revokeObjectURL(imageUrl);
    imageUrl = URL.createObjectURL(chosen);
    const probe = new Image();
    probe.onload = () => {
      aspect = probe.naturalWidth / Math.max(1, probe.naturalHeight);
      if (placement) {
        placement.height = (placement.width * sizes[placement.page].width) / aspect / sizes[placement.page].height;
        drawStamp();
      }
    };
    probe.src = imageUrl;
    hint.textContent = t('stamp.placed');
  });
  allBox.addEventListener('change', () => {
    allPages = allBox.checked;
    drawStamp();
  });

  return {
    async save(): Promise<Output> {
      if (!image || !placement) throw new LocalError('NO_STAMP');
      const at = placement;
      const pages = allPages ? sizes.map((_, page) => page) : [at.page];
      const placements = pages.map((page) => ({
        page,
        x: at.x * sizes[page].width,
        y: at.y * sizes[page].height,
        width: at.width * sizes[page].width,
        height: at.height * sizes[page].height,
      }));
      return (await import('../engine/stamp')).addImageStamp(file, image, placements);
    },
    destroy() {
      observer.disconnect();
      if (imageUrl) URL.revokeObjectURL(imageUrl);
      void doc.loadingTask.destroy();
      viewer.classList.remove('stamp');
    },
  };
}
