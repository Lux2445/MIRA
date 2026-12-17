import { readFile, copyFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { config } from './config.js';
import { database } from './repositories/database.js';
/** Imports dataset-labelled reference videos, preserving provenance in each sign. */
const manifest = process.argv[2];
if (!manifest)
  throw new Error('Usage: tsx src/import-references.ts path/to/reference-manifest.json');
const input = JSON.parse(await readFile(manifest, 'utf8'));
const items: Array<{ label: string; filePath?: string; videoUrl?: string; description?: string; source?: string; license?: string }> =
  Array.isArray(input) ? input : input.items;
if (!Array.isArray(items)) throw new Error('Manifest must be an array or {items:[...]}');
await mkdir(config.uploadDir, { recursive: true });
let count = 0;
try {
  for (const item of items) {
    if (item.label && item.videoUrl && new URL(item.videoUrl).protocol === 'https:') {
      await database.sign.upsert({
        where: { label: item.label },
        create: { label: item.label, videoUrl: item.videoUrl, description: item.description || '', approved: true },
        update: {},
      });
      count++;
      continue;
    }
    if (!item.label || !item.filePath) throw new Error('Each reference needs label and filePath');
    const filePath = path.resolve(path.dirname(path.resolve(manifest)), item.filePath),
      ext = path.extname(filePath).toLowerCase();
    if (!['.mp4', '.webm'].includes(ext)) throw new Error('Reference must be mp4/webm');
    const old = await database.sign.findUnique({ where: { label: item.label } });
    if (old?.videoUrl) continue;
    const name = `${randomUUID()}${ext}`;
    await copyFile(filePath, path.join(config.uploadDir, name));
    const description = `Эталон из размеченного датасета ${item.source || 'Slovo'}. Лицензия: ${item.license || 'см. datasets/SLOVO_LICENSE'}. Разметка источника; дополнительная проверка носителем РЖЯ не проводилась.`;
    await database.sign.upsert({
      where: { label: item.label },
      create: { label: item.label, videoUrl: `/media/${name}`, approved: true, description },
      update: { videoUrl: `/media/${name}`, approved: true, description },
    });
    count++;
  }
  console.log(`Imported ${count} dataset-labelled reference videos.`);
} finally {
  await database.$disconnect();
}
