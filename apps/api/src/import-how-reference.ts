import { database } from './repositories/database.js';

// Link the dictionary's original video; do not copy it or use it for training.
const videoUrl = 'https://storage.yandexcloud.net/signs-signs/4704.mp4';
try {
  const response = await fetch(videoUrl, { method: 'HEAD', signal: AbortSignal.timeout(15000) });
  if (!response.ok) throw new Error(`Reference unavailable: ${response.status}`);
  const data = {
    videoUrl,
    approved: true,
    description:
      'Как. Источник: https://spreadthesign.ru/477 (словарь РЖЯ SpreadTheSign). Внешнее видео правообладателя; доступность зависит от источника. Дополнительная проверка носителем РЖЯ не проводилась.',
  };
  await database.sign.upsert({
    where: { label: 'как' },
    create: { label: 'как', ...data },
    update: data,
  });
  console.log('Added dictionary video: как');
} finally {
  await database.$disconnect();
}
