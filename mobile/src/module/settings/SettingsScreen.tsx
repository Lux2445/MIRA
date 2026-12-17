import React, { useState } from 'react';
import { ScrollView, Switch, Text, View } from 'react-native';
import { useApp } from '../../contexts/AppContext';
import { Api, message, normalizeServer } from '../../services/api';
import { colors, styles } from '../../config/theme';
import { Button, Input, Notice } from '../../ui-component/Controls';
export function SettingsScreen() {
  const { preferences, save } = useApp();
  const [draft, setDraft] = useState(preferences),
    [token, setToken] = useState<string>(),
    [error, setError] = useState(''),
    [notice, setNotice] = useState(''),
    [busy, setBusy] = useState(false);
  async function connect() {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const server = normalizeServer(draft.server);
      const health = await new Api(server).request<{ status: string }>(
        '/health',
      );
      if (health.status !== 'ok')
        throw new Error('Сервер доступен, но база или модель пока не готовы.');
      await save({ ...draft, server }, token);
      setNotice('Подключено. Настройки сохранены.');
      setToken(undefined);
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
      <Text style={styles.title}>Ваше пространство.</Text>
      <View style={styles.card}>
        <Text style={styles.subtitle}>Сервер MIRA</Text>
        <Text style={styles.muted}>
          Приложение работает нативно. Сервер нужен для модели жестов, словаря и
          истории. Укажите HTTPS-адрес своего сервера.
        </Text>
        <Input
          accessibilityLabel="Адрес сервера"
          value={draft.server}
          onChangeText={server => setDraft({ ...draft, server })}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          placeholder="https://…ngrok-free.app"
        />
        <Text style={styles.muted}>
          Android-эмулятор: http://10.0.2.2:3001. На телефоне localhost означает
          сам телефон.
        </Text>
      </View>
      <View style={styles.card}>
        <Text style={styles.subtitle}>Камера</Text>
        <View style={styles.row}>
          <Switch
            accessibilityLabel="Показывать скелет"
            value={draft.showSkeleton}
            onValueChange={showSkeleton => setDraft({ ...draft, showSkeleton })}
            trackColor={{ true: colors.accent }}
          />
          <Text style={styles.text}>Показывать скелет</Text>
        </View>
        <View style={styles.row}>
          <Switch
            accessibilityLabel="Фронтальная камера"
            value={draft.frontCamera}
            onValueChange={frontCamera => setDraft({ ...draft, frontCamera })}
            trackColor={{ true: colors.accent }}
          />
          <Text style={styles.text}>Фронтальная камера</Text>
        </View>
        <Text style={styles.muted}>
          Частота анализа. На слабом телефоне выберите 6 кадров/с.
        </Text>
        <View style={styles.row}>
          {[6, 10, 15].map(fps => (
            <Button
              key={fps}
              title={`${fps} кадров/с`}
              secondary={fps !== draft.fps}
              onPress={() => setDraft({ ...draft, fps })}
            />
          ))}
        </View>
      </View>
      <View style={styles.card}>
        <Text style={styles.subtitle}>Доступ к обучению</Text>
        <Input
          accessibilityLabel="Ключ администратора"
          secureTextEntry
          value={token ?? ''}
          onChangeText={setToken}
          autoCapitalize="none"
          placeholder="Новый ключ (необязательно)"
        />
        <Text style={styles.muted}>
          Ключ хранится в защищённом хранилище телефона. При смене сервера
          прежний ключ удаляется.
        </Text>
        <Button
          secondary
          title="Удалить сохранённый ключ"
          onPress={() => {
            setToken('');
            setNotice('Ключ будет удалён после сохранения.');
          }}
        />
      </View>
      <Notice error={error} text={notice} />
      <Button
        disabled={busy || !draft.server.trim()}
        title={busy ? 'Проверяем соединение…' : 'Подключить и сохранить'}
        onPress={() => void connect()}
      />
    </ScrollView>
  );
}
