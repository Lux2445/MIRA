import { useEffect, useRef, useState } from 'react';
import { Volume2, Square } from 'lucide-react';
import type { OutputLanguage } from '../lib/tajik';
import s from '../features/Pages.module.css';

export function SpeakTranslation({
  text,
  language = 'ru',
}: {
  text: string;
  language?: OutputLanguage;
}) {
  const [speaking, setSpeaking] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const current = useRef<SpeechSynthesisUtterance | null>(null);
  const audio = useRef<HTMLAudioElement | null>(null);
  const url = useRef<string | null>(null);
  const pending = useRef<AbortController | null>(null);
  const generation = useRef(0);
  const browserSpeech = typeof window.speechSynthesis !== 'undefined';
  const supported = language === 'tg' || browserSpeech;

  function cleanup() {
    generation.current++;
    pending.current?.abort();
    pending.current = null;
    current.current = null;
    if (browserSpeech) window.speechSynthesis.cancel();
    if (audio.current) {
      audio.current.pause();
      audio.current.src = '';
      audio.current = null;
    }
    if (url.current) {
      URL.revokeObjectURL(url.current);
      url.current = null;
    }
  }
  function stop() {
    cleanup();
    setSpeaking(false);
    setLoading(false);
  }
  useEffect(() => {
    stop();
    setError('');
  }, [text, language]);
  useEffect(() => {
    const hide = () => {
      if (document.hidden) stop();
    };
    document.addEventListener('visibilitychange', hide);
    return () => {
      cleanup();
      document.removeEventListener('visibilitychange', hide);
    };
  }, []);

  async function speak() {
    if (speaking || loading) {
      stop();
      return;
    }
    if (!text.trim() || !supported) return;
    stop();
    setError('');
    if (language === 'tg') {
      if (text.trim().length > 500) {
        setError('Для озвучки на таджикском оставьте не более 500 символов.');
        return;
      }
      const token = generation.current;
      const controller = new AbortController();
      pending.current = controller;
      setLoading(true);
      try {
        const response = await fetch('/api/speech', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ text: text.trim(), language }),
          signal: controller.signal,
        });
        if (!response.ok) {
          const data = await response.json().catch(() => ({}));
          throw new Error(data.message || 'Не удалось подготовить озвучку. Повторите попытку.');
        }
        const blob = await response.blob();
        if (token !== generation.current) return;
        url.current = URL.createObjectURL(blob);
        const player = new Audio(url.current);
        audio.current = player;
        player.onended = () => {
          if (token === generation.current) stop();
        };
        player.onerror = () => {
          if (token === generation.current) {
            stop();
            setError('Не удалось воспроизвести звук. Повторите попытку.');
          }
        };
        setLoading(false);
        setSpeaking(true);
        await player.play();
      } catch (e) {
        if (token !== generation.current) return;
        stop();
        setError((e as Error).message);
      }
      return;
    }
    const synth = window.speechSynthesis;
    const utterance = new SpeechSynthesisUtterance(text.trim());
    utterance.lang = 'ru-RU';
    const russian = synth.getVoices().find((voice) => /^ru(?:-|_|$)/i.test(voice.lang));
    if (russian) utterance.voice = russian;
    utterance.onend = () => {
      if (current.current === utterance) {
        current.current = null;
        setSpeaking(false);
      }
    };
    utterance.onerror = (event) => {
      if (current.current !== utterance) return;
      current.current = null;
      setSpeaking(false);
      if (!['canceled', 'interrupted'].includes(event.error))
        setError(
          'Не удалось озвучить текст. Проверьте наличие русского голоса в настройках устройства.',
        );
    };
    current.current = utterance;
    setSpeaking(true);
    try {
      synth.speak(utterance);
    } catch {
      stop();
      setError('Озвучка недоступна в этом браузере.');
    }
  }
  return (
    <div>
      <button className={s.secondary} disabled={!supported || !text.trim()} onClick={speak}>
        {speaking || loading ? <Square size={16} /> : <Volume2 size={16} />}
        {loading
          ? 'Отменить подготовку озвучки'
          : speaking
            ? 'Остановить озвучку'
            : 'Озвучить перевод'}
      </button>
      {loading && <p role="status">Готовим таджикскую озвучку…</p>}
      {(!supported || error) && (
        <p role="status">{error || 'Озвучка недоступна в этом браузере.'}</p>
      )}
    </div>
  );
}
