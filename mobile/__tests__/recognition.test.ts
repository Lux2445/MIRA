import { landmarksMessage } from '../src/services/recognition';

test('native event metadata does not leak into the strict server frame schema', () => {
  const nativeFrame = {
    leftHand: [], rightHand: [], pose: [], face: [], aspectRatio: 0.75,
    target: 123, eventName: 'topLandmarks',
  };
  const message = JSON.parse(landmarksMessage(nativeFrame));
  expect(message.type).toBe('landmarks');
  expect(message.timestamp).toEqual(expect.any(Number));
  expect(message.frame).toEqual({
    leftHand: [], rightHand: [], pose: [], face: [], aspectRatio: 0.75,
  });
});
