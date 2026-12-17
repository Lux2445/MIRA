import { useEffect, useState } from 'react';
import { api, listOf } from '../lib/api';
import s from './Pages.module.css';
function SampleVideo({ id }: { id: string }) {
  const [url, setUrl] = useState('');
  const [error, setError] = useState('');
  useEffect(
    () => () => {
      if (url) URL.revokeObjectURL(url);
    },
    [url],
  );
  async function open() {
    try {
      const r = await fetch(`/api/samples/${id}/video`, {
        headers: { Authorization: `Bearer ${sessionStorage.getItem('adminToken') || ''}` },
      });
      if (!r.ok) throw new Error('Не удалось открыть видео');
      setUrl(URL.createObjectURL(await r.blob()));
    } catch (e) {
      setError((e as Error).message);
    }
  }
  return (
    <>
      {url ? (
        <video src={url} controls className={s.video} />
      ) : (
        <button className={s.secondary} onClick={open}>
          Открыть видео для проверки
        </button>
      )}
      {error && <p role="alert">{error}</p>}
    </>
  );
}
export function Samples() {
  const [items, setItems] = useState<any[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  async function refresh() {
    try {
      setItems(listOf(await api('/samples')));
      setError('');
    } catch (e) {
      setError((e as Error).message);
    }
  }
  useEffect(() => {
    refresh();
  }, []);
  async function update(id: string, body: any) {
    try {
      await api(`/samples/${id}`, { method: 'PATCH', body: JSON.stringify(body) });
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    }
  }
  async function prepare(id: string) {
    setBusy(id);
    try {
      await api(`/samples/${id}/prepare`, { method: 'POST', body: '{}' });
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy('');
    }
  }
  return (
    <section className={s.card} style={{ marginTop: 20 }}>
      <div className={s.itemHeader}>
        <h2>Проверка обучающих примеров</h2>
        <button className={s.secondary} onClick={refresh}>
          Обновить примеры
        </button>
      </div>
      <p>
        Проверьте разметку, исполнителя и видимость рук. После подтверждения подготовьте признаки. В
        обучение попадут только подготовленные записи; редактирование отменяет подготовку.
      </p>
      {error && (
        <div className={s.notice} role="status">
          {error}
        </div>
      )}
      <div className={s.grid}>
        {items.map((item) => (
          <article className={s.item} key={`${item.id}-${item.status}`}>
            <span className={s.smallBadge}>{item.status}</span>
            <label className={s.field}>
              Жест
              <input
                className={s.input}
                defaultValue={item.label}
                onBlur={(e) => {
                  if (e.target.value.trim() !== item.label)
                    update(item.id, { label: e.target.value.trim() });
                }}
              />
            </label>
            <label className={s.field}>
              Исполнитель
              <input
                className={s.input}
                defaultValue={item.performerId}
                onBlur={(e) => {
                  if (e.target.value.trim() !== item.performerId)
                    update(item.id, { performerId: e.target.value.trim() });
                }}
              />
            </label>
            <SampleVideo id={item.id} />
            <div className={s.row}>
              <button
                className={s.secondary}
                onClick={() => update(item.id, { status: 'approved' })}
              >
                Подтвердить качество
              </button>
              <button
                className={s.secondary}
                onClick={() => update(item.id, { status: 'rejected' })}
              >
                Отклонить
              </button>
              <button
                className={s.primary}
                disabled={item.status !== 'approved' || Boolean(busy)}
                onClick={() => prepare(item.id)}
              >
                {busy === item.id ? 'Извлекаем признаки…' : 'Подготовить'}
              </button>
            </div>
          </article>
        ))}
      </div>
      {!items.length && !error && (
        <p>
          Записей пока нет. Загрузите видео с согласия исполнителя и нажмите «Обновить примеры».
        </p>
      )}
    </section>
  );
}
