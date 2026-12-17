import React, { useState } from 'react';
import { FlatList, Text, View } from 'react-native';
import { useApp } from '../../contexts/AppContext';
import { useResource } from '../../hooks/useResource';
import { styles } from '../../config/theme';
import { Button, Notice } from '../../ui-component/Controls';
import { SignVideo } from '../../ui-component/SignVideo';
import { message } from '../../services/api';
type Sample = {
  id: string;
  label: string;
  performerId: string;
  status: string;
  videoUrl: string;
  consent: boolean;
};
export function SamplesScreen() {
  const { api } = useApp();
  const { data, error, loading, refresh } = useResource<{ items: Sample[] }>(
    '/samples',
  );
  const [selected, setSelected] = useState(''),
    [busy, setBusy] = useState(false),
    [failure, setFailure] = useState('');
  async function action(sample: Sample, status: string) {
    setBusy(true);
    setFailure('');
    try {
      if (status === 'prepare')
        await api.request(`/samples/${sample.id}/prepare`, { method: 'POST' });
      else
        await api.request(`/samples/${sample.id}`, {
          method: 'PATCH',
          body: JSON.stringify({ status }),
        });
      await refresh();
    } catch (e) {
      setFailure(message(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <FlatList
      data={data?.items || []}
      keyExtractor={i => i.id}
      refreshing={loading}
      onRefresh={() => void refresh()}
      contentContainerStyle={styles.content}
      ListHeaderComponent={
        <View style={{ gap: 12 }}>
          <Text style={styles.title}>Проверка примеров.</Text>
          <Text style={styles.muted}>
            Подтверждайте только корректные жесты с согласием исполнителя. Для
            просмотра нужен ключ администратора.
          </Text>
          <Notice error={failure || error} />
        </View>
      }
      renderItem={({ item }) => (
        <View style={styles.card}>
          <Text style={styles.subtitle}>{item.label}</Text>
          <Text style={styles.muted}>
            {item.performerId} · {item.status}
          </Text>
          {selected === item.id ? (
            <SignVideo key={item.id} uri={item.videoUrl} />
          ) : (
            <Button
              secondary
              title="Посмотреть"
              onPress={() => setSelected(item.id)}
            />
          )}
          <View style={styles.row}>
            <Button
              title="Подтвердить"
              disabled={busy || !item.consent}
              onPress={() => void action(item, 'approved')}
            />
            <Button
              secondary
              title="Отклонить"
              disabled={busy}
              onPress={() => void action(item, 'rejected')}
            />
            <Button
              secondary
              title="Подготовить"
              disabled={busy || item.status !== 'approved'}
              onPress={() => void action(item, 'prepare')}
            />
          </View>
        </View>
      )}
    />
  );
}
