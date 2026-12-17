import React, { useState } from 'react';
import { Alert, FlatList, Text, View } from 'react-native';
import Clipboard from '@react-native-clipboard/clipboard';
import { useResource } from '../../hooks/useResource';
import { useApp } from '../../contexts/AppContext';
import { styles } from '../../config/theme';
import { Button, Input, Notice } from '../../ui-component/Controls';
import { message } from '../../services/api';
import type { HistoryItem } from '../../types';
export function HistoryScreen() {
  const { api } = useApp();
  const { data, error, loading, refresh } = useResource<{
    items: HistoryItem[];
  }>('/history');
  const [query, setQuery] = useState(''),
    [actionError, setError] = useState('');
  function remove(item: HistoryItem) {
    Alert.alert('Удалить перевод?', item.text, [
      { text: 'Отмена', style: 'cancel' },
      {
        text: 'Удалить',
        style: 'destructive',
        onPress: () => {
          void api
            .request(`/history/${encodeURIComponent(item.id)}`, {
              method: 'DELETE',
            })
            .then(refresh)
            .catch(e => setError(message(e)));
        },
      },
    ]);
  }
  return (
    <FlatList
      data={(data?.items || []).filter(x =>
        x.text.toLocaleLowerCase('ru').includes(query.toLocaleLowerCase('ru')),
      )}
      keyExtractor={x => x.id}
      contentContainerStyle={styles.content}
      refreshing={loading}
      onRefresh={() => void refresh()}
      ListHeaderComponent={
        <View style={{ gap: 14 }}>
          <Text style={styles.title}>История переводов.</Text>
          <Text style={styles.muted}>
            История общая для устройств, подключённых к этому серверу.
          </Text>
          <Input
            accessibilityLabel="Поиск по истории"
            value={query}
            onChangeText={setQuery}
            placeholder="Найти перевод…"
          />
          <Notice error={actionError || error} />
        </View>
      }
      ListEmptyComponent={
        !loading ? (
          <Text style={styles.muted}>
            Сохраните первый перевод с экрана камеры.
          </Text>
        ) : undefined
      }
      renderItem={({ item }) => (
        <View style={styles.card}>
          <Text style={styles.muted}>
            {new Date(item.createdAt).toLocaleString('ru-RU')}
          </Text>
          <Text selectable style={styles.text}>
            {item.text}
          </Text>
          <View style={styles.row}>
            <Button
              secondary
              title="Копировать"
              onPress={() => Clipboard.setString(item.text)}
            />
            <Button secondary title="Удалить" onPress={() => remove(item)} />
          </View>
        </View>
      )}
    />
  );
}
