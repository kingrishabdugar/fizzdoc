// Video Merge, Speed, Reverse & Reels/Shorts Aspect Editor UI.
import {
  estimateMergeMemoryRisk,
  inspectClips,
  mergeAndTransformVideos,
  type AspectPreset,
  type FitMode,
} from '../engine/video-merge';
import type { Output } from '../engine/local';

import { bringIntoView, element as el } from './editor-ui';

export async function openVideoMerge(initialFiles: File[], root: HTMLElement, preset: Record<string, string> = {}) {
  let currentFiles = [...initialFiles];
  const wrap = el('div', 'video-merge');
  const metaLine = el('p', 'hint', 'Inspecting clips…');
  const warningLine = el('p', 'status');
  warningLine.setAttribute('role', 'status');
  warningLine.hidden = true;

  const controls = el('div', 'options');

  const aspectLabel = el('label', '', 'Canvas / Aspect');
  const aspectSelect = el('select');
  const defaultAspect = (preset.aspect as AspectPreset) || 'original';
  for (const [val, label] of [
    ['original', 'Original size'],
    ['9:16', 'Reels / Shorts (9:16)'],
    ['1:1', 'Square (1:1)'],
    ['4:5', 'Instagram Portrait (4:5)'],
    ['16:9', 'Widescreen (16:9)'],
  ] as const) {
    aspectSelect.append(Object.assign(el('option', '', label), { value: val, selected: val === defaultAspect }));
  }
  aspectLabel.append(aspectSelect);

  const fitLabel = el('label', '', 'Framing');
  const fitSelect = el('select');
  for (const [val, label] of [
    ['crop', 'Crop to fill'],
    ['pad', 'Fit with background pad'],
  ] as const) {
    fitSelect.append(Object.assign(el('option', '', label), { value: val }));
  }
  fitLabel.append(fitSelect);

  const padLabel = el('label', '', 'Pad colour');
  const padInput = Object.assign(el('input'), { type: 'color', value: '#000000' });
  padLabel.append(padInput);

  const speedLabel = el('label', '', 'Speed');
  const speedSelect = el('select');
  for (const [val, label] of [
    ['0.25', '0.25× (very slow)'],
    ['0.5', '0.5× (slow-mo)'],
    ['0.75', '0.75×'],
    ['1', '1× (normal)'],
    ['1.25', '1.25×'],
    ['1.5', '1.5×'],
    ['2', '2× (fast)'],
    ['4', '4× (timelapse)'],
  ] as const) {
    speedSelect.append(Object.assign(el('option', '', label), { value: val, selected: val === '1' }));
  }
  speedLabel.append(speedSelect);

  const reverseLabel = el('label', 'check');
  const reverseInput = Object.assign(el('input'), { type: 'checkbox' });
  reverseLabel.append(reverseInput, ' Reverse playback');

  const muteLabel = el('label', 'check');
  const muteInput = Object.assign(el('input'), { type: 'checkbox' });
  muteLabel.append(muteInput, ' Mute audio');

  const capLabel = el('label', '', 'Max resolution');
  const capSelect = el('select');
  for (const [val, label] of [
    ['0', 'Original'],
    ['720', '720p (lighter on phones)'],
    ['480', '480p (smallest)'],
  ] as const) {
    capSelect.append(Object.assign(el('option', '', label), { value: val }));
  }
  capLabel.append(capSelect);

  controls.append(aspectLabel, fitLabel, padLabel, speedLabel, reverseLabel, muteLabel, capLabel);
  wrap.append(metaLine, warningLine, controls);
  root.replaceChildren(wrap);
  bringIntoView(root);

  const syncPadVisibility = () => {
    padLabel.hidden = fitSelect.value !== 'pad';
  };
  fitSelect.onchange = syncPadVisibility;
  syncPadVisibility();

  const refreshMeta = async () => {
    if (!currentFiles.length) return;
    try {
      const metas = await inspectClips(currentFiles);
      const totalDur = metas.reduce((s, m) => s + m.duration, 0);
      const totalMb = (metas.reduce((s, m) => s + m.fileSize, 0) / (1024 * 1024)).toFixed(2);
      metaLine.textContent = `${metas.length} ${metas.length === 1 ? 'clip' : 'clips'} · ${totalDur.toFixed(1)}s total · ${totalMb} MB`;
      const deviceMemoryGb = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
      const risk = estimateMergeMemoryRisk({ clips: metas, reverse: reverseInput.checked, deviceMemoryGb });
      if (!risk.ok && risk.warning) {
        warningLine.textContent = risk.warning;
        warningLine.hidden = false;
        if (risk.suggestedMaxHeight && capSelect.value === '0') {
          capSelect.value = String(risk.suggestedMaxHeight);
        }
      } else {
        warningLine.hidden = true;
      }
    } catch {
      metaLine.textContent = `${currentFiles.length} file(s) ready`;
    }
  };

  reverseInput.onchange = () => void refreshMeta();
  await refreshMeta();

  return {
    async save(_options: Record<string, string>, onProgress: (fraction: number) => void): Promise<Output> {
      return mergeAndTransformVideos(currentFiles, {
        aspect: aspectSelect.value as AspectPreset,
        fit: fitSelect.value as FitMode,
        padColor: padInput.value,
        speed: Number(speedSelect.value),
        reverse: reverseInput.checked,
        mute: muteInput.checked,
        maxHeight: Number(capSelect.value) || undefined,
        onProgress,
      });
    },
    update(files: File[]) {
      currentFiles = [...files];
      void refreshMeta();
    },
    destroy() {
      root.innerHTML = '';
    },
  };
}
