import React, { useState } from 'react';
import { Text, View } from 'react-native';
import Video from 'react-native-video';
import { useApp } from '../contexts/AppContext';
import { styles } from '../config/theme';
export function SignVideo({
  uri,
  rate = 1,
  onEnd,
}: {
  uri: string;
  rate?: number;
  onEnd?: () => void;
}) {
  const { api } = useApp();
  const [error, setError] = useState('');
  return (
    <View>
      {error ? (
        <Text style={styles.error}>{error}</Text>
      ) : (
        <Video
          source={{
            uri: api.media(uri),
            headers: { 'ngrok-skip-browser-warning': '1' },
          }}
          style={{
            width: '100%',
            aspectRatio: 3 / 4,
            maxHeight: 440,
            backgroundColor: '#000',
            borderRadius: 16,
          }}
          resizeMode="contain"
          controls
          rate={rate}
          playInBackground={false}
          playWhenInactive={false}
          onEnd={onEnd}
          onError={() =>
            setError('Не удалось загрузить видео. Проверьте соединение.')
          }
        />
      )}
    </View>
  );
}
