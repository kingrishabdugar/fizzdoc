// Quick Video Editor UI: trim, mute, boost volume, rotate, extract audio, or compress to 16 MB for WhatsApp.
import {
  WHATSAPP_TARGET_BYTES,
  estimateMemoryRisk,
  inspectVideo,
  processVideoQuick,
  type AudioExtractFormat,
  type VideoQuickJob,
} from '../engine/video-quick';
import type { Output } from '../engine/local';

import { bringIntoView, element as el } from './editor-ui';

export async function openVideoQuick(file: File, root: HTMLElement, preset: Record<string, string> = {}) {
  const previewUrl = URL.createObjectURL(file);
  const info = await inspectVideo(file);
  const deviceMemoryGb = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  const risk = estimateMemoryRisk({ ...info, deviceMemoryGb });

  const wrap = el('div', 'video-quick');
  const video = Object.assign(el('video'), {
    src: previewUrl,
    controls: true,
    playsInline: true,
  });
  video.style.width = '100%';
  video.style.maxHeight = '360px';
  video.style.borderRadius = '10px';
  video.style.background = '#000';

  const mb = (info.fileSize / (1024 * 1024)).toFixed(2);
  const meta = el(
    'p',
    'hint',
    `${info.width}×${info.height} · ${info.duration.toFixed(1)}s · ${mb} MB · ${info.hasAudio ? 'Has audio' : 'No audio track'}`,
  );

  wrap.append(video, meta);

  if (!risk.ok && risk.warning) {
    const warn = el('p', 'status', risk.warning);
    warn.setAttribute('role', 'status');
    wrap.append(warn);
  }

  const controls = el('div', 'options');
  const defaultMode = preset.mode || 'trim';

  // Mode selector
  const modeLabel = el('label', '', 'Action');
  const modeSelect = el('select');
  for (const [val, label] of [
    ['trim', 'Trim & quick edit'],
    ['compress', 'Compress for WhatsApp (16 MB)'],
    ['extract-audio', 'Extract audio (M4A / MP3 / WAV)'],
  ] as const) {
    const opt = Object.assign(el('option', '', label), { value: val, selected: val === defaultMode });
    modeSelect.append(opt);
  }
  modeLabel.append(modeSelect);

  // Trim start / end
  const startLabel = el('label', '', 'Start (sec)');
  const startInput = Object.assign(el('input'), {
    type: 'number',
    min: '0',
    max: info.duration.toFixed(2),
    step: '0.1',
    value: '0',
  });
  startLabel.append(startInput);

  const endLabel = el('label', '', 'End (sec)');
  const endInput = Object.assign(el('input'), {
    type: 'number',
    min: '0.1',
    max: info.duration.toFixed(2),
    step: '0.1',
    value: info.duration.toFixed(2),
  });
  endLabel.append(endInput);

  const setStartBtn = Object.assign(el('button', 'button', 'Set start from playhead'), { type: 'button' as const });
  setStartBtn.onclick = () => {
    startInput.value = video.currentTime.toFixed(2);
  };
  const setEndBtn = Object.assign(el('button', 'button', 'Set end from playhead'), { type: 'button' as const });
  setEndBtn.onclick = () => {
    endInput.value = video.currentTime.toFixed(2);
  };

  // Rotate
  const rotLabel = el('label', '', 'Rotate');
  const rotSelect = el('select');
  for (const [val, label] of [
    ['0', 'None (0°)'],
    ['90', '90° clockwise'],
    ['180', '180°'],
    ['270', '270° clockwise'],
  ] as const) {
    rotSelect.append(Object.assign(el('option', '', label), { value: val }));
  }
  rotLabel.append(rotSelect);

  // Audio controls
  const muteLabel = el('label', 'check');
  const muteInput = Object.assign(el('input'), { type: 'checkbox' });
  muteLabel.append(muteInput, ' Mute audio');

  const volLabel = el('label', '', 'Volume: 100%');
  const volInput = Object.assign(el('input'), { type: 'range', min: '25', max: '400', step: '5', value: '100' });
  volInput.oninput = () => {
    volLabel.firstChild!.textContent = `Volume: ${volInput.value}%`;
  };
  volLabel.append(volInput);

  // Target size (MB) for compression
  const targetLabel = el('label', '', 'Target size (MB)');
  const targetInput = Object.assign(el('input'), {
    type: 'number',
    min: '1',
    max: '200',
    step: '1',
    value: '16',
  });
  targetLabel.append(targetInput);

  // Max resolution cap (helps avoid phone crashes on 1080p clips)
  const capLabel = el('label', '', 'Max resolution');
  const capSelect = el('select');
  for (const [val, label] of [
    ['0', 'Original'],
    ['720', '720p (lighter on phones)'],
    ['480', '480p (smallest)'],
  ] as const) {
    const opt = Object.assign(el('option', '', label), {
      value: val,
      selected: !risk.ok && risk.suggestedMaxHeight === Number(val),
    });
    capSelect.append(opt);
  }
  capLabel.append(capSelect);

  // Audio extract format
  const audioFmtLabel = el('label', '', 'Audio format');
  const audioFmtSelect = el('select');
  for (const [val, label] of [
    ['m4a', 'M4A (AAC)'],
    ['mp3', 'MP3'],
    ['wav', 'WAV (uncompressed)'],
  ] as const) {
    audioFmtSelect.append(Object.assign(el('option', '', label), { value: val }));
  }
  audioFmtLabel.append(audioFmtSelect);

  const playheadActions = el('div', 'actions');
  playheadActions.append(setStartBtn, setEndBtn);

  controls.append(
    modeLabel,
    startLabel,
    endLabel,
    rotLabel,
    muteLabel,
    volLabel,
    targetLabel,
    capLabel,
    audioFmtLabel,
  );
  wrap.append(playheadActions, controls);
  root.replaceChildren(wrap);
  bringIntoView(root);

  const syncVisibility = () => {
    const mode = modeSelect.value;
    const isAudio = mode === 'extract-audio';
    const isCompress = mode === 'compress';
    rotLabel.hidden = isAudio;
    muteLabel.hidden = isAudio;
    capLabel.hidden = isAudio;
    targetLabel.hidden = !isCompress;
    audioFmtLabel.hidden = !isAudio;
    volLabel.hidden = muteInput.checked && !isAudio;
  };
  modeSelect.onchange = syncVisibility;
  muteInput.onchange = syncVisibility;
  syncVisibility();

  return {
    async save(_options: Record<string, string>, onProgress: (fraction: number) => void): Promise<Output> {
      const mode = modeSelect.value;
      const startSec = Number(startInput.value);
      const endSec = Number(endInput.value);
      const maxHeight = Number(capSelect.value) || undefined;
      const job: VideoQuickJob = {
        startSec,
        endSec,
        volume: Number(volInput.value) / 100,
        onProgress,
      };
      if (mode === 'extract-audio') {
        job.extractAudio = audioFmtSelect.value as AudioExtractFormat;
      } else {
        job.mute = muteInput.checked;
        job.rotate = Number(rotSelect.value);
        job.maxHeight = maxHeight;
        if (mode === 'compress') {
          const targetMb = Math.max(1, Number(targetInput.value) || 16);
          job.targetBytes = targetMb === 16 ? WHATSAPP_TARGET_BYTES : Math.round(targetMb * 1024 * 1024);
        }
      }
      return processVideoQuick(file, job);
    },
    destroy() {
      root.innerHTML = '';
      URL.revokeObjectURL(previewUrl);
    },
  };
}
