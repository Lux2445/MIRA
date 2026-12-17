import React, { useCallback, useState } from 'react';
import { StatusBar, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AppProvider, useApp } from '../contexts/AppContext';
import { Navigation } from '../navigation/Navigation';
import { Splash } from '../ui-component/Brand';
import { Loading } from '../ui-component/Controls';
import { styles } from '../config/theme';
function Root() {
  const { ready } = useApp();
  const [intro, setIntro] = useState(true);
  const finish = useCallback(() => setIntro(false), []);
  return (
    <View style={styles.page}>
      <StatusBar barStyle="light-content" />
      {ready ? <Navigation /> : <Loading />}
      {intro && <Splash onFinish={finish} />}
    </View>
  );
}
export default function App() {
  return (
    <SafeAreaProvider>
      <AppProvider>
        <Root />
      </AppProvider>
    </SafeAreaProvider>
  );
}
