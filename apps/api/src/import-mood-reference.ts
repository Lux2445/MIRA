import { database } from './repositories/database.js';

// Keep the source video external; this reference is not a training sample.
const videoUrl = 'https://slovar.surdocentr.ru/storage/media/jests/video/1994.webm';
try {
  const response = await fetch(videoUrl, { method: 'HEAD', signal: AbortSignal.timeout(15000) });
  if (!response.ok) throw new Error(`Reference unavailable: ${response.status}`);
  const data = {
    videoUrl,
    approved: true,
    description:
      'Настроение. Источник: https://slovar.surdocentr.ru/1994 (ЦНИИ РЖЯ, вариант Гейльмана И. Ф.). Внешнее видео правообладателя; доступность зависит от источника.',
  };
  await database.sign.upsert({
    where: { label: 'настроение' },
    create: { label: 'настроение', ...data },
    update: data,
  });
  console.log('Added dictionary video: настроение');
} finally {
  await database.$disconnect();
}
