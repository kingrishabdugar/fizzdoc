// "Add image to PDF": pick a PNG/JPG (logo, seal, signature), then place it on the pages
// (place-on-page.ts). Save draws it with pdf-lib (engine/stamp.ts).
import { LocalError, type Output } from '../engine/local';
import { stampImageInfo, withFixedPngCrc } from '../engine/stamp';
import { t } from '../i18n';
import { openPagePlacer } from './place-on-page';

export async function openStampEditor(
  file: File,
  viewer: HTMLElement,
  hooks: { isCurrent?: () => boolean; onChange?: () => void } = {},
) {
  let image: File | undefined;
  let objectUrl = '';
  let imageReady: Promise<void> = Promise.resolve();
  let imageBad = false;
  let chooseSeq = 0;
  const placer = await openPagePlacer(file, 'stamp', () => !!image && imageReady.then(() => !imageBad), hooks.onChange);

  viewer.classList.add('stamp');
  const bar = document.createElement('div');
  bar.className = 'stamp-bar';
  const pick = document.createElement('button');
  pick.type = 'button';
  pick.className = 'button';
  pick.textContent = t('stamp.choose');
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = 'image/png,image/jpeg';
  input.className = 'visually-hidden';
  input.tabIndex = -1;
  input.setAttribute('aria-hidden', 'true');
  pick.addEventListener('click', () => input.click());
  const hint = document.createElement('span');
  hint.className = 'hint';
  hint.textContent = t('stamp.hint');
  bar.append(pick, input, placer.all, hint);

  if (hooks.isCurrent && !hooks.isCurrent()) {
    placer.destroy();
    return { save: async () => { throw new LocalError('NO_STAMP'); }, destroy() {} };
  }
  viewer.replaceChildren(bar, placer.pagesEl);

  input.addEventListener('change', () => {
    const chosen = input.files?.[0];
    input.value = ''; // so choosing the same file again still fires change
    if (!chosen) return;
    const mine = ++chooseSeq;
    // The preview is hidden while the new image loads, which removes the box.
    // If the box had keyboard focus, it is handed back once the box is redrawn.
    const boxHadFocus = document.activeElement?.classList.contains('stamp-box') ?? false;
    image = chosen;
    imageBad = false;
    placer.changed();
    if (objectUrl) URL.revokeObjectURL(objectUrl);
    objectUrl = URL.createObjectURL(chosen);
    // Hide the old preview until this image loads; a broken file must not leave
    // the previous image on screen looking like it was chosen.
    placer.setImage('');
    imageReady = (async () => {
      // Check the file here, not at save time: GIF/WebP, a truncated PNG/JPEG and
      // other broken images are refused as soon as they are chosen.
      const bytes = new Uint8Array(await chosen.arrayBuffer());
      const info = stampImageInfo(bytes);
      // Decode only a small copy, to check the image is whole. A huge photo decoded
      // at full size just to learn its ratio can freeze or crash a phone tab; the
      // ratio itself comes from the header below.
      const probe = { imageOrientation: 'from-image', resizeWidth: 64, resizeHeight: 64, resizeQuality: 'low' } as const;
      let bitmap: ImageBitmap | undefined;
      try {
        if (info) bitmap = await createImageBitmap(chosen, probe);
      } catch {
        // createImageBitmap refuses PNGs with a wrong chunk CRC, like the
        // classic 1x1 transparent PNG, though the image itself is fine.
        // Repair the CRCs and try once more; genuinely broken data still fails.
        try {
          if (info?.kind === 'png')
            bitmap = await createImageBitmap(new Blob([withFixedPngCrc(bytes) as Uint8Array<ArrayBuffer>], { type: 'image/png' }), probe);
        } catch {
          bitmap = undefined;
        }
      }
      if (mine !== chooseSeq) {
        bitmap?.close();
        return;
      }
      if (!info || !bitmap) {
        imageBad = true;
        placer.clear();
        hint.textContent = t('error.BAD_IMAGE');
        pick.focus({ preventScroll: true });
        return;
      }
      bitmap.close();
      // EXIF orientations 5-8 turn the image sideways, so width and height swap.
      const sideways = info.orientation !== undefined && info.orientation >= 5 && info.orientation <= 8;
      const aspect = (sideways ? info.height : info.width) / Math.max(1, sideways ? info.width : info.height);
      placer.setImage(objectUrl, aspect);
      // Focus was lost to the page body when the box was hidden; give it back,
      // unless the user has since moved focus somewhere else on purpose.
      if (boxHadFocus && document.activeElement === document.body) placer.focusBox();
      hint.textContent = info.animated ? `${t('stamp.placed')} ${t('stamp.animated')}` : t('stamp.placed');
    })();
  });

  return {
    save: (): Promise<Output> =>
      placer.save(
        () => imageReady,
        async (placements) => {
          if (imageBad) throw new LocalError('BAD_IMAGE');
          if (!image) throw new LocalError('NO_STAMP');
          return (await import('../engine/stamp')).addImageStamp(file, image, placements);
        },
      ),
    destroy() {
      placer.destroy();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      viewer.classList.remove('stamp');
    },
  };
}
