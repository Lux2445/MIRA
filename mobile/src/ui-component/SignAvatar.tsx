import React, { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import Svg, { Ellipse, Line, Polygon } from 'react-native-svg';
import {
  avatarShapes,
  type AvatarClip,
} from '../../../packages/shared/src/avatar';
import { useApp } from '../contexts/AppContext';
import { styles } from '../config/theme';
import { Button, Notice } from './Controls';

export function SignAvatar({
  id,
  speed,
  onEnd,
}: {
  id: string;
  speed: number;
  onEnd: () => void;
}) {
  const { api } = useApp();
  const [clip, setClip] = useState<AvatarClip | null>(null);
  const [error, setError] = useState('');
  const [seconds, setSeconds] = useState(0);
  const [angle, setAngle] = useState(0);
  const duration = clip ? clip.frames.length / clip.fps : 0;
  const finished = seconds >= duration;
  useEffect(() => {
    let active = true;
    api
      .request<AvatarClip>(`/avatar/clips/${id}`)
      .then(value => {
        if (active) setClip(value);
      })
      .catch(() => {
        if (active) setError('Не удалось загрузить движение аватара.');
      });
    return () => {
      active = false;
    };
  }, [api, id]);
  useEffect(() => {
    if (!duration || finished) return;
    let last = Date.now();
    const timer = setInterval(() => {
      const now = Date.now();
      const step = ((now - last) / 1000) * speed;
      last = now;
      setSeconds(current => Math.min(duration, current + step));
    }, 1000 / 30);
    return () => clearInterval(timer);
  }, [duration, finished, speed]);
  useEffect(() => {
    if (duration && finished) onEnd();
  }, [duration, finished, onEnd]);
  return (
    <>
      <Svg
        accessibilityLabel="3D-аватар показывает жест"
        width="100%"
        height={270}
        viewBox="0 0 360 280"
        style={{ backgroundColor: '#141b2b', borderRadius: 10 }}
      >
        {avatarShapes(clip, seconds, angle).map((shape, i) => {
          switch (shape.kind) {
            case 'line':
              return (
                <Line
                  key={i}
                  x1={shape.x}
                  y1={shape.y}
                  x2={shape.x2}
                  y2={shape.y2}
                  stroke={shape.color}
                  strokeWidth={shape.width}
                  strokeLinecap="round"
                />
              );
            case 'polygon':
              return (
                <Polygon key={i} points={shape.points} fill={shape.color} />
              );
            case 'ellipse':
              return (
                <Ellipse
                  key={i}
                  cx={shape.x}
                  cy={shape.y}
                  rx={shape.rx}
                  ry={shape.ry}
                  fill={shape.color}
                />
              );
          }
        })}
      </Svg>
      <Notice error={error} />
      {!error && !clip && <Text style={styles.muted}>Загружаем движение…</Text>}
      <View style={styles.row}>
        <Button
          secondary
          title="Повернуть влево"
          disabled={angle <= -0.6}
          onPress={() => setAngle(a => a - 0.3)}
        />
        <Button
          secondary
          title="Повернуть вправо"
          disabled={angle >= 0.6}
          onPress={() => setAngle(a => a + 0.3)}
        />
      </View>
    </>
  );
}
