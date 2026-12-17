import { useEffect, useRef, useState } from 'react';
import { Camera as CameraIcon, VideoOff, ScanLine, LoaderCircle } from 'lucide-react';
import { createTracker, type Frame } from '../lib/tracking';
import { useSettings } from '../lib/store';
import s from './Camera.module.css';
export function Camera({
  enabled,
  onFrame,
  onStream,
}: {
  enabled: boolean;
  onFrame?: (frame: Frame, ms: number, hands: number) => void;
  onStream?: (stream: MediaStream | null) => void;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const callback = useRef(onFrame);
  callback.current = onFrame;
  const streamCallback = useRef(onStream);
  streamCallback.current = onStream;
  const { camera, mirror, skeleton, fps } = useSettings();
  const drawRef = useRef(skeleton);
  drawRef.current = skeleton;
  const [status, setStatus] = useState('Камера выключена');
  const [error, setError] = useState('');
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!enabled) {
      setReady(false);
      setStatus('Камера выключена');
      return;
    }
    let cancelled = false;
    const controller = new AbortController();
    let stream: MediaStream | undefined;
    let tracker: Awaited<ReturnType<typeof createTracker>> | undefined;
    let timer: number;
    setError('');
    setStatus('Подключение камеры…');
    (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia)
          throw new Error('Для камеры нужен HTTPS или localhost.');
        stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: {
            width: { ideal: 1280 },
            height: { ideal: 720 },
            ...(camera ? { deviceId: { exact: camera } } : { facingMode: 'user' }),
          },
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        video.current!.srcObject = stream;
        await video.current!.play();
        streamCallback.current?.(stream);
        setReady(true);
        if (!callback.current) {
          setStatus('Камера подключена');
          return;
        }
        setStatus('Загрузка трекинга MediaPipe…');
        tracker = await createTracker((message) => {
          if (!cancelled) setStatus(message);
        }, controller.signal);
        if (cancelled) {
          tracker.close();
          return;
        }
        setStatus('Покажите руки в кадре');
        const tick = async () => {
          if (cancelled) return;
          const start = performance.now();
          try {
            if (video.current!.readyState >= 2) {
              const result = await tracker!.detect(
                video.current!,
                canvas.current!,
                drawRef.current,
              );
              if (cancelled) return;
              setStatus(
                result.warning ||
                  (result.people > 1
                    ? 'В кадре должен быть один человек'
                    : result.hands
                      ? `В кадре: ${result.hands === 1 ? 'одна рука' : 'две руки'}`
                      : 'Руки не обнаружены'),
              );
              callback.current?.(
                result.people <= 1
                  ? result.frame
                  : { leftHand: [], rightHand: [], pose: [], face: [] },
                performance.now() - start,
                result.people <= 1 ? result.hands : 0,
              );
            }
          } catch (e) {
            if (cancelled) return;
            setError(e instanceof Error ? e.message : 'Ошибка трекинга');
          }
          timer = window.setTimeout(tick, Math.max(0, 1000 / fps - (performance.now() - start)));
        };
        tick();
      } catch (e) {
        if (cancelled) return;
        setError(
          e instanceof Error
            ? e.name === 'NotAllowedError'
              ? 'Доступ к камере запрещён. Разрешите его в настройках браузера.'
              : e.name === 'NotFoundError'
                ? 'Камера не найдена. Подключите устройство и попробуйте снова.'
                : e.message
            : 'Не удалось включить камеру',
        );
        setStatus('Камера недоступна');
      }
    })();
    return () => {
      cancelled = true;
      controller.abort();
      clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
      tracker?.close();
      streamCallback.current?.(null);
    };
  }, [enabled, camera, fps]);
  return (
    <div className={s.viewport}>
      <video ref={video} muted playsInline className={mirror ? s.mirror : ''} />
      <canvas ref={canvas} className={mirror ? s.mirror : ''} />
      {!ready && (
        <div className={s.empty}>
          <div className={s.icon}>
            {enabled && !error ? (
              <LoaderCircle className={s.spin} size={32} />
            ) : error ? (
              <VideoOff size={32} />
            ) : (
              <CameraIcon size={32} />
            )}
          </div>
          <h3>
            {error
              ? 'Проверьте подключение'
              : enabled
                ? 'Готовим ваше пространство'
                : 'Начните с простого жеста'}
          </h3>
          <p>
            {error ||
              'Включите камеру, чтобы переводить изученные жесты в текст. Видео остаётся на вашем устройстве.'}
          </p>
          {!enabled && (
            <div className={s.hint}>
              <ScanLine size={15} /> Руки и верхняя часть тела должны быть в кадре
            </div>
          )}
        </div>
      )}
      <div className={s.status}>
        <i className={ready ? s.live : ''} />
        {status}
      </div>
      {ready && error && <div className={s.error}>{error}</div>}
      <div className={s.corners} />
    </div>
  );
}
