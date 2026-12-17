import { useEffect, useRef, useState } from 'react';
import type { AvatarClip } from '../../../../packages/shared/src/avatar';
import { api } from '../lib/api';
import { createHumanRenderer } from './human-renderer';
import { stabilizeClip } from './avatar-motion';
import styles from '../features/Pages.module.css';

export function SignAvatar({
  id,
  speed,
  sequence = 0,
  onEnd,
}: {
  id: string;
  speed: number;
  sequence?: number;
  onEnd: () => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const motion = useRef<AvatarClip | null>(null);
  const seconds = useRef(0);
  const ended = useRef(false);
  const playback = useRef({ speed, onEnd, angle: 0, paused: false });
  const [angle, setAngle] = useState(0);
  const [paused, setPaused] = useState(false);
  const [ready, setReady] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState('');
  playback.current = { speed, onEnd, angle, paused };

  useEffect(() => {
    const controller = new AbortController();
    motion.current = null;
    seconds.current = 0;
    ended.current = false;
    setLoaded(false);
    setError('');
    setPaused(false);
    api<AvatarClip>(`/avatar/clips/${id}`, { signal: controller.signal })
      .then((clip) => {
        if (controller.signal.aborted) return;
        motion.current = stabilizeClip({ ...clip, gesture: id });
        setLoaded(true);
      })
      .catch(() => {
        if (!controller.signal.aborted) setError('Не удалось загрузить движения жеста.');
      });
    return () => controller.abort();
  }, [id, sequence]);

  useEffect(() => {
    const controller = new AbortController();
    let frame = 0;
    let renderer: Awaited<ReturnType<typeof createHumanRenderer>> | undefined;
    const element = canvas.current!;
    const lost = (event: Event) => {
      event.preventDefault();
      cancelAnimationFrame(frame);
      setError('Соединение с видеокартой потеряно. Обновите страницу.');
    };
    element.addEventListener('webglcontextlost', lost);
    createHumanRenderer(element, controller.signal)
      .then((value) => {
        if (controller.signal.aborted) {
          value.dispose();
          return;
        }
        renderer = value;
        setReady(true);
        let last = performance.now();
        const tick = (now: number) => {
          const dt = document.hidden ? 0 : Math.min((now - last) / 1000, 0.1);
          last = now;
          const clip = motion.current,
            settings = playback.current;
          if (clip && !settings.paused && !ended.current)
            seconds.current = Math.min(
              clip.frames.length / clip.fps,
              seconds.current + dt * settings.speed,
            );
          renderer!.render(clip, seconds.current, settings.angle);
          if (clip && !ended.current && seconds.current >= clip.frames.length / clip.fps) {
            ended.current = true;
            settings.onEnd();
          }
          frame = requestAnimationFrame(tick);
        };
        frame = requestAnimationFrame(tick);
      })
      .catch((e) => {
        if (!controller.signal.aborted)
          setError(e instanceof Error ? e.message : 'Не удалось открыть 3D-модель.');
      });
    return () => {
      controller.abort();
      cancelAnimationFrame(frame);
      renderer?.dispose();
      element.removeEventListener('webglcontextlost', lost);
    };
  }, []);

  return (
    <div>
      <div
        style={{
          position: 'relative',
          borderRadius: 16,
          overflow: 'hidden',
          background: 'radial-gradient(ellipse at 50% 35%, #e8edf1, #becbd5)',
          border: '1px solid #c8d2dc',
        }}
      >
        <canvas
          ref={canvas}
          role="img"
          aria-label="Трёхмерная модель человека показывает жест"
          style={{ width: '100%', height: 'clamp(360px, 55vw, 580px)', display: 'block' }}
        />
        {(!ready || !loaded) && !error && (
          <div
            role="status"
            style={{
              position: 'absolute',
              inset: 0,
              display: 'grid',
              placeItems: 'center',
              color: '#243747',
            }}
          >
            Загружаем {!ready ? '3D-человека' : 'движения'}…
          </div>
        )}
        {error && (
          <div role="alert" style={{ padding: 16, color: '#7f1d1d', background: '#fff1f2' }}>
            {error}
          </div>
        )}
      </div>
      <div
        style={{ display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap', marginTop: 12 }}
      >
        <button
          className={styles.secondary}
          type="button"
          onClick={() => setPaused((p) => !p)}
          disabled={!ready || !loaded}
        >
          {paused ? 'Продолжить' : 'Пауза'}
        </button>
        <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          Поворот
          <input
            aria-label="Поворот 3D-человека"
            type="range"
            min={-0.8}
            max={0.8}
            step={0.02}
            value={angle}
            onChange={(e) => setAngle(Number(e.target.value))}
          />
        </label>
        <button className={styles.secondary} type="button" onClick={() => setAngle(0)}>
          Спереди
        </button>
      </div>
      <p style={{ fontSize: 11, opacity: 0.7, marginTop: 10 }}>
        Модель «Human» —{' '}
        <a href="https://sketchfab.com/doctortex" target="_blank" rel="noreferrer">
          doctortex
        </a>
        ,{' '}
        <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">
          CC BY 4.0
        </a>
        . Движения адаптированы для MIRA.
      </p>
    </div>
  );
}
