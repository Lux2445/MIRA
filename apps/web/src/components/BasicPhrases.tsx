import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { basicPhrases, normalizeWord } from '../lib/phrases';
import s from '../features/Pages.module.css';

export function BasicPhrases({ classes = [] }: { classes?: string[] }) {
  const [selected, setSelected] = useState(1);
  const [result, setResult] = useState<any>(null);
  const [error, setError] = useState('');
  const phrase = basicPhrases[selected];
  const known = new Set(classes.map(normalizeWord));
  const missing = phrase.words.filter((word) => !known.has(normalizeWord(word)));
  useEffect(() => {
    let cancelled = false;
    setResult(null);
    setError('');
    api('/translate/text-to-sign', { method: 'POST', body: JSON.stringify({ text: phrase.text }) })
      .then((value) => { if (!cancelled) setResult(value); })
      .catch((e) => { if (!cancelled) setError(e.message); });
    return () => { cancelled = true; };
  }, [phrase]);
  return <section className={s.card} aria-label="Базовые фразы">
    <h2>Базовые фразы</h2>
    <label className={s.field}>Базовая фраза
      <select value={selected} onChange={(event) => setSelected(Number(event.target.value))}>
        {basicPhrases.map((item, index) => <option key={item.text} value={index}>{item.text}</option>)}
      </select>
    </label>
    <p role="status">{missing.length ? `Модель ещё не изучила: ${missing.join(', ')}` : 'Все слова есть в выбранной модели.'}</p>
    <p>Показывайте жесты по одному. Просмотр примеров не добавляет текст в перевод.</p>
    <div className={s.row}>
      {result?.tokens?.filter((token: any) => token.supported && token.sign?.videoUrl).map((token: any, index: number) =>
        <figure key={`${token.text}-${index}`} style={{ margin: 0, maxWidth: '100%', width: 240 }}>
          <video src={token.sign.videoUrl} controls playsInline preload="metadata" style={{ width: '100%' }} />
          <figcaption>{token.text}</figcaption>
        </figure>)}
    </div>
    {!!result?.unsupported?.length && <p>Нет подтверждённого видео: {result.unsupported.join(', ')}</p>}
    {error && <p role="alert">{error}</p>}
  </section>;
}
