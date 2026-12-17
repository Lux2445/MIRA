import React, { useEffect, useState } from 'react';
import {
  BackHandler,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, styles } from '../config/theme';
import { Brand } from '../ui-component/Brand';
import { Button } from '../ui-component/Controls';
import { TranslatorScreen } from '../module/translation/TranslatorScreen';
import { TextToSignScreen } from '../module/translation/TextToSignScreen';
import { DictionaryScreen } from '../module/library/DictionaryScreen';
import { HistoryScreen } from '../module/library/HistoryScreen';
import { SettingsScreen } from '../module/settings/SettingsScreen';
import { TrainingScreen } from '../module/training/TrainingScreen';
import { SamplesScreen } from '../module/training/SamplesScreen';
import { useApp } from '../contexts/AppContext';
type Screen =
  | 'camera'
  | 'text'
  | 'dictionary'
  | 'more'
  | 'history'
  | 'training'
  | 'settings'
  | 'samples';
const tabs: [Screen, string][] = [
  ['camera', 'Камера'],
  ['text', 'Текст'],
  ['dictionary', 'Словарь'],
  ['more', 'Ещё'],
];
export function Navigation() {
  const { preferences } = useApp();
  const [screen, setScreen] = useState<Screen>(
    preferences.server ? 'camera' : 'settings',
  );
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (screen === 'camera') return false;
      setScreen(
        ['settings', 'training', 'history', 'samples'].includes(screen)
          ? 'more'
          : 'camera',
      );
      return true;
    });
    return () => sub.remove();
  }, [screen]);
  return (
    <SafeAreaView style={styles.page}>
      <View
        style={{
          paddingHorizontal: 20,
          paddingVertical: 12,
          borderBottomWidth: 1,
          borderColor: colors.border,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}
      >
        <Brand />
        <Text style={styles.muted}>РЖЯ · эксперимент</Text>
      </View>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        {screen === 'samples' ? (
          <SamplesScreen />
        ) : screen === 'camera' ? (
          <TranslatorScreen />
        ) : screen === 'text' ? (
          <TextToSignScreen />
        ) : screen === 'dictionary' ? (
          <DictionaryScreen />
        ) : screen === 'history' ? (
          <HistoryScreen />
        ) : screen === 'training' ? (
          <TrainingScreen />
        ) : screen === 'settings' ? (
          <SettingsScreen />
        ) : (
          <ScrollView contentContainerStyle={styles.content}>
            <Text style={styles.title}>Ваше пространство.</Text>
            <Button
              secondary
              title="Проверка обучающих примеров"
              onPress={() => setScreen('samples')}
            />
            <Button
              secondary
              title="История переводов"
              onPress={() => setScreen('history')}
            />
            <Button
              secondary
              title="Обучение и модели"
              onPress={() => setScreen('training')}
            />
            <Button
              secondary
              title="Настройки"
              onPress={() => setScreen('settings')}
            />
            <Text style={styles.muted}>
              MIRA — Motion Interpretation & Recognition Assistant. Нативная
              камера, видеословарь и инструменты общения.
            </Text>
          </ScrollView>
        )}
      </KeyboardAvoidingView>
      <View
        style={{
          flexDirection: 'row',
          borderTopWidth: 1,
          borderColor: colors.border,
          paddingTop: 8,
          paddingBottom: 6,
          backgroundColor: colors.surface,
        }}
      >
        {tabs.map(([id, title]) => {
          const active =
            screen === id ||
            (id === 'more' &&
              ['settings', 'training', 'history', 'samples'].includes(screen));
          return (
            <Pressable
              key={id}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              onPress={() => setScreen(id)}
              style={{
                flex: 1,
                minHeight: 52,
                justifyContent: 'center',
                alignItems: 'center',
                borderTopWidth: 2,
                borderColor: active ? colors.accent : 'transparent',
              }}
            >
              <Text
                style={{
                  color: active ? colors.accent : colors.muted,
                  fontWeight: active ? '700' : '400',
                  fontSize: 14,
                }}
              >
                {title}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </SafeAreaView>
  );
}
