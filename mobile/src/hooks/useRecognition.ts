import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useApp } from '../contexts/AppContext';
import type { Frame } from '../types';
import { landmarksMessage } from '../services/recognition';

export function useRecognition(
  enabled: boolean,
  onWord: (word: string) => void,
) {
  const { api } = useApp();
  const socket = useRef<WebSocket | null>(null);
  const callback = useRef(onWord);
  callback.current = onWord;
  const [status, setStatus] = useState('Камера выключена'),
    [error, setError] = useState('');
  const [prediction, setPrediction] = useState<{
    label?: string | null;
    candidate?: string | null;
    confidence?: number;
  }>({});
  useEffect(() => {
    if (!enabled || !api.server) {
      setStatus('Камера выключена');
      return;
    }
    let disposed = false,
      timer: ReturnType<typeof setTimeout> | undefined,
      attempt = 0;
    function connect() {
      if (disposed || AppState.currentState !== 'active') return;
      setStatus('Подключение…');
      setError('');
      const ws = new WebSocket(api.socket());
      socket.current = ws;
      ws.onopen = () => {
        if (disposed) {
          ws.close();
          return;
        }
        attempt = 0;
        setStatus('Покажите жест');
      };
      ws.onmessage = e => {
        if (disposed) return;
        try {
          const event = JSON.parse(e.data);
          if (event.type === 'translation' && typeof event.word === 'string')
            callback.current(event.word);
          if (event.type === 'prediction') setPrediction(event);
          if (event.type === 'error') setError(event.message);
          if (event.type === 'recognition_status') {
            const labels: Record<string, string> = {
              collecting: 'Считываю движение…',
              no_hands: 'Держите руки в кадре',
              waiting_for_hands: 'Покажите жест',
              recognizing: 'Распознавание',
              unknown: 'Жест не подтверждён',
            };
            setStatus(labels[event.status] || 'Готово');
          }
        } catch {
          setError('Не удалось прочитать ответ сервера.');
        }
      };
      ws.onerror = () => {
        if (!disposed) setError('Нет соединения с сервером распознавания.');
      };
      ws.onclose = () => {
        if (socket.current === ws) socket.current = null;
        if (!disposed && AppState.currentState === 'active') {
          setStatus('Переподключение…');
          timer = setTimeout(connect, Math.min(1000 * 2 ** attempt++, 15000));
        }
      };
    }
    connect();
    const subscription = AppState.addEventListener('change', state => {
      clearTimeout(timer);
      if (state === 'active') {
        if (!socket.current) connect();
      } else {
        socket.current?.close();
        socket.current = null;
      }
    });
    return () => {
      disposed = true;
      clearTimeout(timer);
      subscription.remove();
      socket.current?.close();
      socket.current = null;
      setPrediction({});
    };
  }, [api, enabled]);
  const send = useCallback((frame: Frame) => {
    const ws = socket.current;
    if (
      ws?.readyState === WebSocket.OPEN &&
      ((ws as unknown as { bufferedAmount?: number }).bufferedAmount ?? 0) <
        32768
    )
      ws.send(landmarksMessage(frame));
  }, []);
  const reset = useCallback(() => {
    if (socket.current?.readyState === WebSocket.OPEN)
      socket.current.send(JSON.stringify({ type: 'reset' }));
    setPrediction({});
  }, []);
  return { send, reset, status, error, prediction };
}
