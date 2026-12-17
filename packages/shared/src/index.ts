export interface Landmark {
  x: number;
  y: number;
  z: number;
}
export interface LandmarkFrame {
  leftHand: Landmark[];
  rightHand: Landmark[];
  pose: Landmark[];
  face: Landmark[];
  aspectRatio?: number;
}
export interface Prediction {
  label: string | null;
  candidate?: string | null;
  confidence: number;
  latencyMs?: number;
  modelId?: string;
  status?: string;
}
export interface Sign {
  id: string;
  label: string;
  description: string;
  videoUrl: string | null;
  approved: boolean;
  createdAt: string;
}
export type RecognitionEvent =
  | ({ type: 'prediction' } & Prediction)
  | { type: 'translation'; text: string; word: string }
  | { type: 'recognition_status'; status: string }
  | { type: 'error'; message: string }
  | { type: 'connection'; sessionId: string }
  | { type: 'model_status'; status: string };
