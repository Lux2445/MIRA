import React, { useState } from 'react';
import {
  requireNativeComponent,
  type NativeSyntheticEvent,
  StyleSheet,
  View,
  type ViewProps,
} from 'react-native';
import Svg, { Circle, Line } from 'react-native-svg';
import type { Frame, Point } from '../types';
import { colors } from '../config/theme';
type Props = ViewProps & {
  active: boolean;
  frontCamera: boolean;
  fps: number;
  onLandmarks: (event: NativeSyntheticEvent<Frame>) => void;
  onCameraError: (event: NativeSyntheticEvent<{ message: string }>) => void;
};
const NativeCamera = requireNativeComponent<Props>('MiraCamera');
const fingers = [
  [0, 1, 2, 3, 4],
  [0, 5, 6, 7, 8],
  [5, 9, 10, 11, 12],
  [9, 13, 14, 15, 16],
  [13, 17, 18, 19, 20],
  [0, 17],
];
const body = [
  [11, 12],
  [11, 13],
  [13, 15],
  [12, 14],
  [14, 16],
  [11, 23],
  [12, 24],
  [23, 24],
];
export function TrackingCamera({
  active,
  frontCamera,
  fps,
  showSkeleton,
  onFrame,
  onError,
}: {
  active: boolean;
  frontCamera: boolean;
  fps: number;
  showSkeleton: boolean;
  onFrame: (frame: Frame) => void;
  onError: (message: string) => void;
}) {
  const [frame, setFrame] = useState<Frame>(),
    [size, setSize] = useState({ width: 0, height: 0 });
  const ratio = frame?.aspectRatio || 0.75,
    scale = Math.min(size.width / ratio, size.height),
    w = scale * ratio,
    h = scale,
    dx = (size.width - w) / 2,
    dy = (size.height - h) / 2;
  const point = (p: Point) => ({
    x: dx + (frontCamera ? 1 - p.x : p.x) * w,
    y: dy + p.y * h,
  });
  function skeleton(points: Point[], chains: number[][], prefix: string) {
    return chains.flatMap((chain, c) =>
      chain.slice(1).map((to, i) => {
        const a = points[chain[i]],
          b = points[to];
        if (!a || !b) return null;
        const p = point(a),
          q = point(b);
        return (
          <Line
            key={`${prefix}-${c}-${i}`}
            x1={p.x}
            y1={p.y}
            x2={q.x}
            y2={q.y}
            stroke={colors.accent}
            strokeWidth={2}
          />
        );
      }),
    );
  }
  return (
    <View
      onLayout={e => setSize(e.nativeEvent.layout)}
      style={{
        width: '100%',
        aspectRatio: 3 / 4,
        maxHeight: 520,
        backgroundColor: '#000',
        borderRadius: 20,
        overflow: 'hidden',
      }}
    >
      <NativeCamera
        style={StyleSheet.absoluteFill}
        active={active}
        frontCamera={frontCamera}
        fps={fps}
        onCameraError={e => onError(e.nativeEvent.message)}
        onLandmarks={e => {
          onFrame(e.nativeEvent);
          if (showSkeleton) setFrame(e.nativeEvent);
        }}
      />
      {showSkeleton && frame && (
        <Svg
          pointerEvents="none"
          style={StyleSheet.absoluteFill}
          width={size.width}
          height={size.height}
        >
          {skeleton(frame.pose, body, 'body')}
          {skeleton(frame.leftHand, fingers, 'left')}
          {skeleton(frame.rightHand, fingers, 'right')}
          {[...frame.leftHand, ...frame.rightHand].map((p, i) => {
            const q = point(p);
            return (
              <Circle key={i} cx={q.x} cy={q.y} r={3} fill={colors.success} />
            );
          })}
        </Svg>
      )}
    </View>
  );
}
