import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera as CameraIcon,
  Copy,
  Trash2,
  Pause,
  Play,
  Save,
  ShieldCheck,
  ArrowUpRight,
  Activity,
  ScanLine,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { Camera } from '../components/Camera';
import { SentenceComposer } from '../components/SentenceComposer';
import { SpeakTranslation } from '../components/SpeakTranslation';
import { TajikVocabulary } from '../components/TajikVocabulary';
import { BasicPhrases } from '../components/BasicPhrases';
import { appendSign, editSentence, emptySentence, finishSentence } from '../lib/live-sentence';
import { api } from '../lib/api';
import { useSettings } from '../lib/store';
import { translateLabel, tajikGlosses, normalizeLabel } from '../lib/tajik';
import type { Frame } from '../lib/tracking';
import s from './Pages.module.css';
export function Translator() {
  const [vocabulary, setVocabulary] = useState('expanded');
  const [recognition, setRecognition] = useState('waiting_for_hands');
  const [enabled, setEnabled] = useState(false);
  const [paused, setPaused] = useState(false);
  const { outputLanguage, skeleton, camera, set } = useSettings();
  const [transcripts, setTranscripts] = useState({ ru: emptySentence(), tg: emptySentence() });
  const transcript = transcripts[outputLanguage];
  const setTranscript = (
    value: typeof transcript | ((t: typeof transcript) => typeof transcript),
  ) =>
    setTranscripts((t) => ({
      ...t,
      [outputLanguage]: typeof value === 'function' ? value(t[outputLanguage]) : value,
    }));
  const text = transcript.text;
  const setText = (value: string) => setTranscript(editSentence(value));
  const [message, setMessage] = useState('');
  const [connected, setConnected] = useState(false);
  const [model, setModel] = useState<any>(null);
  const [prediction, setPrediction] = useState<any>(null);
  const [stats, setStats] = useState({ ms: 0, hands: 0 });
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const socket = useRef<WebSocket | null>(null);
  const pausedRef = useRef(false);
  pausedRef.current = paused;
  useEffect(() => {
    (vocabulary === 'basic'
      ? api('/models').then((items: any) => items.find((m: any) => m.id === 'live-v2-gru-aug'))
      : api('/models/active')
    )
      .then(setModel)
      .catch(() => setModel(null));
  }, [vocabulary]);
  useEffect(() => {
    if (!enabled) return;
    let stopped = false;
    let timeout: number;
    async function connect() {
      const endpoint = new URL('/ws/recognition', import.meta.env.VITE_BACKEND_ORIGIN || location.origin);
      // The Vercel session cookie stays on the frontend origin.
      if (endpoint.origin !== location.origin) {
        const settings = await api('/settings', { signal: AbortSignal.timeout(5000) }).catch(() => null);
        if (stopped) return;
        if (settings?.confidenceThreshold) endpoint.searchParams.set('threshold', String(settings.confidenceThreshold));
      }
      endpoint.protocol = endpoint.protocol === 'https:' ? 'wss:' : 'ws:';
      endpoint.searchParams.set('vocabulary', vocabulary);
      const ws = new WebSocket(endpoint.href);
      socket.current = ws;
      ws.onopen = () => {
        setConnected(true);
        ws.send(JSON.stringify({ type: 'pause', paused: pausedRef.current }));
      };
      ws.onmessage = (e) => {
        let event;
        try {
          event = JSON.parse(e.data);
        } catch {
          return;
        }
        if (event.type === 'recognition_status') setRecognition(event.status);
        if (event.type === 'prediction') setPrediction(event);
        if (event.type === 'translation' && !pausedRef.current)
          setTranscripts((t) => ({
            ru: appendSign(t.ru, event.word || event.text || ''),
            tg: appendSign(t.tg, event.word || event.text || '', 'tg'),
          }));
        if (event.type === 'model_status') setModel((m: any) => ({ ...m, status: event.status }));
        if (
          event.type === 'recognition_status' &&
          ['no_hands', 'waiting_for_hands'].includes(event.status)
        )
          setPrediction(null);
        if (event.type === 'error') setMessage(event.message || 'Ошибка распознавания');
      };
      ws.onclose = () => {
        setConnected(false);
        if (!stopped) timeout = window.setTimeout(connect, 2000);
      };
    }
    connect();
    return () => {
      stopped = true;
      clearTimeout(timeout);
      socket.current?.close();
      setConnected(false);
    };
  }, [enabled, vocabulary]);
  const onFrame = useCallback((frame: Frame, ms: number, hands: number) => {
    setStats({ ms, hands });
    const ws = socket.current;
    if (!pausedRef.current && ws?.readyState === WebSocket.OPEN && ws.bufferedAmount < 128000)
      ws.send(JSON.stringify({ type: 'landmarks', timestamp: Date.now(), frame }));
  }, []);
  const ready =
    model?.status !== 'unavailable' &&
    Boolean(
      model?.available ||
        model?.ready ||
        model?.model?.id ||
        model?.id ||
        model?.status === 'ready',
    );
  async function cameras() {
    const d = await navigator.mediaDevices?.enumerateDevices();
    setDevices(d?.filter((i) => i.kind === 'videoinput') || []);
  }
  function clear() {
    setTranscripts({ ru: emptySentence(), tg: emptySentence() });
    setPrediction(null);
    socket.current?.readyState === 1 && socket.current.send(JSON.stringify({ type: 'reset' }));
  }
  return (
    <>
      <div className={s.pageTop}>
        <div>
          <div className={s.eyebrow}>ПРОСТРАНСТВО ПОНИМАНИЯ</div>
          <h1>
            Жесты становятся словами<span>.</span>
          </h1>
          <p>Переводите изученные жесты РЖЯ в текст в реальном времени.</p>
        </div>
        <span className={s.tag}>
          <i /> РУССКИЙ ЖЕСТОВЫЙ ЯЗЫК
        </span>
      </div>
      <label className={s.field}>
        Язык текста и озвучки
        <select
          aria-label="Язык текста и озвучки"
          value={outputLanguage}
          onChange={(e) => set({ outputLanguage: e.target.value as 'ru' | 'tg' })}
        >
          <option value="ru">Русский</option>
          <option value="tg">Тоҷикӣ · Таджикский</option>
        </select>
      </label>
      <label className={s.field}>
        Словарь распознавания
        <select
          aria-label="Словарь распознавания"
          value={vocabulary}
          onChange={(e) => {
            setVocabulary(e.target.value);
            setPrediction(null);
            setRecognition('waiting_for_hands');
          }}
        >
          <option value="expanded">Расширенный · активная модель · эксперимент</option>
          <option value="basic">Базовый · 9 слов</option>
        </select>
      </label>
      <div className={s.workspace}>
        <section className={s.cameraCard}>
          <div className={s.panelHead}>
            <div>
              <CameraIcon size={17} />
              <strong>Ваша камера</strong>
            </div>
            <span className={s.muted}>Прямой эфир</span>
          </div>
          <Camera
            enabled={enabled}
            onFrame={onFrame}
            onStream={(stream) => {
              if (stream) cameras();
            }}
          />
          <div className={s.cameraBar}>
            <select
              aria-label="Камера"
              value={camera}
              onChange={(e) => set({ camera: e.target.value })}
            >
              <option value="">Камера по умолчанию</option>
              {devices.map((d) => (
                <option key={d.deviceId} value={d.deviceId}>
                  {d.label || 'Камера'}
                </option>
              ))}
            </select>
            <button
              className={s.subtle}
              aria-pressed={skeleton}
              onClick={() => set({ skeleton: !skeleton })}
            >
              <ScanLine size={16} /> Скелет{' '}
              <span className={`${s.switch} ${skeleton ? s.on : ''}`} />
            </button>
          </div>
          <div className={s.cameraBottom}>
            <span>
              <ShieldCheck size={14} /> Видео не сохраняется
            </span>
            <button
              className={enabled ? s.secondary : s.primary}
              onClick={() => {
                setEnabled(!enabled);
                setMessage('');
              }}
            >
              <CameraIcon size={16} />
              {enabled ? 'Выключить камеру' : 'Включить камеру'}
            </button>
          </div>
        </section>
        <section className={s.translationCard}>
          <div className={s.panelHead}>
            <div>
              <Activity size={17} />
              <strong>Перевод</strong>
            </div>
            <span className={s.smallBadge}>
              {outputLanguage === 'tg' ? 'РЖЯ → TG' : 'РЖЯ → RU'}
            </span>
          </div>
          <div className={s.recognition}>
            <div className={s.caption}>
              ТЕКУЩИЙ ЖЕСТ <span className={s.dot} />
            </div>
            <div className={s.current}>
              {(prediction?.label ? translateLabel(prediction.label, outputLanguage) : '') ||
                (prediction?.status === 'unknown'
                  ? prediction?.candidate
                    ? `Возможно: ${translateLabel(prediction.candidate, outputLanguage)}`
                    : 'Жест не распознан'
                  : recognition === 'collecting'
                    ? 'Считываю движение…'
                    : 'Ожидание жеста')}
            </div>
            <div className={s.confidence}>
              <span>Уверенность модели</span>
              <strong>
                {prediction?.confidence != null
                  ? `${Math.round(prediction.confidence * 100)}%`
                  : '—'}
              </strong>
            </div>
            <div className={s.meter}>
              <i style={{ width: `${(prediction?.confidence || 0) * 100}%` }} />
            </div>
          </div>
          <div className={s.transcript}>
            <label htmlFor="transcript">РАСПОЗНАННЫЙ ТЕКСТ</label>
            <textarea
              id="transcript"
              lang={outputLanguage === 'tg' ? 'tg' : 'ru'}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Здесь появится ваш перевод…"
            />
            <p>Вы можете отредактировать результат.</p>
          </div>
          <div className={s.transcript}>
            <p>
              {outputLanguage === 'ru'
                ? 'Распознанные слова автоматически оформляются в предложение.'
                : 'Таджикский перевод выводится пословно. При необходимости исправьте порядок слов и окончания.'}{' '}
              Перед следующей фразой нажмите «Новое предложение».
            </p>
            <button
              className={s.secondary}
              disabled={!transcript.words.length}
              onClick={() => setTranscript(finishSentence)}
            >
              Новое предложение
            </button>
            {transcript.words.length > 0 && (
              <details>
                <summary>Исходные распознанные слова</summary>
                <p>{transcript.words.join(' · ')}</p>
              </details>
            )}
          </div>
          {outputLanguage === 'ru' && <SentenceComposer text={text} onChange={setText} />}
          <SpeakTranslation text={text} language={outputLanguage} />
          <div className={s.translationActions}>
            <button
              className={s.iconButton}
              title="Скопировать текст"
              disabled={!text}
              onClick={() =>
                navigator.clipboard
                  .writeText(text)
                  .then(() => setMessage('Текст скопирован'))
                  .catch(() => setMessage('Не удалось получить доступ к буферу обмена'))
              }
            >
              <Copy size={17} />
            </button>
            <button
              className={s.iconButton}
              title="Очистить текст"
              disabled={!text}
              onClick={clear}
            >
              <Trash2 size={17} />
            </button>
            <button
              className={s.iconButton}
              title="Сохранить в историю"
              disabled={!text}
              onClick={() =>
                api('/history', {
                  method: 'POST',
                  body: JSON.stringify({ text, direction: 'sign-to-text' }),
                })
                  .then(() => setMessage('Перевод сохранён в истории'))
                  .catch((e) => setMessage(e.message))
              }
            >
              <Save size={17} />
            </button>
            <button
              className={s.secondary}
              disabled={!enabled}
              onClick={() => {
                setPaused(!paused);
                socket.current?.readyState === 1 &&
                  socket.current.send(JSON.stringify({ type: 'pause', paused: !paused }));
              }}
            >
              {paused ? <Play size={15} /> : <Pause size={15} />} {paused ? 'Продолжить' : 'Пауза'}
            </button>
          </div>
        </section>
      </div>
      <BasicPhrases classes={model?.classes} />
      {outputLanguage === 'tg' && <>
        <p className={s.notice}>Отдельная модель таджикского жестового языка пока не обучена. Показываются жесты РЖЯ с переводом названий на таджикский.</p>
        <TajikVocabulary classes={model?.classes} />
      </>}
      <div className={s.telemetry}>
        <span>
          <i className={connected ? s.liveDot : s.offDot} />
          {connected ? 'Сервер подключён' : 'Ожидание подключения'}
        </span>
        <span>
          Трекинг <b>{stats.ms ? `${Math.round(stats.ms)} мс` : '—'}</b>
        </span>
        <span>
          Инференс <b>{prediction?.latencyMs ? `${Math.round(prediction.latencyMs)} мс` : '—'}</b>
        </span>
        <span>
          Руки в кадре <b>{enabled ? stats.hands : '—'}</b>
        </span>
        <span className={s.telemetryModel}>
          Модель <b>{ready ? 'Активна' : 'Не активирована'}</b>
        </span>
      </div>
      {message && (
        <div className={s.notice} role="status">
          {message}
        </div>
      )}
      <div className={s.bottomGrid}>
        <div className={s.noteCard}>
          <div className={s.noteIcon}>
            <ScanLine size={20} />
          </div>
          <div>
            <h3>Немного пространства для ваших рук</h3>
            <p>
              Показывайте один жест целиком, затем на секунду опустите руки. Начинайте после
              появления надписи «Сервер подключён» и отметок на руках. Образцы движений доступны в
              словаре.
            </p>
          </div>
        </div>
        <Link to={ready ? '/dictionary' : '/training'} className={s.noteCard}>
          <div className={s.noteIcon}>
            <Activity size={20} />
          </div>
          <div>
            <h3>
              {ready
                ? model?.classes?.length > 100
                  ? 'Расширенная экспериментальная модель'
                  : 'Распознавание в пределах словаря'
                : 'Подготовьте модель к работе'}
            </h3>
            <p>
              {ready
                ? `В модели ${model?.classes?.length || 0} слов. ${model?.classes?.length > 100 && model?.metrics?.accuracy != null ? `Точность на отложенных видео: ${(model.metrics.accuracy * 100).toFixed(1)}%. Проверяйте распознанный текст. ` : ''}Полный список и образцы — в словаре. Показывайте отдельные жесты.`
                : 'Добавьте примеры жестов, обучите модель и активируйте проверенную версию.'}
            </p>
          </div>
          <ArrowUpRight size={19} />
        </Link>
      </div>
    </>
  );
}
