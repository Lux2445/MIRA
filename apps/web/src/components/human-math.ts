export type Vec = [number, number, number];
export type Quat = [number, number, number, number];
export const sub = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
// Distance between finite bone segments, including parallel and zero-length cases.
export function segmentDistance(p: Vec, q: Vec, r: Vec, s: Vec): number {
  const u = sub(q, p),
    v = sub(s, r),
    w = sub(p, r);
  const a = dot(u, u),
    b = dot(u, v),
    c = dot(v, v),
    d = dot(u, w),
    e = dot(v, w);
  const clamp = (x: number) => Math.max(0, Math.min(1, x));
  let x = 0,
    y = 0;
  if (a < 1e-12 && c < 1e-12) return Math.hypot(...w);
  if (a < 1e-12) y = clamp(e / c);
  else if (c < 1e-12) x = clamp(-d / a);
  else {
    const determinant = a * c - b * b;
    x = determinant > 1e-12 ? clamp((b * e - c * d) / determinant) : 0;
    y = (b * x + e) / c;
    if (y < 0) {
      y = 0;
      x = clamp(-d / a);
    } else if (y > 1) {
      y = 1;
      x = clamp((b - d) / a);
    }
  }
  return Math.hypot(...w.map((value, i) => value + x * u[i] - y * v[i]));
}
export const cross = (a: Vec, b: Vec): Vec => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const unit = (a: Vec): Vec => {
  const n = Math.hypot(...a) || 1;
  return a.map((v) => v / n) as Vec;
};
export function slerp(a: Quat, b: Quat, t: number): Quat {
  let cosine = a.reduce((s, v, i) => s + v * b[i], 0);
  if (cosine < 0) {
    b = b.map((v) => -v) as Quat;
    cosine = -cosine;
  }
  cosine = Math.min(1, cosine);
  const angle = Math.acos(cosine),
    sine = Math.sin(angle);
  const x = sine < 1e-6 ? 1 - t : Math.sin((1 - t) * angle) / sine;
  const y = sine < 1e-6 ? t : Math.sin(t * angle) / sine;
  const q = a.map((v, i) => x * v + y * b[i]) as Quat;
  const norm = Math.hypot(...q) || 1;
  return q.map((v) => v / norm) as Quat;
}

export function solveArm(
  shoulder: Vec,
  target: Vec,
  hint: Vec,
  upper: number,
  lower: number,
): { elbow: Vec; wrist: Vec } {
  const vector = sub(target, shoulder),
    axis: Vec = Math.hypot(...vector) < 1e-6 ? [0, -1, 0] : unit(vector);
  const distance = Math.max(
    Math.abs(upper - lower) + 1e-4,
    Math.min(upper + lower - 1e-4, Math.hypot(...vector)),
  );
  const along = (upper * upper - lower * lower + distance * distance) / (2 * distance);
  const height = Math.sqrt(Math.max(0, upper * upper - along * along));
  const offset = sub(hint, shoulder);
  let bend = sub(offset, axis.map((v) => v * dot(offset, axis)) as Vec);
  if (Math.hypot(...bend) < 1e-5)
    bend = cross(axis, Math.abs(axis[2]) < 0.9 ? [0, 0, 1] : [0, 1, 0]);
  bend = unit(bend);
  return {
    elbow: shoulder.map((v, i) => v + axis[i] * along + bend[i] * height) as Vec,
    wrist: shoulder.map((v, i) => v + axis[i] * distance) as Vec,
  };
}
export const identity = () => new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
export function multiply(a: ArrayLike<number>, b: ArrayLike<number>) {
  const out = new Float32Array(16);
  for (let c = 0; c < 4; c++)
    for (let r = 0; r < 4; r++)
      for (let k = 0; k < 4; k++) out[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
  return out;
}
export function compose(t: Vec = [0, 0, 0], q: Quat = [0, 0, 0, 1], s: Vec = [1, 1, 1]) {
  const [x, y, z, w] = q,
    m = identity();
  m[0] = (1 - 2 * y * y - 2 * z * z) * s[0];
  m[1] = (2 * x * y + 2 * z * w) * s[0];
  m[2] = (2 * x * z - 2 * y * w) * s[0];
  m[4] = (2 * x * y - 2 * z * w) * s[1];
  m[5] = (1 - 2 * x * x - 2 * z * z) * s[1];
  m[6] = (2 * y * z + 2 * x * w) * s[1];
  m[8] = (2 * x * z + 2 * y * w) * s[2];
  m[9] = (2 * y * z - 2 * x * w) * s[2];
  m[10] = (1 - 2 * x * x - 2 * y * y) * s[2];
  m[12] = t[0];
  m[13] = t[1];
  m[14] = t[2];
  return m;
}
export function qmul(a: Quat, b: Quat): Quat {
  const [x, y, z, w] = a,
    [X, Y, Z, W] = b;
  return [
    w * X + x * W + y * Z - z * Y,
    w * Y - x * Z + y * W + z * X,
    w * Z + x * Y - y * X + z * W,
    w * W - x * X - y * Y - z * Z,
  ];
}
export function between(a: Vec, b: Vec): Quat {
  a = unit(a);
  b = unit(b);
  const d = dot(a, b);
  if (d < -0.99999) {
    const axis = unit(cross(a, Math.abs(a[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]));
    return [...axis, 0];
  }
  const c = cross(a, b),
    q: Quat = [...c, 1 + d],
    n = Math.hypot(...q) || 1;
  return q.map((v) => v / n) as Quat;
}
export const position = (m: ArrayLike<number>): Vec => [m[12], m[13], m[14]];
export function localDirection(m: ArrayLike<number>, v: Vec): Vec {
  return [0, 1, 2].map((c) => dot(unit([m[c * 4], m[c * 4 + 1], m[c * 4 + 2]]), v)) as Vec;
}
export function direction(m: ArrayLike<number>, v: Vec): Vec {
  return [
    m[0] * v[0] + m[4] * v[1] + m[8] * v[2],
    m[1] * v[0] + m[5] * v[1] + m[9] * v[2],
    m[2] * v[0] + m[6] * v[1] + m[10] * v[2],
  ];
}
