import React, { useCallback, useEffect, useState } from 'react';
import {
  AppState,
  Linking,
  PermissionsAndroid,
  Platform,
  ScrollView,
  Share,
  Text,
  View,
} from 'react-native';
import Clipboard from '@react-native-clipboard/clipboard';
import { useApp } from '../../contexts/AppContext';
import { colors, styles } from '../../config/theme';
import { Button, Input, Notice } from '../../ui-component/Controls';
import { TrackingCamera } from '../../ui-component/TrackingCamera';
import { SpeakTranslation } from '../../ui-component/SpeakTranslation';
import { useRecognition } from '../../hooks/useRecognition';
import { message } from '../../services/api';
import {
  appendSign,
  editSentence,
  emptySentence,
  finishSentence,
} from './live-sentence';
import { composeSentence, removeLastWord } from './sentence';

export function TranslatorScreen() {
  const { preferences, api, sentence, setSentence } = useApp();
  const [enabled, setEnabled] = useState(false),
    [foreground, setForeground] = useState(AppState.currentState === 'active');
  const [draft, setDraft] = useState(''),
    [error, setError] = useState(''),
    [notice, setNotice] = useState('');
  const receive = useCallback((word: string) => {
    setSentence(previous => appendSign(previous, word));
    setDraft('');
  }, [setSentence]);
  const recognition = useRecognition(enabled && foreground, receive);
  useEffect(() => {
    const sub = AppState.addEventListener('change', s =>
      setForeground(s === 'active'),
    );
    return () => sub.remove();
  }, []);
  async function toggle() {
    setError('');
    if (enabled) {
      setEnabled(false);
      return;
    }
    if (!preferences.server) {
      setError('Сначала подключите сервер в разделе «Ещё → Настройки».');
      return;
    }
    if (Platform.OS === 'android') {
      const permission = await PermissionsAndroid.request(
        PermissionsAndroid.PERMISSIONS.CAMERA,
      );
      if (permission !== PermissionsAndroid.RESULTS.GRANTED) {
        setError('Разрешите доступ к камере в настройках телефона.');
        return;
      }
    }
    setEnabled(true);
  }
  async function save() {
    try {
      await api.request('/history', {
        method: 'POST',
        body: JSON.stringify({
          text: sentence.text,
          direction: 'sign-to-text',
        }),
      });
      setNotice('Перевод сохранён');
    } catch (e) {
      setError(message(e));
    }
  }
  return (
    <ScrollView
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
      <Text style={styles.title}>Жесты становятся словами.</Text>
      <Text style={styles.muted}>
        Показывайте изученные жесты по одному. Точность зависит от жеста и
        условий съёмки.
      </Text>
      {enabled && foreground ? (
        <TrackingCamera
          active={enabled && foreground}
          frontCamera={preferences.frontCamera}
          fps={preferences.fps}
          showSkeleton={preferences.showSkeleton}
          onFrame={recognition.send}
          onError={value => {
            setError(value);
            setEnabled(false);
          }}
        />
      ) : (
        <View
          style={[styles.card, { minHeight: 180, justifyContent: 'center' }]}
        >
          <Text style={styles.subtitle}>Пространство для ваших рук</Text>
          <Text style={styles.muted}>
            Руки и плечи должны быть полностью в кадре. Видео не отправляется на
            сервер.
          </Text>
        </View>
      )}
      <Button
        title={enabled ? 'Остановить камеру' : 'Включить камеру'}
        onPress={() => void toggle().catch(e => setError(message(e)))}
      />
      <Notice error={error || recognition.error} text={notice} />
      {error.includes('камер') && (
        <Button
          secondary
          title="Настройки телефона"
          onPress={() => void Linking.openSettings()}
        />
      )}
      <View style={styles.card}>
        <Text style={styles.muted}>{recognition.status}</Text>
        <Text style={styles.subtitle}>
          {recognition.prediction.label ||
            recognition.prediction.candidate ||
            'Ожидание жеста'}
        </Text>
        {recognition.prediction.confidence != null && (
          <Text style={{ color: colors.accent }}>
            Уверенность модели:{' '}
            {Math.round(recognition.prediction.confidence * 100)}%
          </Text>
        )}
      </View>
      <View style={styles.card}>
        <Text style={styles.subtitle}>Ваше предложение</Text>
        <Input
          accessibilityLabel="Текст перевода"
          multiline
          value={sentence.text}
          onChangeText={text => {
            setSentence(editSentence(text));
            setDraft('');
          }}
          placeholder="Здесь появится перевод…"
        />
        {!!sentence.words.length && (
          <Text style={styles.muted}>
            Исходные слова: {sentence.words.join(' · ')}
          </Text>
        )}
        <SpeakTranslation text={sentence.text} />
        <View style={styles.row}>
          <Button
            secondary
            title="Новое предложение"
            onPress={() => {
              setSentence(finishSentence);
              recognition.reset();
            }}
          />
          <Button
            secondary
            title="Оформить"
            disabled={!sentence.text}
            onPress={() => setDraft(composeSentence(sentence.text))}
          />
          <Button
            secondary
            title="Убрать слово"
            disabled={!sentence.text}
            onPress={() => {
              setSentence(editSentence(removeLastWord(sentence.text)));
              setDraft('');
            }}
          />
        </View>
        {!!draft && (
          <View style={styles.card}>
            <Text style={styles.muted}>
              Проверьте смысл предложенного варианта
            </Text>
            <Input multiline value={draft} onChangeText={setDraft} />
            <Button
              title="Использовать"
              onPress={() => {
                setSentence(editSentence(draft));
                setDraft('');
              }}
            />
            <Button secondary title="Отмена" onPress={() => setDraft('')} />
          </View>
        )}
        <View style={styles.row}>
          <Button
            title="Сохранить"
            disabled={!sentence.text}
            onPress={() => void save()}
          />
          <Button
            secondary
            title="Копировать"
            disabled={!sentence.text}
            onPress={() => {
              Clipboard.setString(sentence.text);
              setNotice('Текст скопирован');
            }}
          />
          <Button
            secondary
            title="Поделиться"
            disabled={!sentence.text}
            onPress={() =>
              void Share.share({ message: sentence.text }).catch(e =>
                setError(message(e)),
              )
            }
          />
          <Button
            secondary
            title="Очистить"
            onPress={() => {
              setSentence(emptySentence());
              setDraft('');
              recognition.reset();
            }}
          />
        </View>
      </View>
    </ScrollView>
  );
}
