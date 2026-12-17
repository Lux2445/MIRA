import React, { useEffect, useRef, useState } from 'react';
import { AppState, Platform, View } from 'react-native';
import Tts from 'react-native-tts';
import { Button, Notice } from './Controls';

export function SpeakTranslation({ text }: { text: string }) {
  const [speaking, setSpeaking] = useState(false);
  const [error, setError] = useState('');
  const generation = useRef(0);
  const utterance = useRef<string | number | null>(null);
  function stop() {
    generation.current++;
    utterance.current = null;
    void Tts.stop().catch(() => {});
    setSpeaking(false);
  }
  useEffect(() => {
    if (!text.trim()) stop();
  }, [text]);
  useEffect(() => {
    const finish = (event: Object) => {
      const { utteranceId } = event as { utteranceId?: string | number };
      if (String(utteranceId) === String(utterance.current)) {
        utterance.current = null;
        setSpeaking(false);
      }
    };
    const subscriptions = [
      Tts.addListener('tts-finish', finish),
      Tts.addListener('tts-cancel', finish),
      Tts.addListener('tts-error', event => {
        if (
          String((event as { utteranceId?: string | number }).utteranceId) !==
          String(utterance.current)
        )
          return;
        finish(event);
        setError(
          'Не удалось воспроизвести перевод. Проверьте русский голос и громкость устройства.',
        );
      }),
      AppState.addEventListener('change', state => {
        if (state !== 'active') stop();
      }),
    ];
    return () => {
      generation.current++;
      utterance.current = null;
      subscriptions.forEach(sub => sub.remove());
      void Tts.stop().catch(() => {});
    };
  }, []);
  async function speak() {
    if (speaking) {
      stop();
      return;
    }
    const snapshot = text.trim();
    if (!snapshot) return;
    const id = ++generation.current;
    setSpeaking(true);
    setError('');
    try {
      await Tts.getInitStatus();
      await Tts.setDefaultLanguage('ru-RU');
      if (Platform.OS === 'ios') await Tts.setIgnoreSilentSwitch('ignore');
      if (generation.current !== id) return;
      utterance.current = await Tts.speak(snapshot);
    } catch {
      if (generation.current !== id) return;
      setSpeaking(false);
      setError(
        'Озвучка недоступна. Установите русский голос в системных настройках синтеза речи.',
      );
    }
  }
  return (
    <View>
      <Button
        title={speaking ? 'Остановить озвучку' : 'Озвучить перевод'}
        disabled={!text.trim()}
        onPress={() => void speak()}
      />
      <Notice error={error} />
    </View>
  );
}
