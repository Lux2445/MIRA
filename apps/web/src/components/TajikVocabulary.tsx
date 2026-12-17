import { useState } from 'react';
import { normalizeLabel, tajikGlosses } from '../lib/tajik';
import s from '../features/Pages.module.css';

export function TajikVocabulary({ classes = [] }: { classes?: string[] }) {
  const [query, setQuery] = useState('');
  const matches = classes.filter((word) =>
    `${word} ${tajikGlosses[normalizeLabel(word)] || ''}`
      .toLocaleLowerCase()
      .includes(query.trim().toLocaleLowerCase()),
  );
  return (
    <details className={s.card}>
      <summary>Русско-таджикский словарь текущей модели · {classes.length} названий</summary>
      <p>Для каждого слова выбран один вариант; уточняйте его по контексту.</p>
      <label className={s.field}>
        Найти слово
        <input
          aria-label="Поиск в русско-таджикском словаре"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Например: вода или об"
        />
      </label>
      <p>
        Найдено: {matches.length}. Показано: {Math.min(matches.length, 30)}.
      </p>
      <dl>
        {matches.slice(0, 30).map((word) => (
          <div key={word} className={s.row}>
            <dt>{word}</dt>
            <dd lang="tg">{tajikGlosses[normalizeLabel(word)] || 'Перевод ещё не добавлен'}</dd>
          </div>
        ))}
      </dl>
    </details>
  );
}
