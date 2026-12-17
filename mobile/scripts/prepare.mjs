import { copyFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
const root = fileURLToPath(new URL('../../', import.meta.url));
for (const name of ['sentence.ts', 'live-sentence.ts'])
  copyFileSync(
    resolve(root, 'apps/web/src/lib', name),
    resolve(root, 'mobile/src/module/translation', name),
  );
mkdirSync(resolve(root, 'mobile/modules/mira-camera/assets'), {
  recursive: true,
});
for (const name of ['hand.task', 'pose.task'])
  copyFileSync(
    resolve(root, 'apps/web/public/vision', name),
    resolve(root, 'mobile/modules/mira-camera/assets', name),
  );
console.log('Shared sentence rules and offline MediaPipe models ready.');
