// Video FX UI: filters, transitions, stickers, picture-in-picture, voice-over recorder, and voice changer.
import {
  estimateFxMemoryRisk,
  inspectFxVideo,
  renderVideoFx,
  type PipCorner,
  type TransitionKind,
  type VideoFilter,
  type VoiceEffect,
} from '../engine/video-fx';
import type { Output } from '../engine/local';

import { bringIntoView, element as el } from './editor-ui';

export async function openVideoFx(file: File, root: HTMLElement) {
  const previewUrl = URL.createObjectURL(file);
  const info = await inspectFxVideo(file);
  const deviceMemoryGb = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  const risk = estimateFxMemoryRisk({ ...info, deviceMemoryGb });

  const wrap = el('div', 'video-fx');
  const video = Object.assign(el('video'), { src: previewUrl, controls: true, playsInline: true });
  video.style.width = '100%';
  video.style.maxHeight = '340px';
  video.style.borderRadius = '10px';
  video.style.background = '#000';

  const mb = (info.fileSize / (1024 * 1024)).toFixed(2);
  const meta = el('p', 'hint', `${info.width}×${info.height} · ${info.duration.toFixed(1)}s · ${mb} MB`);
  const status = el('p', 'status');
  status.setAttribute('role', 'status');
  if (!risk.ok && risk.warning) status.textContent = risk.warning;
  wrap.append(video, meta, status);

  const controls = el('div', 'options');

  // Filter
  const filterLabel = el('label', '', 'Colour filter');
  const filterSelect = el('select');
  for (const [v, l] of [
    ['none', 'None'],
    ['bw', 'Black & white'],
    ['vintage', 'Vintage'],
    ['vivid', 'Vivid'],
    ['warm', 'Warm'],
    ['cool', 'Cool'],
    ['cinematic', 'Cinematic'],
  ] as const) {
    filterSelect.append(Object.assign(el('option', '', l), { value: v }));
  }
  filterLabel.append(filterSelect);

  // Transition
  const transLabel = el('label', '', 'Transition (in & out)');
  const transSelect = el('select');
  for (const [v, l] of [
    ['none', 'None'],
    ['fade', 'Fade'],
    ['wipe-left', 'Wipe left'],
    ['zoom', 'Zoom'],
  ] as const) {
    transSelect.append(Object.assign(el('option', '', l), { value: v }));
  }
  transLabel.append(transSelect);

  const transSecLabel = el('label', '', 'Transition length (s)');
  const transSecInput = Object.assign(el('input'), { type: 'number', min: '0', max: '5', step: '0.2', value: '0.8' });
  transSecLabel.append(transSecInput);

  // Sticker (emoji/text + optional PNG)
  const stickerLabel = el('label', '', 'Sticker (emoji or short text)');
  const stickerInput = Object.assign(el('input'), { type: 'text', placeholder: 'e.g. 🔥 or NEW' });
  stickerLabel.append(stickerInput);

  let stickerImage: File | null = null;
  const stickerImgLabel = el('label', '', 'Sticker image (optional PNG)');
  const stickerImgInput = Object.assign(el('input'), { type: 'file', accept: 'image/*' });
  stickerImgInput.onchange = () => (stickerImage = stickerImgInput.files?.[0] ?? null);
  stickerImgLabel.append(stickerImgInput);

  // Picture-in-Picture
  let pipFile: File | null = null;
  const pipLabel = el('label', '', 'Picture-in-Picture (video or image)');
  const pipInput = Object.assign(el('input'), { type: 'file', accept: 'video/*,image/*' });
  pipInput.onchange = () => (pipFile = pipInput.files?.[0] ?? null);
  pipLabel.append(pipInput);

  const pipCornerLabel = el('label', '', 'PiP corner');
  const pipCornerSelect = el('select');
  for (const [v, l] of [
    ['bottom-right', 'Bottom right'],
    ['bottom-left', 'Bottom left'],
    ['top-right', 'Top right'],
    ['top-left', 'Top left'],
  ] as const) {
    pipCornerSelect.append(Object.assign(el('option', '', l), { value: v }));
  }
  pipCornerLabel.append(pipCornerSelect);

  // Voice-over (record or upload) + Voice changer
  let voiceoverBlob: Blob | null = null;
  let recorder: MediaRecorder | null = null;
  let recStream: MediaStream | null = null;

  const recActions = el('div', 'actions');
  const recBtn = Object.assign(el('button', 'button', 'Record voice-over'), { type: 'button' as const });
  const stopRecBtn = Object.assign(el('button', 'button', 'Stop recording'), { type: 'button' as const });
  stopRecBtn.hidden = true;
  recActions.append(recBtn, stopRecBtn);

  recBtn.onclick = async () => {
    try {
      recStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const chunks: Blob[] = [];
      recorder = new MediaRecorder(recStream);
      recorder.ondataavailable = (e) => {
        if (e.data.size) chunks.push(e.data);
      };
      recorder.onstop = () => {
        voiceoverBlob = new Blob(chunks, { type: recorder?.mimeType || 'audio/webm' });
        recStream?.getTracks().forEach((t) => t.stop());
        recStream = null;
        recBtn.hidden = false;
        stopRecBtn.hidden = true;
        status.textContent = `Voice-over recorded (${(voiceoverBlob.size / 1024).toFixed(1)} KB).`;
      };
      recorder.start();
      recBtn.hidden = true;
      stopRecBtn.hidden = false;
      status.textContent = 'Recording voice-over… click “Stop recording” when done.';
    } catch {
      status.textContent = 'Microphone unavailable or permission denied. You can choose an audio file instead.';
    }
  };
  stopRecBtn.onclick = () => recorder?.stop();

  const voFileLabel = el('label', '', 'Or choose voice-over audio');
  const voFileInput = Object.assign(el('input'), { type: 'file', accept: 'audio/*' });
  voFileInput.onchange = () => {
    voiceoverBlob = voFileInput.files?.[0] ?? null;
  };
  voFileLabel.append(voFileInput);

  const voiceFxLabel = el('label', '', 'Voice changer');
  const voiceFxSelect = el('select');
  for (const [v, l] of [
    ['none', 'None (natural)'],
    ['chipmunk', 'Chipmunk (high pitch)'],
    ['deep', 'Deep voice'],
    ['robot', 'Robot'],
    ['echo', 'Echo'],
  ] as const) {
    voiceFxSelect.append(Object.assign(el('option', '', l), { value: v }));
  }
  voiceFxLabel.append(voiceFxSelect);

  const capLabel = el('label', '', 'Max resolution');
  const capSelect = el('select');
  for (const [val, label] of [
    ['0', 'Original'],
    ['720', '720p (lighter on phones)'],
    ['480', '480p (smallest)'],
  ] as const) {
    capSelect.append(Object.assign(el('option', '', label), { value: val, selected: !risk.ok && risk.suggestedMaxHeight === Number(val) }));
  }
  capLabel.append(capSelect);

  const muteOrigLabel = el('label', 'check');
  const muteOrigInput = Object.assign(el('input'), { type: 'checkbox' });
  muteOrigLabel.append(muteOrigInput, ' Mute original video audio');

  controls.append(
    filterLabel,
    transLabel,
    transSecLabel,
    stickerLabel,
    stickerImgLabel,
    pipLabel,
    pipCornerLabel,
    voFileLabel,
    voiceFxLabel,
    muteOrigLabel,
    capLabel,
  );
  wrap.append(recActions, controls);
  root.replaceChildren(wrap);
  bringIntoView(root);

  return {
    async save(_options: Record<string, string>, onProgress: (fraction: number) => void): Promise<Output> {
      return renderVideoFx(file, {
        filter: filterSelect.value as VideoFilter,
        transition: transSelect.value as TransitionKind,
        transitionSec: Math.max(0, Number(transSecInput.value) || 0),
        stickers: stickerInput.value.trim()
          ? [{ text: stickerInput.value.trim(), xNorm: 0.82, yNorm: 0.16, sizePx: 52, startSec: 0, endSec: info.duration }]
          : [],
        stickerImage,
        pipFile,
        pipCorner: pipCornerSelect.value as PipCorner,
        pipScale: 0.28,
        voiceoverFile: voiceoverBlob,
        voiceEffect: voiceFxSelect.value as VoiceEffect,
        videoVolume: muteOrigInput.checked ? 0 : 1,
        voiceoverVolume: 1,
        maxHeight: Number(capSelect.value) || undefined,
        onProgress,
      });
    },
    destroy() {
      root.innerHTML = '';
      URL.revokeObjectURL(previewUrl);
      recStream?.getTracks().forEach((t) => t.stop());
    },
  };
}
