export type Point = { x: number; y: number; z: number };
export type Frame = {
  leftHand: Point[];
  rightHand: Point[];
  pose: Point[];
  face: Point[];
  aspectRatio: number;
};
export type Sign = {
  id: string;
  label: string;
  description: string;
  videoUrl: string | null;
};
export type HistoryItem = {
  id: string;
  text: string;
  createdAt: string;
  direction: string;
};
export type Model = {
  id: string;
  name?: string;
  active?: boolean;
  architecture?: string;
  classes?: string[];
  numClasses?: number;
  metrics?: Record<string, unknown>;
};
export type Preferences = {
  server: string;
  showSkeleton: boolean;
  fps: number;
  frontCamera: boolean;
};
export type Translation = {
  tokens: { text: string; supported: boolean; sign: Sign | null }[];
  unsupported: string[];
  notice: string;
};
