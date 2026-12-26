// Reading codes from a live camera, shared by the QR & Barcode Scanner and FizzDrop: zooms in by itself on a
// code that is far away, says so when nothing is found, and flashes green when a code is read.
import type { Found } from '../engine/scan';
import './live-scan.css';

const LONGEST = 960; // a smaller copy of the frame reads faster, and codes are still big enough
const ZOOM_AFTER = 2000; // ms without a code before the camera's own zoom goes up a step

/** The picture size every scan asks for: enough detail that a small or distant code can be cropped out. */
export const cameraFor = (facingMode: 'environment' | 'user'): MediaStreamConstraints => ({
  video: { facingMode, width: { ideal: 1920 }, height: { ideal: 1080 } },
  audio: false,
});

/** The next automatic zoom: 1×, 2×, 3×, then back to 1× for a code that is too close, within the camera's range. */
export const nextZoom = (step: number, { min, max }: { min: number; max: number }) => Math.min(max, Math.max(min, 1) * ((step % 3) + 1));

/** Outlines each code in green, so the person sees which one was read. */
export function outline(overlay: HTMLCanvasElement, corners: { x: number; y: number }[][], width: number, height: number) {
  overlay.width = width;
  overlay.height = height;
  const context = overlay.getContext('2d')!;
  context.lineWidth = Math.max(3, width / 160);
  context.lineJoin = 'round';
  context.strokeStyle = '#22c55e';
  context.fillStyle = 'rgb(34 197 94 / 0.25)';
  for (const points of corners) {
    context.beginPath();
    points.forEach((p, i) => (i ? context.lineTo(p.x, p.y) : context.moveTo(p.x, p.y)));
    context.closePath();
    context.fill();
    context.stroke();
  }
}
export const cornersOf = ({ position: p }: Found) => [p.topLeft, p.topRight, p.bottomRight, p.bottomLeft];

/** A green frame and a tick over the camera picture: this code was read. */
export function flash(box: HTMLElement) {
  box.classList.remove('scan-hit');
  void box.offsetWidth; // restarts the animation for the next code
  box.classList.add('scan-hit');
  navigator.vibrate?.(60);
}

interface LiveScan {
  stop(): void;
  /** The person set the zoom, so the automatic one stays out of the way. */
  keepZoom(): void;
}

/** Reads the running camera until stopped. `quiet` is called once each time `patience` ms pass without a code. */
export function liveScan(
  video: HTMLVideoElement,
  overlay: HTMLCanvasElement,
  on: { codes(found: Found[]): void; quiet(): void; zoom?(value: number): void },
  patience = 6000,
): LiveScan {
  const track = (video.srcObject as MediaStream).getVideoTracks()[0];
  let zoom = ((track.getCapabilities?.() ?? {}) as { zoom?: { min: number; max: number } }).zoom;
  let running = true;
  let turn = 0;
  let step = 0;
  let seen = performance.now(); // when a code was last read
  let zoomed = seen;
  let told = false;
  const frame = document.createElement('canvas');
  const context = frame.getContext('2d', { willReadFrequently: true })!;

  const look = async () => {
    const { readCodes } = await import('../engine/scan');
    while (running) {
      const { videoWidth: width, videoHeight: height } = video;
      if (width) {
        // While nothing is found, every other look takes only the middle at full detail: that reads a distant
        // code even on cameras that can't zoom.
        const part = performance.now() - seen > 600 && turn++ % 2 ? 0.5 : 1;
        const [w, h] = [width * part, height * part];
        const [left, top] = [(width - w) / 2, (height - h) / 2];
        const scale = Math.min(1, LONGEST / Math.max(w, h));
        frame.width = Math.round(w * scale);
        frame.height = Math.round(h * scale);
        context.drawImage(video, left, top, w, h, 0, 0, frame.width, frame.height);
        const found = await readCodes(context.getImageData(0, 0, frame.width, frame.height), true).catch((): Found[] => []);
        if (!running) return;
        const now = performance.now();
        if (found.length) {
          seen = zoomed = now;
          told = false;
          outline(overlay, found.map((code) => cornersOf(code).map((p) => ({ x: left + p.x / scale, y: top + p.y / scale }))), width, height);
          on.codes(found);
        } else if (now - seen > 400) outline(overlay, [], width, height);
        if (zoom && now - zoomed > ZOOM_AFTER) {
          zoomed = now;
          const value = nextZoom(++step, zoom);
          void track.applyConstraints({ advanced: [{ zoom: value } as MediaTrackConstraintSet] }).catch(() => {});
          on.zoom?.(value);
        }
        if (!told && now - seen > patience) {
          told = true;
          on.quiet();
        }
      }
      await new Promise((resolve) => setTimeout(resolve, 150));
    }
  };
  void look();
  return { stop: () => void (running = false), keepZoom: () => void (zoom = undefined) };
}
