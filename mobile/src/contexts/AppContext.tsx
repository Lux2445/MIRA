import React, {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Keychain from 'react-native-keychain';
import { Api, defaults } from '../services/api';
import type { Preferences } from '../types';
import {
  emptySentence,
  type LiveSentence,
} from '../module/translation/live-sentence';
const Context = createContext<null | {
  preferences: Preferences;
  api: Api;
  ready: boolean;
  sentence: LiveSentence;
  setSentence: React.Dispatch<React.SetStateAction<LiveSentence>>;
  save: (value: Preferences, token?: string) => Promise<void>;
}>(null);
export function AppProvider({ children }: React.PropsWithChildren) {
  const [sentence, setSentence] = useState(emptySentence);
  const [preferences, setPreferences] = useState(defaults),
    [token, setToken] = useState(''),
    [ready, setReady] = useState(false);
  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const saved = await AsyncStorage.getItem('mira.preferences');
        const credentials = await Keychain.getGenericPassword({
          service: 'mira.admin',
        });
        if (mounted) {
          if (saved) setPreferences({ ...defaults, ...JSON.parse(saved) });
          if (credentials) setToken(credentials.password);
        }
      } finally {
        if (mounted) setReady(true);
      }
    })().catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);
  const api = useMemo(
    () => new Api(preferences.server, token),
    [preferences.server, token],
  );
  async function save(value: Preferences, nextToken?: string) {
    // Credentials never follow a user to a different server.
    if (value.server !== preferences.server && nextToken === undefined)
      nextToken = '';
    if (nextToken !== undefined) {
      if (nextToken)
        await Keychain.setGenericPassword('admin', nextToken, {
          service: 'mira.admin',
        });
      else await Keychain.resetGenericPassword({ service: 'mira.admin' });
      setToken(nextToken);
    }
    await AsyncStorage.setItem('mira.preferences', JSON.stringify(value));
    setPreferences(value);
  }
  return (
    <Context.Provider
      value={{ preferences, api, ready, save, sentence, setSentence }}
    >
      {children}
    </Context.Provider>
  );
}
export function useApp() {
  const value = useContext(Context);
  if (!value) throw new Error('Missing AppProvider');
  return value;
}
