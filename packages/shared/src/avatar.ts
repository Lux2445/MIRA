type Point = [number, number, number];
type Frame = [Point[], Point[] | null, Point[] | null];
export type AvatarClip = { fps: number; frames: (Frame | null)[]; gesture?: string };
export type AvatarTranslation = {
  tokens: { text: string; clip: string | null }[];
  unsupported: string[];
};

const neutral: Point[] = [
  [0, 0.53, 0.25],
  [0.2, 0.57, 0],
  [-0.2, 0.57, 0],
  [0.5, 0, 0],
  [-0.5, 0, 0],
  [0.64, -0.53, 0],
  [-0.64, -0.53, 0],
  [0.65, -0.98, 0.13],
  [-0.65, -0.98, 0.13],
  [0.35, -1.04, 0],
  [-0.35, -1.04, 0],
];
const fingers = [
  [0, 1, 2, 3, 4],
  [5, 6, 7, 8],
  [9, 10, 11, 12],
  [13, 14, 15, 16],
  [17, 18, 19, 20],
];
const skin = '#eab394';
type Shape =
  | {
      kind: 'line';
      x: number;
      y: number;
      x2: number;
      y2: number;
      width: number;
      color: string;
      depth: number;
    }
  | { kind: 'ellipse'; x: number; y: number; rx: number; ry: number; color: string; depth: number }
  | { kind: 'polygon'; points: string; color: string; depth: number };

const mix = (a: Point, b: Point, t: number): Point => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];

export function avatarShapes(clip: AvatarClip | null, seconds: number, angle = 0) {
  const position = clip ? Math.min(seconds * clip.fps, clip.frames.length - 1) : 0;
  let lower = Math.floor(position),
    upper = Math.ceil(position);
  while (lower > 0 && !clip?.frames[lower]) lower--;
  while (clip && upper < clip.frames.length - 1 && !clip.frames[upper]) upper++;
  const a = clip?.frames[lower] ?? clip?.frames[upper];
  const b = clip?.frames[upper] ?? a;
  const t = upper === lower ? 0 : (position - lower) / (upper - lower);
  const pose = a && b ? a[0].map((point, i) => mix(point, b[0][i], t)) : neutral;
  const shapes: Shape[] = [];
  const scale = 100;
  const project = ([x, y, z]: Point) => [
    180 + scale * (x * Math.cos(angle) + z * Math.sin(angle)),
    121 - scale * y,
    z * Math.cos(angle) - x * Math.sin(angle),
  ];
  const line = (a: Point, b: Point, width: number, color: string) => {
    const [x, y, z] = project(a),
      [x2, y2, z2] = project(b);
    shapes.push({ kind: 'line', x, y, x2, y2, width, color, depth: (z + z2) / 2 });
  };
  const ellipse = (point: Point, rx: number, ry: number, color: string) => {
    const [x, y, depth] = project(point);
    shapes.push({ kind: 'ellipse', x, y, rx, ry, color, depth });
  };
  const polygon = (points: Point[], color: string, offset = 0) => {
    const projected = points.map(project);
    shapes.push({
      kind: 'polygon',
      color,
      points: projected.map(([x, y]) => `${x},${y}`).join(' '),
      depth: projected.reduce((sum, point) => sum + point[2], 0) / points.length + offset,
    });
  };
  const [
    nose,
    earLeft,
    earRight,
    shoulderLeft,
    shoulderRight,
    elbowLeft,
    elbowRight,
    wristLeft,
    wristRight,
    hipLeft,
    hipRight,
  ] = pose;
  const head = mix(earLeft, earRight, 0.5);
  const chest = mix(shoulderLeft, shoulderRight, 0.5);
  line(chest, head, 23, skin);
  polygon([shoulderLeft, shoulderRight, hipRight, hipLeft], '#374e78', -0.035);
  ellipse([head[0], head[1] + 0.12, head[2] - 0.015], 29, 36, '#30283b');
  ellipse(head, 27, 33, skin);
  ellipse([nose[0], nose[1] + 0.075, nose[2] + 0.02], 2.6, 2.6, '#372d40');
  for (const dx of [-0.12, 0.12]) {
    ellipse([nose[0] + dx, nose[1] + 0.075, nose[2] + 0.03], 3, 3.5, '#372d40');
  }
  line(
    [nose[0] - 0.06, nose[1] - 0.08, nose[2]],
    [nose[0] + 0.06, nose[1] - 0.08, nose[2]],
    2.5,
    '#9d5b60',
  );

  const arms = [
    [shoulderLeft, elbowLeft, wristLeft],
    [shoulderRight, elbowRight, wristRight],
  ];
  for (const [side, [shoulder, elbow, wrist]] of arms.entries()) {
    line(shoulder, elbow, 26, '#526d9b');
    const handIndex = side === 0 ? 1 : 2;
    const first = a?.[handIndex],
      second = b?.[handIndex];
    const hand =
      first && second
        ? first.map((point, i) => mix(point, second[i], t))
        : t < 0.5
          ? first
          : second;
    line(elbow, hand?.[0] ?? wrist, 18, '#e2aa8b');
    if (!hand) {
      ellipse(wrist, 8, 11, skin);
      continue;
    }
    polygon([hand[0], hand[1], hand[5], hand[9], hand[13], hand[17]], skin);
    for (const finger of fingers) {
      for (let joint = 1; joint < finger.length; joint++) {
        line(
          hand[finger[joint - 1]],
          hand[finger[joint]],
          joint === finger.length - 1 ? 4 : 5,
          skin,
        );
      }
    }
  }
  return shapes.sort((a, b) => a.depth - b.depth);
}
