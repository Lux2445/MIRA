import { useEffect, useState } from 'react';
import {
  BookOpen,
  History as HistoryIcon,
  Search,
  Trash2,
  Copy,
  Play,
  ArrowRight,
} from 'lucide-react';
import { api, listOf } from '../lib/api';
import { wordQuality } from '../lib/word-quality';
import { basicPhrases } from '../lib/phrases';
import { SignAvatar } from '../components/SignAvatar';
import { preloadHuman } from '../components/human-renderer';
import type { AvatarTranslation } from '../../../../packages/shared/src/avatar';
import s from './Pages.module.css';
export function Heading({
  eyebrow,
  title,
  description,
}: {
  eyebrow: string;
  title: string;
  description: string;
}) {
  return (
    <div className={s.pageTop}>
      <div>
        <div className={s.eyebrow}>{eyebrow}</div>
        <h1>
          {title}
          <span>.</span>
        </h1>
        <p>{description}</p>
      </div>
    </div>
  );
}
export function Empty({ title, text }: { title: string; text: string }) {
  return (
    <div className={s.empty}>
      <BookOpen size={32} />
      <h3>{title}</h3>
      <p>{text}</p>
    </div>
  );
}
export function TextToSign() {
  const [text, setText] = useState('');
  const [result, setResult] = useState<any>(null);
  const [avatar, setAvatar] = useState<AvatarTranslation | null>(null);
  const [mode, setMode] = useState('avatar');
  useEffect(() => {
    if (mode === 'avatar') void preloadHuman().catch(() => {});
  }, [mode]);
  const [run, setRun] = useState(0);
  const [index, setIndex] = useState(0);
  const [speed, setSpeed] = useState(1);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const playable = result?.tokens?.filter((t: any) => t.supported && t.sign?.videoUrl) || [];
  const current = playable[index];
  const motions = avatar?.tokens.filter((token) => token.clip) || [];
  const motion = motions[index];
  async function translate() {
    setBusy(true);
    setError('');
    setResult(null);
    setAvatar(null);
    setIndex(0);
    try {
      const request = { method: 'POST', body: JSON.stringify({ text }) };
      if (mode === 'avatar')
        setAvatar(await api<AvatarTranslation>('/translate/text-to-avatar', request));
      else setResult(await api('/translate/text-to-sign', request));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <Heading
        eyebrow="ОБРАТНЫЙ ПЕРЕВОД"
        title="Слова в движении"
        description="Смотрите словарные жесты на аватаре или в исходных видео."
      />
      <div className={s.grid}>
        <section className={s.card}>
          <h2>
            Русский / Тоҷикӣ <ArrowRight size={14} /> РЖЯ
          </h2>
          <textarea
            aria-label="Текст для перевода в жесты"
            placeholder="Например: салом, сулҳ, ҳа, меҳрубон"
            maxLength={2000}
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
          <label className={s.field}>
            Сохранённые предложения
            <select
              value=""
              onChange={(event) => {
                setText(event.target.value);
                setMode('video');
                setAvatar(null);
                setResult(null);
                setError('');
              }}
            >
              <option value="" disabled>
                Выберите фразу на русском или таджикском
              </option>
              {basicPhrases.map((phrase) => (
                <optgroup key={phrase.text} label={phrase.text}>
                  <option value={phrase.text}>{phrase.text}</option>
                  <option value={phrase.tajik}>{phrase.tajik}</option>
                </optgroup>
              ))}
            </select>
          </label>
          <div className={s.row}>
            <button className={s.primary} disabled={!text.trim() || busy} onClick={translate}>
              <Play size={15} />
              {busy ? 'Подбираем жесты…' : 'Показать жесты'}
            </button>
            <span className={s.muted}>{text.length} / 2000</span>
          </div>
          <label className={s.field}>
            Формат показа
            <select
              value={mode}
              disabled={busy}
              onChange={(event) => {
                setMode(event.target.value);
                setAvatar(null);
                setResult(null);
                setError('');
              }}
            >
              <option value="avatar">3D-аватар</option>
              <option value="video">Словарные видео</option>
            </select>
          </label>
          <p>Пословное представление не заменяет перевод на грамматику РЖЯ.</p>
          {mode === 'avatar' && (
            <p>
              Доступны «привет / салом», «мир / сулҳ», «да / ҳа» и «добрый / меҳрубон». Можно
              вводить слова на обоих языках. Показываются жесты РЖЯ. Движения извлечены из{' '}
              <a href="https://github.com/ai-forever/slovo" target="_blank" rel="noreferrer">
                Slovo
              </a>{' '}
              и перенесены на аватар со сглаживанием. Перед использованием для обучения сравнивайте
              с исходным видео. <a href="/api/avatar/license">Лицензия Slovo</a>.{' '}
              <a href="/avatar/ATTRIBUTION.txt">Модель Human: doctortex, CC BY 4.0</a>
            </p>
          )}
          {mode === 'video' && (
            <p>
              Можно вводить слова из русско-таджикского словаря: «об» — вода, «хона» — дом, «оила» —
              семья, «дӯст доштан» — любить. Показываются доступные видео жестов РЖЯ. У аватара пока
              только четыре жеста.
            </p>
          )}
          {!!avatar?.unsupported.length && (
            <div className={s.notice} role="status">
              Нет движений для аватара: {avatar.unsupported.join(', ')}.
            </div>
          )}
          {error && (
            <div className={`${s.notice} ${s.error}`} role="alert">
              {error}
            </div>
          )}
          {result && (
            <>
              <div className={s.tokens}>
                {result.tokens.map((t: any, i: number) => (
                  <span
                    key={i}
                    className={`${s.token} ${t === current ? s.active : ''} ${!t.supported ? s.unsupported : ''}`}
                  >
                    {t.text}
                  </span>
                ))}
              </div>
              <div className={s.notice}>
                {result.notice || 'Доступные жесты воспроизводятся последовательно.'}
                {result.unsupported?.length > 0 && (
                  <div>Нет подтверждённого видео: {result.unsupported.join(', ')}.</div>
                )}
              </div>
            </>
          )}
        </section>
        <section className={s.card}>
          <h2>Воспроизведение</h2>
          {motion?.clip ? (
            <>
              <SignAvatar
                key={run}
                id={motion.clip}
                sequence={index}
                speed={speed}
                onEnd={() => setIndex((i) => Math.min(i + 1, motions.length - 1))}
              />
              <div className={s.row}>
                <strong>{motion.text}</strong>
                <span className={s.muted}>
                  {index + 1} / {motions.length}
                </span>
                <button
                  className={s.secondary}
                  onClick={() => {
                    setIndex(0);
                    setRun((i) => i + 1);
                  }}
                >
                  Сначала
                </button>
              </div>
            </>
          ) : current ? (
            <>
              <video
                key={`${run}:${index}:${current.sign.videoUrl}`}
                className={s.video}
                controls
                autoPlay
                playsInline
                src={current.sign.videoUrl}
                onLoadedMetadata={(e) => {
                  e.currentTarget.playbackRate = speed;
                }}
                onEnded={() => setIndex((i) => (i < playable.length - 1 ? i + 1 : i))}
              />
              <div className={s.row}>
                <strong>{current.text}</strong>
                <span className={s.muted}>
                  {index + 1} / {playable.length}
                </span>
                <button
                  className={s.secondary}
                  onClick={() => {
                    setIndex(0);
                    setRun((i) => i + 1);
                  }}
                >
                  Сначала
                </button>
              </div>
            </>
          ) : (
            <Empty
              title="Движение передаёт смысл"
              text={
                mode === 'avatar'
                  ? 'Введите «Привет, мир!», чтобы запустить аватар.'
                  : 'Введите текст, чтобы найти видео в словаре.'
              }
            />
          )}
          <label className={s.field}>
            Скорость воспроизведения
            <select
              value={speed}
              onChange={(e) => {
                const value = Number(e.target.value);
                setSpeed(value);
                document.querySelectorAll('video').forEach((v) => (v.playbackRate = value));
              }}
            >
              <option value="0.5">0,5× · медленно</option>
              <option value="0.75">0,75×</option>
              <option value="1">1× · обычно</option>
              <option value="1.25">1,25×</option>
            </select>
          </label>
        </section>
      </div>
    </>
  );
}
export function History() {
  const [items, setItems] = useState<any[]>([]);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  useEffect(() => {
    api('/history')
      .then((r) => setItems(listOf(r)))
      .catch((e) => setError(e.message));
  }, []);
  async function remove(id: string) {
    try {
      await api(`/history/${encodeURIComponent(id)}`, { method: 'DELETE' });
      setItems((x) => x.filter((i) => i.id !== id));
    } catch (e) {
      setError((e as Error).message);
    }
  }
  return (
    <>
      <Heading
        eyebrow="ВАШИ РАЗГОВОРЫ"
        title="История переводов"
        description="Сохранённые вами тексты — всегда под рукой."
      />
      <div className={s.row}>
        <Search size={18} />
        <input
          className={s.input}
          style={{ maxWidth: 380 }}
          aria-label="Поиск по истории"
          placeholder="Найти в истории…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>
      {error && <div className={`${s.notice} ${s.error}`}>{error}</div>}
      <div className={s.list}>
        {items
          .filter((i) => i.text.toLowerCase().includes(query.toLowerCase()))
          .map((i) => (
            <article key={i.id} className={s.item}>
              <div className={s.itemHeader}>
                <small>
                  <HistoryIcon size={12} /> {new Date(i.createdAt).toLocaleString('ru-RU')} ·{' '}
                  {i.direction === 'text-to-sign' ? 'Текст → Жесты' : 'Жесты → Текст'}
                </small>
                <div className={s.row} style={{ margin: 0 }}>
                  <button
                    className={s.iconButton}
                    title="Скопировать"
                    onClick={() =>
                      navigator.clipboard
                        .writeText(i.text)
                        .catch(() => setError('Буфер обмена недоступен'))
                    }
                  >
                    <Copy size={15} />
                  </button>
                  <button
                    className={s.iconButton}
                    title="Удалить перевод"
                    onClick={() => remove(i.id)}
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              </div>
              <p>{i.text}</p>
            </article>
          ))}
      </div>
      {!items.length && !error && (
        <Empty
          title="Здесь начнётся ваша история"
          text="Сохраните результат на экране переводчика. Без вашего действия тексты не записываются в историю."
        />
      )}
    </>
  );
}
export function Dictionary() {
  const [quality, setQuality] = useState<ReturnType<typeof wordQuality>>(new Map());
  useEffect(() => {
    api('/models/active')
      .then((model) => setQuality(wordQuality(model)))
      .catch(() => setQuality(new Map()));
  }, []);
  const [items, setItems] = useState<any[]>([]);
  const [query, setQuery] = useState('');
  const [error, setError] = useState('');
  const [page, setPage] = useState(0);
  useEffect(() => {
    api('/signs')
      .then((r) => setItems(listOf(r)))
      .catch((e) => setError(e.message));
  }, []);
  const normalize = (value: string) => value.toLocaleLowerCase('ru').replaceAll('ё', 'е');
  const filtered = items.filter((i) => normalize(i.label).includes(normalize(query)));
  const pages = Math.max(1, Math.ceil(filtered.length / 24));
  return (
    <>
      <Heading
        eyebrow="БИБЛИОТЕКА РЖЯ"
        title="У каждого жеста свой смысл"
        description="Видеопримеры с разметкой источника. Найдите слово и посмотрите движение."
      />
      <div className={s.row}>
        <Search size={18} />
        <input
          className={s.input}
          style={{ maxWidth: 380 }}
          aria-label="Поиск жеста"
          placeholder="Название жеста…"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setPage(0);
          }}
        />
        <span className={s.muted}>
          {items.length} записей · найдено {filtered.length}
        </span>
      </div>
      {error && <div className={`${s.notice} ${s.error}`}>{error}</div>}
      <div className={s.grid}>
        {filtered.slice(page * 24, (page + 1) * 24).map((i) => (
          <article key={i.id} className={s.card}>
            <h2>{i.label}</h2>
            {quality.has(i.label) && (
              <p>
                Тест активной модели: {quality.get(i.label)!.correct} из{' '}
                {quality.get(i.label)!.samples} · {Math.round(quality.get(i.label)!.accuracy * 100)}
                %. Мало примеров; результат на вашей камере может отличаться.
              </p>
            )}
            {i.videoUrl ? (
              <video className={s.video} src={i.videoUrl} controls preload="none" playsInline />
            ) : (
              <p>Подтверждённое видео пока не добавлено.</p>
            )}
            <p>{i.description}</p>
          </article>
        ))}
      </div>
      {filtered.length > 24 && (
        <nav className={s.row} aria-label="Страницы словаря">
          <button
            className={s.secondary}
            disabled={page === 0}
            onClick={() => setPage((p) => p - 1)}
          >
            Назад
          </button>
          <span>
            Страница {page + 1} из {pages}
          </span>
          <button
            className={s.secondary}
            disabled={page + 1 >= pages}
            onClick={() => setPage((p) => p + 1)}
          >
            Далее
          </button>
        </nav>
      )}
      {!filtered.length && !error && (
        <Empty
          title={items.length ? 'Жест не найден' : 'Словарь открыт для новых жестов'}
          text={
            items.length
              ? 'Попробуйте другое название.'
              : 'Добавьте видео и подтвердите его корректность в разделе обучения.'
          }
        />
      )}
    </>
  );
}
