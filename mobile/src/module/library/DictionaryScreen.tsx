import React, { useMemo, useState } from 'react';
import { FlatList, Modal, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { styles } from '../../config/theme';
import { useResource } from '../../hooks/useResource';
import { Button, Input, Notice } from '../../ui-component/Controls';
import { SignVideo } from '../../ui-component/SignVideo';
import type { Sign } from '../../types';
export function DictionaryScreen() {
  const { data, error, loading, refresh } = useResource<{ items: Sign[] }>(
    '/signs',
  );
  const [query, setQuery] = useState(''),
    [selected, setSelected] = useState<Sign>();
  const items = useMemo(
    () =>
      (data?.items || []).filter(s =>
        s.label
          .toLocaleLowerCase('ru')
          .includes(query.trim().toLocaleLowerCase('ru')),
      ),
    [data, query],
  );
  return (
    <View style={styles.page}>
      <FlatList
        data={items}
        keyExtractor={s => s.id}
        contentContainerStyle={styles.content}
        refreshing={loading}
        onRefresh={() => void refresh()}
        keyboardShouldPersistTaps="handled"
        initialNumToRender={12}
        windowSize={5}
        ListHeaderComponent={
          <View style={{ gap: 14 }}>
            <Text style={styles.title}>Словарь жестов.</Text>
            <Input
              accessibilityLabel="Поиск жеста"
              value={query}
              onChangeText={setQuery}
              placeholder="Найти жест…"
            />
            <Notice error={error} text={`${items.length} записей`} />
          </View>
        }
        ListEmptyComponent={
          !loading ? (
            <Text style={styles.muted}>
              Ничего не найдено. Измените запрос или обновите список.
            </Text>
          ) : undefined
        }
        renderItem={({ item }) => (
          <View style={styles.card}>
            <Text style={styles.subtitle}>{item.label}</Text>
            <Text numberOfLines={2} style={styles.muted}>
              {item.description || 'Видеопример из словаря'}
            </Text>
            <Button
              secondary
              title="Посмотреть жест"
              disabled={!item.videoUrl}
              onPress={() => setSelected(item)}
            />
          </View>
        )}
      />
      <Modal
        visible={!!selected}
        animationType="slide"
        onRequestClose={() => setSelected(undefined)}
      >
        <SafeAreaView style={styles.page}>
          <View style={styles.content}>
            <Button
              secondary
              title="Закрыть"
              onPress={() => setSelected(undefined)}
            />
            <Text style={styles.title}>{selected?.label}</Text>
            {selected?.videoUrl && (
              <SignVideo key={selected.id} uri={selected.videoUrl} />
            )}
          </View>
        </SafeAreaView>
      </Modal>
    </View>
  );
}
