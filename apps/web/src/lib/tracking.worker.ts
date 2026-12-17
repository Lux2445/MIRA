import { FilesetResolver, HandLandmarker, PoseLandmarker } from '@mediapipe/tasks-vision';
let hands: HandLandmarker,
  pose: PoseLandmarker,
  bodyOnly = false;
const clean = (list: any[]) => list.map(({ x, y, z }) => ({ x, y, z }));
// Versioned local assets also work without access to external model/CDN hosts.
async function asset(url: string, label: string) {
  const key = `${url}?v=0.10.32-1`;
  const cache = await caches.open('rsl-vision-0.10.32-1').catch(() => null);
  const cached = await cache?.match(key);
  if (cached) return new Uint8Array(await cached.arrayBuffer());
  const response = await fetch(key, {
    headers: { 'ngrok-skip-browser-warning': '1' },
    signal: AbortSignal.timeout(180000),
  });
  if (!response.ok) throw new Error(`${label}: сервер вернул HTTP ${response.status}`);
  if (response.headers.get('content-type')?.includes('text/html'))
    throw new Error(
      `${label}: сервер вернул страницу вместо файла модели. Откройте ссылку ngrok и нажмите Visit Site.`,
    );
  const reader = response.body!.getReader(),
    chunks: Uint8Array[] = [];
  let size = 0;
  const total = Number(response.headers.get('content-length'));
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    size += value.length;
    self.postMessage({
      type: 'progress',
      message: `${label}: ${(size / 1048576).toFixed(1)}${total ? ` / ${(total / 1048576).toFixed(1)}` : ''} МБ`,
    });
  }
  const buffer = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    buffer.set(chunk, offset);
    offset += chunk.length;
  }
  await cache
    ?.put(
      key,
      new Response(buffer, {
        headers: {
          'Content-Type': response.headers.get('content-type') || 'application/octet-stream',
        },
      }),
    )
    .catch(() => {});
  return buffer;
}
self.onmessage = async ({ data }) => {
  try {
    if (data.type === 'init') {
      const vision = await FilesetResolver.forVisionTasks(`${data.origin}/vision`);
      bodyOnly = data.bodyOnly === true;
      const loader = await asset(vision.wasmLoaderPath, 'Загрузка движка');
      const binary = await asset(vision.wasmBinaryPath, 'Загрузка MediaPipe');
      const model = await asset(
        `${data.origin}/vision/${bodyOnly ? 'pose' : 'hand'}.task`,
        bodyOnly ? 'Загрузка скелета тела' : 'Загрузка модели рук',
      );
      const loaderUrl = URL.createObjectURL(new Blob([loader], { type: 'text/javascript' })),
        binaryUrl = URL.createObjectURL(new Blob([binary], { type: 'application/wasm' }));
      self.postMessage({
        type: 'progress',
        message: bodyOnly ? 'Запуск скелета тела…' : 'Запуск распознавания рук…',
      });
      try {
        const localVision = { ...vision, wasmLoaderPath: loaderUrl, wasmBinaryPath: binaryUrl };
        if (bodyOnly)
          pose = await PoseLandmarker.createFromOptions(localVision, {
            baseOptions: { modelAssetBuffer: model },
            runningMode: 'VIDEO',
            numPoses: 2,
          });
        else
          hands = await HandLandmarker.createFromOptions(localVision, {
            baseOptions: { modelAssetBuffer: model },
            runningMode: 'VIDEO',
            numHands: 2,
          });
      } finally {
        URL.revokeObjectURL(loaderUrl);
        URL.revokeObjectURL(binaryUrl);
      }
      self.postMessage({ type: 'ready' });
      return;
    }
    if (data.type === 'frame') {
      if (bodyOnly) {
        const p = pose.detectForVideo(data.bitmap, data.timestamp);
        data.bitmap.close();
        self.postMessage({
          type: 'body',
          pose: clean(p.landmarks[0] || []),
          people: p.landmarks.length,
        });
        return;
      }
      const h = hands.detectForVideo(data.bitmap, data.timestamp);
      const frame: any = {
        leftHand: [],
        rightHand: [],
        pose: [],
        face: [],
        aspectRatio: data.bitmap.width / data.bitmap.height,
      };
      h.landmarks.forEach((points, i) => {
        frame[h.handedness[i][0].categoryName === 'Left' ? 'leftHand' : 'rightHand'] =
          clean(points);
      });
      data.bitmap.close();
      self.postMessage({ type: 'result', frame, people: 0, hands: h.landmarks.length });
    }
  } catch (e) {
    data.bitmap?.close();
    self.postMessage({ type: 'error', message: e instanceof Error ? e.message : String(e) });
  }
};
