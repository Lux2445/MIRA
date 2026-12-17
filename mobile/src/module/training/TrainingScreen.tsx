import React, { useEffect, useState } from 'react';
import {
  Alert,
  PermissionsAndroid,
  Platform,
  ScrollView,
  Switch,
  Text,
  View,
} from 'react-native';
import {
  launchCamera,
  launchImageLibrary,
  type Asset,
} from 'react-native-image-picker';
import { useApp } from '../../contexts/AppContext';
import { useResource } from '../../hooks/useResource';
import { styles } from '../../config/theme';
import { Button, Input, Notice } from '../../ui-component/Controls';
import { message } from '../../services/api';
import type { Model } from '../../types';
export function TrainingScreen() {
  const { api } = useApp();
  const { data, error, refresh } = useResource<
    { items?: Model[]; models?: Model[] } | Model[]
  >('/models?compact=1');
  const models = Array.isArray(data) ? data : data?.items || data?.models || [];
  const [label, setLabel] = useState(''),
    [performer, setPerformer] = useState(''),
    [consent, setConsent] = useState(false),
    [asset, setAsset] = useState<Asset>(),
    [epochs, setEpochs] = useState('30'),
    [architecture, setArchitecture] = useState('tcn'),
    [busy, setBusy] = useState(false),
    [notice, setNotice] = useState(''),
    [failure, setFailure] = useState(''),
    [job, setJob] = useState(''),
    [progress, setProgress] = useState<Record<string, unknown>>();
  useEffect(() => {
    if (!job) return;
    let disposed = false;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      try {
        const result = await api.request<Record<string, unknown>>(
          `/training/${encodeURIComponent(job)}`,
        );
        if (disposed) return;
        setProgress(result);
        if (!['completed', 'failed', 'stopped'].includes(String(result.status)))
          timer = setTimeout(poll, 3000);
        else void refresh();
      } catch (e) {
        if (!disposed) setFailure(message(e));
      }
    };
    void poll();
    return () => {
      disposed = true;
      clearTimeout(timer);
    };
  }, [api, job, refresh]);
  async function run(action: () => Promise<void>) {
    setBusy(true);
    setFailure('');
    try {
      await action();
    } catch (e) {
      setFailure(message(e));
    } finally {
      setBusy(false);
    }
  }
  async function record() {
    if (Platform.OS === 'android') {
      const granted = await PermissionsAndroid.request(
        PermissionsAndroid.PERMISSIONS.CAMERA,
      );
      if (granted !== PermissionsAndroid.RESULTS.GRANTED)
        throw new Error('Разрешите доступ к камере.');
    }
    const result = await launchCamera({
      mediaType: 'video',
      videoQuality: 'low',
      durationLimit: 15,
      formatAsMp4: true,
      saveToPhotos: false,
    });
    if (result.errorMessage) throw new Error(result.errorMessage);
    if (result.assets?.[0]) setAsset(result.assets[0]);
  }
  async function upload() {
    if (!asset?.uri) return;
    const form = new FormData();
    form.append('label', label.trim());
    form.append('performerId', performer.trim());
    form.append('consent', 'true');
    form.append('approved', 'false');
    form.append('file', {
      uri: asset.uri,
      type: asset.type || 'video/mp4',
      name: asset.fileName || 'sample.mp4',
    } as unknown as Blob);
    await api.request('/signs/upload', { method: 'POST', body: form });
    setNotice(
      'Пример загружен. Перед обучением его нужно проверить и подготовить.',
    );
    setAsset(undefined);
  }
  function train() {
    const count = Number(epochs);
    if (!Number.isInteger(count) || count < 1 || count > 200) {
      setFailure('Число эпох: целое от 1 до 200.');
      return;
    }
    Alert.alert(
      'Запустить обучение?',
      'Обучение использует ресурсы сервера. Активная модель не переключается автоматически.',
      [
        { text: 'Отмена', style: 'cancel' },
        {
          text: 'Запустить',
          onPress: () =>
            void run(async () => {
              const r = await api.request<{ id?: string; jobId?: string }>(
                '/models/train',
                {
                  method: 'POST',
                  body: JSON.stringify({ architecture, epochs: count }),
                },
              );
              setJob(r.id || r.jobId || '');
              setNotice('Задача обучения отправлена на сервер.');
            }),
        },
      ],
    );
  }
  return (
    <ScrollView
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
      <Text style={styles.title}>Учимся понимать.</Text>
      <Notice error={failure || error} text={notice} />
      <View style={styles.card}>
        <Text style={styles.subtitle}>Обучающий пример</Text>
        <Input
          value={label}
          onChangeText={setLabel}
          placeholder="Название жеста"
        />
        <Input
          value={performer}
          onChangeText={setPerformer}
          placeholder="Идентификатор исполнителя"
          autoCapitalize="none"
        />
        <View style={styles.row}>
          <Switch
            value={consent}
            onValueChange={setConsent}
            accessibilityLabel="Согласие исполнителя"
          />
          <Text style={[styles.muted, { flex: 1 }]}>
            Есть согласие исполнителя на использование видео для обучения
          </Text>
        </View>
        <Button
          secondary
          title={asset?.fileName || 'Выбрать видео MP4'}
          onPress={() =>
            void launchImageLibrary({
              mediaType: 'video',
              selectionLimit: 1,
              formatAsMp4: true,
            })
              .then(r => {
                if (r.errorMessage) throw new Error(r.errorMessage);
                if (r.assets?.[0]) setAsset(r.assets[0]);
              })
              .catch(e => setFailure(message(e)))
          }
        />
        <Button
          secondary
          title="Записать пример камерой"
          disabled={busy}
          onPress={() => void run(record)}
        />
        <Button
          title="Загрузить пример"
          disabled={
            busy || !consent || !label.trim() || !performer.trim() || !asset
          }
          onPress={() => void run(upload)}
        />
      </View>
      <View style={styles.card}>
        <Text style={styles.subtitle}>Новый эксперимент</Text>
        <View style={styles.row}>
          {['tcn', 'gru', 'lstm'].map(a => (
            <Button
              key={a}
              title={a.toUpperCase()}
              secondary={a !== architecture}
              onPress={() => setArchitecture(a)}
            />
          ))}
        </View>
        <Input
          value={epochs}
          onChangeText={setEpochs}
          keyboardType="number-pad"
          accessibilityLabel="Число эпох"
        />
        <Button title="Запустить обучение" disabled={busy} onPress={train} />
        {progress && (
          <Text selectable style={styles.muted}>
            {JSON.stringify(progress, null, 2)}
          </Text>
        )}
      </View>
      <Text style={styles.subtitle}>Версии моделей · {models.length}</Text>
      {models.map(model => (
        <View key={model.id} style={styles.card}>
          <Text style={styles.subtitle}>{model.name || model.id}</Text>
          <Text style={styles.muted}>
            {model.architecture} ·{' '}
            {model.classes?.length || model.numClasses || '—'} классов
          </Text>
          {model.metrics && (
            <Text selectable style={styles.muted}>
              {Object.entries(model.metrics).filter(([,value])=>typeof value!=='object').map(([key,value])=>`${key}: ${typeof value==='number' ? Math.round(value*10000)/10000 : value}`).join('\n')}
            </Text>
          )}
          <Button
            title={model.active ? 'Активна' : 'Активировать'}
            disabled={model.active || busy}
            secondary
            onPress={() =>
              Alert.alert('Переключить модель?', model.name || model.id, [
                { text: 'Отмена', style: 'cancel' },
                {
                  text: 'Активировать',
                  onPress: () =>
                    void run(async () => {
                      await api.request('/models/activate', {
                        method: 'POST',
                        body: JSON.stringify({ id: model.id }),
                      });
                      await refresh();
                    }),
                },
              ])
            }
          />
        </View>
      ))}
    </ScrollView>
  );
}
