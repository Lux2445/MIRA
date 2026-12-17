import { HandLandmarker, PoseLandmarker, DrawingUtils } from '@mediapipe/tasks-vision';
export type Point = { x: number; y: number; z: number };
export type Frame = {
  leftHand: Point[];
  rightHand: Point[];
  pose: Point[];
  face: Point[];
  aspectRatio?: number;
};
const drawable = (points: Point[]) => points.map((p) => ({ ...p, visibility: 1 }));
type Result = { frame: Frame; people: number; hands: number; warning?: string };
export async function createTracker(onProgress?: (message: string) => void, signal?: AbortSignal) {
  const worker = new Worker('/vision/tracker.js?v=2');
  const bodyWorker = new Worker('/vision/tracker.js?v=2');
  let bodyReady = false,
    bodyBusy = false,
    lastBody = -Infinity,
    bodyPoints: Point[] = [],
    people = 0,
    bodyWarning = 'Скелет тела загружается…',
    bodyTimeout: ReturnType<typeof setTimeout> | undefined;
  bodyWorker.onmessage = ({ data }) => {
    if (data.type === 'ready') {
      clearTimeout(bodyTimeout);
      bodyReady = true;
      bodyWarning = '';
    }
    if (data.type === 'progress') bodyWarning = data.message;
    if (data.type === 'body') {
      bodyPoints = data.pose;
      people = data.people;
      bodyBusy = false;
    }
    if (data.type === 'error') {
      clearTimeout(bodyTimeout);
      bodyBusy = false;
      bodyWarning = `Скелет тела недоступен: ${data.message}`;
    }
  };
  bodyWorker.onerror = () => {
    bodyReady = false;
    bodyBusy = false;
    bodyWarning = 'Не удалось запустить скелет тела. Перезапустите камеру.';
  };
  let pending: { resolve: (r: Result) => void; reject: (e: Error) => void } | null = null;
  let initResolve: () => void, initReject: (e: Error) => void;
  const ready = new Promise<void>((resolve, reject) => {
    initResolve = resolve;
    initReject = reject;
  });
  const timeout = setTimeout(() => {
    initReject(
      new Error(
        'Не удалось загрузить MediaPipe за 3 минуты. Проверьте соединение и повторите запуск камеры.',
      ),
    );
    worker.terminate();
  }, 180000);
  const abort = () => {
    initReject(new Error('Трекинг остановлен'));
    pending?.reject(new Error('Трекинг остановлен'));
    pending = null;
    clearTimeout(timeout);
    clearTimeout(bodyTimeout);
    worker.terminate();
    bodyWorker.terminate();
  };
  signal?.addEventListener('abort', abort, { once: true });
  if (signal?.aborted) abort();
  worker.onerror = (e) => {
    const error = new Error(e.message);
    initReject(error);
    pending?.reject(error);
    pending = null;
  };
  worker.onmessage = ({ data }) => {
    if (data.type === 'progress') onProgress?.(data.message);
    else if (data.type === 'ready') {
      clearTimeout(timeout);
      initResolve();
    } else if (data.type === 'error') {
      clearTimeout(timeout);
      const e = new Error(data.message);
      initReject(e);
      pending?.reject(e);
      pending = null;
    } else if (data.type === 'result') {
      pending?.resolve(data);
      pending = null;
    }
  };
  worker.postMessage({ type: 'init', origin: location.origin });
  try {
    await ready;
  } catch (e) {
    signal?.removeEventListener('abort', abort);
    clearTimeout(timeout);
    worker.terminate();
    bodyWorker.terminate();
    throw e;
  }
  // Start body loading after hands, reusing the downloaded WASM from Cache Storage.
  bodyWorker.postMessage({ type: 'init', bodyOnly: true, origin: location.origin });
  bodyTimeout = setTimeout(() => {
    bodyWarning = 'Не удалось загрузить скелет тела. Проверьте соединение и перезапустите камеру.';
    bodyWorker.terminate();
  }, 180000);
  return {
    async detect(
      video: HTMLVideoElement,
      canvas: HTMLCanvasElement,
      draw: boolean,
    ): Promise<Result> {
      if (pending) throw new Error('Previous frame is still processing');
      const bitmap = await createImageBitmap(video, {
        resizeWidth: 640,
        resizeHeight: Math.max(1, Math.round((video.videoHeight * 640) / video.videoWidth)),
      });
      if (bodyReady && !bodyBusy && performance.now() - lastBody >= 1000) {
        bodyBusy = true;
        lastBody = performance.now();
        const copy = await createImageBitmap(bitmap);
        bodyWorker.postMessage({ type: 'frame', bitmap: copy, timestamp: lastBody }, [copy]);
      }
      const result = await new Promise<Result>((resolve, reject) => {
        pending = { resolve, reject };
        worker.postMessage({ type: 'frame', bitmap, timestamp: performance.now() }, [bitmap]);
      });
      result.frame.pose = bodyPoints;
      result.people = people;
      result.warning = bodyWarning || undefined;
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const ctx = canvas.getContext('2d')!;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      if (draw) {
        const painter = new DrawingUtils(ctx);
        for (const points of [result.frame.leftHand, result.frame.rightHand]) {
          if (!points.length) continue;
          painter.drawConnectors(drawable(points), HandLandmarker.HAND_CONNECTIONS, {
            color: '#7C9CFF',
            lineWidth: 3,
          });
          painter.drawLandmarks(drawable(points), { color: '#D8E2FF', radius: 3 });
        }
        if (result.frame.pose.length) {
          painter.drawConnectors(drawable(result.frame.pose), PoseLandmarker.POSE_CONNECTIONS, {
            color: '#55C6A9',
            lineWidth: 2,
          });
          painter.drawLandmarks(drawable(result.frame.pose), { color: '#55C6A9', radius: 2 });
        }
      }
      return result;
    },
    close() {
      signal?.removeEventListener('abort', abort);
      abort();
    },
  };
}
