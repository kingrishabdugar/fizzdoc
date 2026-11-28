// Video Timeline Editor UI: timed text overlays, background music mix with per-track volume, and fade in/out.
import {
  estimateTimelineMemoryRisk,
  inspectTimelineVideo,
  renderVideoTimeline,
  type OverlayPosition,
  type TextOverlay,
} from '../engine/video-timeline';
import type { Output } from '../engine/local';

import { t } from '../i18n';
import { bringIntoView, element as el } from './editor-ui';

export async function openVideoTimeline(file: File, root: HTMLElement) {
  const previewUrl = URL.createObjectURL(file);
  const info = await inspectTimelineVideo(file);
  const deviceMemoryGb = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  const risk = estimateTimelineMemoryRisk({ ...info, deviceMemoryGb });

  const wrap = el('div', 'video-timeline');
  const video = Object.assign(el('video'), { src: previewUrl, controls: true, playsInline: true });
  video.style.width = '100%';
  video.style.maxHeight = '340px';
  video.style.borderRadius = '10px';
  video.style.background = '#000';

  const mb = (info.fileSize / (1024 * 1024)).toFixed(2);
  const meta = el('p', 'hint', `${info.width} × ${info.height} · ${info.duration.toFixed(1)} s · ${mb} MB`);
  wrap.append(video, meta);

  if (!risk.ok && risk.warning) {
    const warn = el('p', 'status', t(risk.warning));
    warn.setAttribute('role', 'status');
    wrap.append(warn);
  }

  // Timed text overlays
  const overlays: TextOverlay[] = [
    { text: '', startSec: 0, endSec: Math.min(info.duration, 5), position: 'bottom', fontSize: 34, color: '#ffffff' },
  ];
  const overlayList = el('div', 'timeline-overlays');

  const renderOverlayRows = () => {
    overlayList.replaceChildren();
    overlays.forEach((ov, idx) => {
      const row = el('div', 'options');
      const txtLabel = el('label', '', t('vt.text', { n: idx + 1 }));
      const txtInput = Object.assign(el('input'), { type: 'text', placeholder: t('vt.placeholder'), value: ov.text });
      txtInput.oninput = () => (ov.text = txtInput.value);
      txtLabel.append(txtInput);

      const startLabel = el('label', '', t('vq.start'));
      const startInput = Object.assign(el('input'), { type: 'number', min: '0', max: info.duration.toFixed(1), step: '0.1', value: String(ov.startSec) });
      startInput.oninput = () => (ov.startSec = Number(startInput.value) || 0);
      startLabel.append(startInput);

      const endLabel = el('label', '', t('vq.end'));
      const endInput = Object.assign(el('input'), { type: 'number', min: '0', max: info.duration.toFixed(1), step: '0.1', value: String(ov.endSec) });
      endInput.oninput = () => (ov.endSec = Number(endInput.value) || info.duration);
      endLabel.append(endInput);

      const posLabel = el('label', '', t('vt.position'));
      const posSelect = el('select');
      for (const [v, l] of [['top', t('vt.top')], ['center', t('vt.middle')], ['bottom', t('vt.bottom')]] as const) {
        posSelect.append(Object.assign(el('option', '', l), { value: v, selected: v === ov.position }));
      }
      posSelect.onchange = () => (ov.position = posSelect.value as OverlayPosition);
      posLabel.append(posSelect);

      const colorLabel = el('label', '', t('vt.color'));
      const colorInput = Object.assign(el('input'), { type: 'color', value: ov.color });
      colorInput.oninput = () => (ov.color = colorInput.value);
      colorLabel.append(colorInput);

      row.append(txtLabel, startLabel, endLabel, posLabel, colorLabel);
      if (overlays.length > 1) {
        const rm = Object.assign(el('button', 'button', t('app.remove')), { type: 'button' as const });
        rm.onclick = () => {
          overlays.splice(idx, 1);
          renderOverlayRows();
        };
        row.append(rm);
      }
      overlayList.append(row);
    });
  };
  renderOverlayRows();

  const addOverlayBtn = Object.assign(el('button', 'button', t('vt.addText')), { type: 'button' as const });
  addOverlayBtn.onclick = () => {
    overlays.push({ text: '', startSec: 0, endSec: info.duration, position: 'bottom', fontSize: 34, color: '#ffffff' });
    renderOverlayRows();
  };

  // Music mix & fade controls
  const mixControls = el('div', 'options');
  let musicFile: File | null = null;

  const musicLabel = el('label', '', t('vt.music'));
  const musicInput = Object.assign(el('input'), { type: 'file', accept: 'audio/*,.mp3,.m4a,.wav,.ogg' });
  musicInput.onchange = () => {
    musicFile = musicInput.files?.[0] ?? null;
  };
  musicLabel.append(musicInput);

  const vidVolLabel = el('label', '', t('vt.videoVolume', { n: 100 }));
  const vidVolInput = Object.assign(el('input'), { type: 'range', min: '0', max: '200', step: '5', value: '100' });
  vidVolInput.oninput = () => (vidVolLabel.firstChild!.textContent = t('vt.videoVolume', { n: vidVolInput.value }));
  vidVolLabel.append(vidVolInput);

  const musVolLabel = el('label', '', t('vt.musicVolume', { n: 60 }));
  const musVolInput = Object.assign(el('input'), { type: 'range', min: '0', max: '200', step: '5', value: '60' });
  musVolInput.oninput = () => (musVolLabel.firstChild!.textContent = t('vt.musicVolume', { n: musVolInput.value }));
  musVolLabel.append(musVolInput);

  const loopLabel = el('label', 'check');
  const loopInput = Object.assign(el('input'), { type: 'checkbox', checked: true });
  loopLabel.append(loopInput, ` ${t('vt.loop')}`);

  const fadeInLabel = el('label', '', t('vt.fadeIn'));
  const fadeInInput = Object.assign(el('input'), { type: 'number', min: '0', max: '10', step: '0.2', value: '0' });
  fadeInLabel.append(fadeInInput);

  const fadeOutLabel = el('label', '', t('vt.fadeOut'));
  const fadeOutInput = Object.assign(el('input'), { type: 'number', min: '0', max: '10', step: '0.2', value: '0' });
  fadeOutLabel.append(fadeOutInput);

  const capLabel = el('label', '', t('vq.cap'));
  const capSelect = el('select');
  for (const [val, label] of [
    ['0', t('pe.original')],
    ['720', t('vq.cap720')],
    ['480', t('vq.cap480')],
  ] as const) {
    capSelect.append(Object.assign(el('option', '', label), { value: val, selected: !risk.ok && risk.suggestedMaxHeight === Number(val) }));
  }
  capLabel.append(capSelect);

  mixControls.append(musicLabel, vidVolLabel, musVolLabel, loopLabel, fadeInLabel, fadeOutLabel, capLabel);
  wrap.append(overlayList, addOverlayBtn, mixControls);
  root.replaceChildren(wrap);
  bringIntoView(root);

  return {
    async save(_options: Record<string, string>, onProgress: (fraction: number) => void): Promise<Output> {
      return renderVideoTimeline(file, {
        overlays,
        musicFile,
        videoVolume: Number(vidVolInput.value) / 100,
        musicVolume: Number(musVolInput.value) / 100,
        loopMusic: loopInput.checked,
        fadeInSec: Math.max(0, Number(fadeInInput.value) || 0),
        fadeOutSec: Math.max(0, Number(fadeOutInput.value) || 0),
        maxHeight: Number(capSelect.value) || undefined,
        onProgress,
      });
    },
    destroy() {
      root.innerHTML = '';
      URL.revokeObjectURL(previewUrl);
    },
  };
}
