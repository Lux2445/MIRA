import type { AvatarClip } from '../../../../packages/shared/src/avatar';
import type { Vec } from './human-math';

type Frame = NonNullable<AvatarClip['frames'][number]>;
// Fill detector gaps in wrist-local coordinates: missing fingers follow the arm
// instead of snapping to bind pose or freezing the hand in world space.
export function stabilizeClip(clip: AvatarClip): AvatarClip {
  if (!clip.frames.length || !Number.isFinite(clip.fps) || clip.fps <= 0)
    throw new Error('Некорректные движения жеста.');
  const valid = clip.frames.map((frame, i) => (frame ? i : -1)).filter((i) => i >= 0);
  if (!valid.length) throw new Error('В записи нет движений.');
  function fill(values: (Vec[] | null)[]): (Vec[] | null)[] {
    const indices = values.map((v, i) => (v ? i : -1)).filter((i) => i >= 0);
    if (!indices.length) return values;
    return values.map((value, i) => {
      if (value) return value.map((p) => [...p] as Vec);
      const lo = indices.filter((j) => j <= i).at(-1) ?? indices[0];
      const hi = indices.find((j) => j >= i) ?? indices.at(-1)!;
      const t = lo === hi ? 0 : (i - lo) / (hi - lo);
      return values[lo]!.map((p, j) => p.map((v, k) => v + (values[hi]![j][k] - v) * t) as Vec);
    });
  }
  function smooth(values: (Vec[] | null)[]): (Vec[] | null)[] {
    if (!values.some(Boolean)) return values;
    // Symmetric median rejects isolated tracking spikes without introducing lag.
    const median = values.map((points, i) =>
      points!.map(
        (point, j) =>
          point.map((_, k) => {
            const window = [-1, 0, 1]
              .map((d) => values[Math.max(0, Math.min(values.length - 1, i + d))]![j][k])
              .sort((a, b) => a - b);
            return window[1];
          }) as Vec,
      ),
    );
    return median.map((points, i) =>
      points.map(
        (point, j) =>
          point.map((_, k) => {
            const sigma = k === 2 ? 1.25 : 0.65;
            let sum = 0,
              weight = 0;
            for (let d = -3; d <= 3; d++) {
              const w = Math.exp((-d * d) / (2 * sigma * sigma));
              sum += median[Math.max(0, Math.min(median.length - 1, i + d))][j][k] * w;
              weight += w;
            }
            return sum / weight;
          }) as Vec,
      ),
    );
  }
  const poses = fill(clip.frames.map((f) => f?.[0] ?? null));
  const localHands = [0, 1].map((side) =>
    fill(
      clip.frames.map((f) => {
        const hand = f?.[side + 1];
        return hand ? hand.map((p) => p.map((v, k) => v - hand[0][k]) as Vec) : null;
      }),
    ),
  );
  // Use hand detector wrist positions when available; pose is the gap fallback.
  const wrists = [0, 1].map((side) =>
    smooth(fill(clip.frames.map((f, i) => [f?.[side + 1]?.[0] ?? poses[i]![7 + side]]))),
  );
  const smoothedPose = smooth(poses);
  const smoothedHands = localHands.map(smooth);
  const frames: Frame[] = smoothedPose.map((pose, i) => {
    const p = pose!.map((v) => [...v] as Vec);
    const hands = [0, 1].map((side) => {
      const wrist = wrists[side][i]![0];
      p[7 + side] = wrist;
      return (
        smoothedHands[side][i]?.map((point) => point.map((v, k) => v + wrist[k]) as Vec) ?? null
      );
    });
    return [p, hands[0], hands[1]];
  });
  return { ...clip, frames };
}
