import type { Frame } from '../types';

// Native events include React Native metadata (e.g. target). The server accepts
// only the coordinate schema, so never serialize the event object wholesale.
export function landmarksMessage(frame: Frame) {
  const { leftHand, rightHand, pose, face, aspectRatio } = frame;
  return JSON.stringify({
    type: 'landmarks',
    timestamp: Date.now(),
    frame: { leftHand, rightHand, pose, face, aspectRatio },
  });
}
