import { useEffect, useState } from 'react';
import { composeSentence, removeLastWord } from '../lib/sentence';
import s from './SentenceComposer.module.css';
export function SentenceComposer({
  text,
  onChange,
}: {
  text: string;
  onChange: (text: string) => void;
}) {
  const [draft, setDraft] = useState('');
  const [undo, setUndo] = useState<{ before: string; after: string } | null>(null);
  useEffect(() => {
    setDraft('');
  }, [text]);
  function replace(after: string) {
    setUndo({ before: text, after });
    onChange(after);
    setDraft('');
  }
  return (
    <div className={s.composer}>
      <div className={s.actions}>
        <button disabled={!text.trim()} onClick={() => setDraft(composeSentence(text))}>
          Составить предложение
        </button>
        <button disabled={!text.trim()} onClick={() => replace(removeLastWord(text))}>
          Убрать последнее слово
        </button>
        <button
          disabled={!undo || text !== undo.after}
          onClick={() => {
            if (undo) {
              onChange(undo.before);
              setUndo(null);
            }
          }}
        >
          Отменить правку
        </button>
      </div>
      <p>
        Показывайте слова по одному с паузой — они накапливаются в тексте. Можно дописать или
        исправить слово вручную.
      </p>
      {draft && (
        <div className={s.preview}>
          <label htmlFor="sentence-draft">Вариант предложения</label>
          <textarea id="sentence-draft" value={draft} onChange={(e) => setDraft(e.target.value)} />
          <p>
            Проверьте смысл: это простая обработка отдельных слов, а не перевод грамматики РЖЯ.
            Например: «я хотеть вода» → «Я хочу воды.»
          </p>
          <button onClick={() => replace(draft)}>Использовать предложение</button>
          <button onClick={() => setDraft('')}>Оставить исходный текст</button>
        </div>
      )}
    </div>
  );
}
