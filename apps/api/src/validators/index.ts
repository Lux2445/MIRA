import { z } from 'zod';
const point = z
  .object({
    x: z.number().finite().min(-10).max(10),
    y: z.number().finite().min(-10).max(10),
    z: z.number().finite().min(-10).max(10),
  })
  .strict();
const points = (max: number) => z.array(point).max(max);
const hand = points(21).refine(
  (value) => value.length === 0 || value.length === 21,
  'Hand must contain 0 or 21 landmarks',
);
export const frameSchema = z
  .object({
    leftHand: hand,
    rightHand: hand,
    pose: points(33),
    face: points(478),
    aspectRatio: z.number().finite().min(0.2).max(5).optional(),
  })
  .strict();
export const wsSchema = z.discriminatedUnion('type', [
  z
    .object({
      type: z.literal('landmarks'),
      frame: frameSchema,
      timestamp: z.number().finite().optional(),
    })
    .strict(),
  z.object({ type: z.literal('reset') }).strict(),
  z.object({ type: z.literal('pause'), paused: z.boolean() }).strict(),
]);
export const signSchema = z
  .object({
    label: z.string().trim().min(1).max(100),
    description: z.string().max(1000).default(''),
  })
  .strict();
export const historySchema = z
  .object({
    text: z.string().trim().min(1).max(10000),
    direction: z.enum(['sign-to-text', 'text-to-sign']),
  })
  .strict();
export const settingsSchema = z
  .object({
    showSkeleton: z.boolean().optional(),
    confidenceThreshold: z.number().min(0.5).max(0.99).optional(),
    cameraId: z.string().max(200).optional(),
    playbackSpeed: z.number().min(0.25).max(2).optional(),
    saveHistory: z.boolean().optional(),
  })
  .strict();
