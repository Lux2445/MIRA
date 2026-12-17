import test from 'node:test';
import assert from 'node:assert/strict';
import { GestureWindow } from '../src/services/gesture-window.js';
test('stream retains onset and short missing-hand gaps in temporal order', () => {
  const window = new GestureWindow<number>();
  for (let i = 0; i < 4; i++) assert.equal(window.push(i, false, i * 85).ready, false);
  for (let i = 4; i < 18; i++) window.push(i, true, i * 85);
  const gap = window.push(18, false, 18 * 85);
  assert.equal(gap.ready, true);
  assert.deepEqual(
    gap.frames,
    Array.from({ length: 19 }, (_, i) => i),
  );
});
test('long absence ends a gesture once, never infers empty input, retains bounded preroll', () => {
  const window = new GestureWindow<number>();
  for (let i = 0; i < 8; i++) window.push(i, true, i * 85);
  let ended = 0;
  for (let i = 8; i < 30; i++) {
    const sample = window.push(i, false, i * 85);
    ended += Number(sample.ended);
    if (i >= 12) {
      assert.equal(sample.ready, false);
      assert.ok(sample.frames.length <= 4);
    }
  }
  assert.equal(ended, 1);
  assert.deepEqual(window.push(30, true, 30 * 85).frames, [26, 27, 28, 29, 30]);
  window.reset();
  assert.deepEqual(window.push(31, true, 31 * 85).frames, [31]);
});
