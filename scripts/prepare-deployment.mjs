// Export only public dictionary videos and required inference weights; never history, secrets or training uploads.
import { PrismaClient } from '@prisma/client';
import { mkdir, readFile, copyFile, readdir, writeFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('..', import.meta.url));
process.chdir(root);
process.loadEnvFile('.env');
const output = path.resolve('output/deployment-assets');
const db = new PrismaClient();
const copiedModels = new Set();
async function copy(relative) {
  const target = path.join(output, relative);
  await mkdir(path.dirname(target), { recursive: true });
  await copyFile(relative, target);
}
async function model(id) {
  if (!/^[a-zA-Z0-9_-]{1,100}$/.test(id)) throw new Error('Invalid model ID');
  if (copiedModels.has(id)) return;
  copiedModels.add(id);
  const config = JSON.parse(await readFile(`models/${id}/config.json`, 'utf8'));
  await copy(`models/${id}/config.json`);
  if (config.architecture === 'ensemble') for (const member of config.members) await model(member);
  else await copy(`models/${id}/weights.pt`);
}
try {
  // Refuse reusing a nonempty artifact directory to prevent stale/private files being shipped.
  await mkdir(output, { recursive: true });
  if ((await readdir(output)).length) throw new Error('Deployment output must be empty; move the previous bundle before rebuilding.');
  const active = JSON.parse(await readFile('models/active.json', 'utf8'));
  await model(active.id);
  await model('live-v2-gru-aug');
  await copy('models/active.json');
  const voice = 'models/speech/mms-tts-tgk';
  for (const name of await readdir(voice)) {
    if ((await stat(`${voice}/${name}`)).isFile() && /\.(json|safetensors|md|txt)$/.test(name)) await copy(`${voice}/${name}`);
  }
  const manifest = [];
  const signs = await db.sign.findMany({ where: { approved: true, videoUrl: { not: null } } });
  const uploadDir = path.resolve(process.env.UPLOAD_DIR || 'datasets/uploads');
  for (const sign of signs) {
    if (sign.videoUrl.startsWith('https://')) {
      manifest.push({ label: sign.label, videoUrl: sign.videoUrl, description: sign.description });
      continue;
    }
    if (!/^\/media\/[a-f0-9-]+\.(mp4|webm)$/.test(sign.videoUrl)) throw new Error(`Nonlocal reference: ${sign.id}`);
    const name = path.basename(sign.videoUrl);
    const target = path.join(output, 'datasets/references', name);
    await mkdir(path.dirname(target), { recursive: true });
    await copyFile(path.join(uploadDir, name), target);
    manifest.push({ label: sign.label, filePath: `../references/${name}`, source: 'MIRA approved dictionary', license: sign.description });
  }
  await mkdir(path.join(output, 'datasets/slovo'), { recursive: true });
  await writeFile(path.join(output, 'datasets/slovo/reference-manifest.json'), JSON.stringify(manifest, null, 2));
  await writeFile(path.join(output, 'bundle.json'), JSON.stringify({ activeModel: active.id, models: [...copiedModels], signs: signs.length, excludes: ['history', 'settings', 'unapproved uploads', 'training datasets', 'secrets'] }, null, 2));
  console.log(`Prepared ${signs.length} public videos and ${copiedModels.size} recognition models in ${output}`);
} finally { await db.$disconnect(); }
