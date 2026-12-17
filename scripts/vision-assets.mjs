import { mkdir, copyFile, writeFile, readdir } from 'node:fs/promises';
import { resolve } from 'node:path';
const dest = resolve('apps/web/public/vision');
await mkdir(dest, { recursive: true });
for (const file of await readdir('node_modules/@mediapipe/tasks-vision/wasm'))
  await copyFile(`node_modules/@mediapipe/tasks-vision/wasm/${file}`, `${dest}/${file}`);
const base = 'https://storage.googleapis.com/mediapipe-models';
for (const [name, path] of [
  ['hand', 'hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task'],
  ['pose', 'pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task'],
  ['face', 'face_landmarker/face_landmarker/float16/1/face_landmarker.task'],
]) {
  const r = await fetch(`${base}/${path}`, { signal: AbortSignal.timeout(90000) });
  if (!r.ok) throw new Error(`${name}: ${r.status}`);
  await writeFile(`${dest}/${name}.task`, new Uint8Array(await r.arrayBuffer()));
  console.log(`${name} model downloaded`);
}
