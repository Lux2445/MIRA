import { describe, it, expect } from 'vitest';
import { stabilizeClip } from './avatar-motion';
import { solveArm, slerp, sub, segmentDistance } from './human-math';
import { readFileSync } from 'node:fs';
import type { AvatarClip } from '../../../../packages/shared/src/avatar';

describe('avatar stability', () => {
  it('detects crossing finger segments, including parallel and degenerate cases', () => {
    expect(segmentDistance([-1, 0, 0], [1, 0, 0], [0, -1, 0], [0, 1, 0])).toBeCloseTo(0);
    expect(segmentDistance([-1, 0, 0], [1, 0, 0], [-1, 0, 0.2], [1, 0, 0.2])).toBeCloseTo(0.2);
    expect(segmentDistance([0, 0, 0], [0, 0, 0], [1, -1, 0], [1, 1, 0])).toBeCloseTo(1);
  });
  for (const id of ['hello', 'world', 'yes', 'kind'])
    it(`fills ${id} tracking gaps without changing timing`, () => {
      const clip: AvatarClip = JSON.parse(
        readFileSync(new URL(`../../../api/avatar/${id}.json`, import.meta.url), 'utf8'),
      );
      const original = JSON.stringify(clip);
      const clean = stabilizeClip(clip);
      expect(JSON.stringify(clip)).toBe(original);
      expect(clean.frames).toHaveLength(clip.frames.length);
      expect(clean.fps).toBe(clip.fps);
      for (let side = 1; side <= 2; side++) {
        const observed = clip.frames.some((f) => f?.[side]);
        for (const frame of clean.frames) {
          expect(frame).not.toBeNull();
          if (observed) {
            expect(frame![side]).toHaveLength(21);
            expect(frame![side]![0]).toEqual(frame![0][side + 6]);
          } else expect(frame![side]).toBeNull();
        }
      }
      expect(
        clean.frames
          .flat(3)
          .filter((v) => typeof v === 'number')
          .every(Number.isFinite),
      ).toBe(true);
    });
  it('reaches a wrist target while retaining both bone lengths', () => {
    const { elbow, wrist } = solveArm([0, 0, 0], [0.5, -0.6, 0.3], [0.7, -0.3, 0], 0.6, 0.5);
    expect(Math.hypot(...elbow)).toBeCloseTo(0.6);
    expect(Math.hypot(...sub(wrist, elbow))).toBeCloseTo(0.5);
    expect(wrist[0]).toBeCloseTo(0.5);
    expect(wrist[1]).toBeCloseTo(-0.6);
    const far = solveArm([0, 0, 0], [5, 0, 0], [0, -1, 0], 0.6, 0.5);
    expect(Math.hypot(...far.wrist)).toBeLessThan(1.1);
  });
  it('does not spin when quaternion signs change', () => {
    expect(slerp([0, 0, 0, 1], [0, 0, 0, -1], 0.5)).toEqual([0, 0, 0, 1]);
  });
});
