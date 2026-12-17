import React, { useState } from 'react';
import { Linking, ScrollView, Text, View } from 'react-native';
import { useApp } from '../../contexts/AppContext';
import { styles } from '../../config/theme';
import { Button, Input, Notice } from '../../ui-component/Controls';
import { SignVideo } from '../../ui-component/SignVideo';
import { SignAvatar } from '../../ui-component/SignAvatar';
import type { AvatarTranslation } from '../../../../packages/shared/src/avatar';
import { message } from '../../services/api';
import type { Translation } from '../../types';
export function TextToSignScreen() {
  const { api } = useApp();
  const [text, setText] = useState(''),
    [result, setResult] = useState<Translation>(),
    [avatar, setAvatar] = useState<AvatarTranslation>(),
    [showAvatar, setShowAvatar] = useState(true),
    [run, setRun] = useState(0),
    [index, setIndex] = useState(0),
    [speed, setSpeed] = useState(1),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const playable =
    result?.tokens.filter(t => t.supported && t.sign?.videoUrl) || [];
  const current = playable[index];
  const motions = avatar?.tokens.filter(t => t.clip) || [];
  const motion = motions[index];
  async function translate() {
    setBusy(true);
    setError('');
    setAvatar(undefined);
    setResult(undefined);
    setIndex(0);
    try {
      const request = { method: 'POST', body: JSON.stringify({ text }) };
      if (showAvatar)
        setAvatar(
          await api.request<AvatarTranslation>(
            '/translate/text-to-avatar',
            request,
          ),
        );
      else
        setResult(
          await api.request<Translation>('/translate/text-to-sign', request),
        );
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <ScrollView
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
      <Text style={styles.title}>Слова в движении.</Text>
      <Text style={styles.muted}>
        Пословный показ жестов РЖЯ. Попробуйте «Привет, мир!».
      </Text>
      <Button
        secondary
        disabled={busy}
        title={showAvatar ? 'Открыть словарные видео' : 'Показать 3D-аватар'}
        onPress={() => {
          setShowAvatar(!showAvatar);
          setAvatar(undefined);
          setResult(undefined);
          setError('');
        }}
      />
      {showAvatar && (
        <>
          <Text style={styles.muted}>
            Аватар воспроизводит четыре словарных жеста. Движения перенесены из
            Slovo автоматически, точность показа ещё проверяется.
          </Text>
          <Button
            secondary
            title="Лицензия Slovo"
            disabled={!api.server}
            onPress={() => {
              void Linking.openURL(api.media('/api/avatar/license')).catch(e =>
                setError(message(e)),
              );
            }}
          />
        </>
      )}
      <Input
        multiline
        accessibilityLabel="Текст для перевода в жесты"
        value={text}
        onChangeText={setText}
        maxLength={2000}
        placeholder="Введите слово или короткую фразу…"
      />
      <Button
        title={busy ? 'Подбираем жесты…' : 'Показать жесты'}
        disabled={busy || !text.trim()}
        onPress={() => void translate()}
      />
      <Notice error={error} />
      {!!avatar?.unsupported.length && (
        <Notice
          text={`Нет движений для аватара: ${avatar.unsupported.join(', ')}`}
        />
      )}
      {motion?.clip && (
        <View style={styles.card}>
          <Text style={styles.subtitle}>
            {motion.text} · {index + 1}/{motions.length}
          </Text>
          <SignAvatar
            key={`${run}:${index}:${motion.clip}`}
            id={motion.clip}
            speed={speed}
            onEnd={() => setIndex(i => Math.min(i + 1, motions.length - 1))}
          />
          <View style={styles.row}>
            <Button
              secondary
              title="Сначала"
              onPress={() => {
                setIndex(0);
                setRun(i => i + 1);
              }}
            />
            {[0.5, 1, 1.5].map(s => (
              <Button
                key={s}
                secondary={s !== speed}
                title={`${s}×`}
                onPress={() => setSpeed(s)}
              />
            ))}
          </View>
        </View>
      )}
      {!!result?.unsupported.length && (
        <Notice text={`Нет видео: ${result.unsupported.join(', ')}`} />
      )}
      {current?.sign?.videoUrl && (
        <View style={styles.card}>
          <Text style={styles.subtitle}>
            {current.text} · {index + 1}/{playable.length}
          </Text>
          <SignVideo
            key={`${index}:${current.sign.videoUrl}`}
            uri={current.sign.videoUrl}
            rate={speed}
            onEnd={() => setIndex(i => Math.min(i + 1, playable.length - 1))}
          />
          <View style={styles.row}>
            <Button
              secondary
              title="Назад"
              disabled={index === 0}
              onPress={() => setIndex(i => i - 1)}
            />
            <Button
              secondary
              title="Далее"
              disabled={index === playable.length - 1}
              onPress={() => setIndex(i => i + 1)}
            />
            {[0.5, 1, 1.5].map(s => (
              <Button
                key={s}
                secondary={s !== speed}
                title={`${s}×`}
                onPress={() => setSpeed(s)}
              />
            ))}
          </View>
        </View>
      )}
    </ScrollView>
  );
}
