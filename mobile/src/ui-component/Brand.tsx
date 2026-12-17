import React, { useEffect, useRef } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { colors } from '../config/theme';
export function Mark({
  size = 42,
  half,
}: {
  size?: number;
  half?: 'left' | 'right';
}) {
  return (
    <Svg width={size} height={size * 0.76} viewBox="0 0 100 76">
      {half !== 'right' && (
        <Path
          d="M12 64V12L43 35"
          fill="none"
          stroke={colors.accent}
          strokeWidth={16}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
      {half !== 'left' && (
        <Path
          d="M88 64V12L57 35"
          fill="none"
          stroke={colors.accent}
          strokeWidth={16}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
    </Svg>
  );
}
export function Brand() {
  return (
    <View
      style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}
      accessibilityLabel="MIRA"
    >
      <Mark size={32} />
      <Text
        style={{
          color: colors.text,
          fontSize: 30,
          fontWeight: '700',
          letterSpacing: -1.5,
        }}
      >
        mira
      </Text>
    </View>
  );
}
export function Splash({ onFinish }: { onFinish: () => void }) {
  const progress = useRef(new Animated.Value(0)).current,
    word = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    let disposed = false;
    AccessibilityInfo.isReduceMotionEnabled()
      .then(reduced => {
        if (disposed) return;
        if (reduced) {
          onFinish();
          return;
        }
        Animated.sequence([
          Animated.timing(progress, {
            toValue: 1,
            duration: 750,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
          }),
          Animated.timing(word, {
            toValue: 1,
            duration: 350,
            useNativeDriver: true,
          }),
          Animated.delay(450),
        ]).start(({ finished }) => {
          if (finished && !disposed) onFinish();
        });
      })
      .catch(onFinish);
    return () => {
      disposed = true;
      progress.stopAnimation();
      word.stopAnimation();
    };
  }, [onFinish, progress, word]);
  return (
    <View
      style={{
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        zIndex: 100,
        backgroundColor: colors.background,
        alignItems: 'center',
        justifyContent: 'center',
      }}
      accessibilityLabel="MIRA запускается"
    >
      <View style={{ width: 110, height: 84 }}>
        <Animated.View
          style={[
            StyleSheet.absoluteFill,
            {
              opacity: progress,
              transform: [
                {
                  translateX: progress.interpolate({
                    inputRange: [0, 1],
                    outputRange: [-75, 0],
                  }),
                },
              ],
            },
          ]}
        >
          <Mark size={110} half="left" />
        </Animated.View>
        <Animated.View
          style={[
            StyleSheet.absoluteFill,
            {
              opacity: progress,
              transform: [
                {
                  translateX: progress.interpolate({
                    inputRange: [0, 1],
                    outputRange: [75, 0],
                  }),
                },
              ],
            },
          ]}
        >
          <Mark size={110} half="right" />
        </Animated.View>
      </View>
      <Animated.Text
        style={{
          color: colors.text,
          fontSize: 48,
          fontWeight: '700',
          letterSpacing: -2,
          marginTop: 24,
          opacity: word,
          transform: [
            {
              translateY: word.interpolate({
                inputRange: [0, 1],
                outputRange: [18, 0],
              }),
            },
          ],
        }}
      >
        mira
      </Animated.Text>
    </View>
  );
}
