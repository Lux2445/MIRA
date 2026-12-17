import { useEffect, useState } from 'react';
import { ShieldCheck, Save } from 'lucide-react';
import { useSettings } from '../lib/store';
import { api } from '../lib/api';
import { Heading } from './Library';
import s from './Pages.module.css';
export function Settings() {
  const { skeleton, mirror, fps, set } = useSettings();
  const [token, setToken] = useState(() => sessionStorage.getItem('adminToken') || '');
  const [message, setMessage] = useState('');
  const [threshold, setThreshold] = useState(0.75);
  useEffect(() => {
    api('/settings')
      .then((r) => {
        if (r.confidenceThreshold) setThreshold(r.confidenceThreshold);
      })
      .catch(() => {});
  }, []);
  return (
    <>
      <Heading
        eyebrow="ПОД ВАШ РИТМ"
        title="Настройки пространства"
        description="Камера, распознавание и доступ к инструментам обучения."
      />
      <div className={s.grid}>
        <section className={s.card}>
          <h2>Камера и отображение</h2>
          <label className={s.check}>
            <input
              type="checkbox"
              checked={skeleton}
              onChange={(e) => set({ skeleton: e.target.checked })}
            />
            Показывать ключевые точки и скелет
          </label>
          <label className={s.check}>
            <input
              type="checkbox"
              checked={mirror}
              onChange={(e) => set({ mirror: e.target.checked })}
            />
            Зеркальное отображение камеры
          </label>
          <label className={s.field}>
            Частота извлечения признаков
            <select value={fps} onChange={(e) => set({ fps: Number(e.target.value) })}>
              <option value="8">8 кадров/с · экономичный</option>
              <option value="12">12 кадров/с · сбалансированный</option>
              <option value="20">20 кадров/с · высокая частота</option>
            </select>
          </label>
          <p>
            Видеопоток и извлечение признаков работают независимо. Доступная скорость зависит от
            вашего устройства.
          </p>
          <label className={s.field}>
            Минимальная уверенность · {Math.round(threshold * 100)}%
            <input
              type="range"
              min="0.5"
              max="0.99"
              step="0.01"
              value={threshold}
              onChange={(e) => setThreshold(Number(e.target.value))}
            />
          </label>
          <button
            className={s.primary}
            onClick={() =>
              api('/settings', {
                method: 'PUT',
                body: JSON.stringify({ showSkeleton: skeleton, confidenceThreshold: threshold }),
              })
                .then(() => setMessage('Настройки сохранены'))
                .catch((e) => setMessage(e.message))
            }
          >
            <Save size={15} />
            Сохранить на сервере
          </button>
        </section>
        <section className={s.card}>
          <h2>Доступ администратора</h2>
          <p>
            Для загрузки обучающих примеров, запуска обучения и активации моделей нужен ключ
            ADMIN_TOKEN из локальной конфигурации сервера.
          </p>
          <label className={s.field}>
            Ключ доступа
            <input
              className={s.input}
              type="password"
              autoComplete="off"
              value={token}
              onChange={(e) => setToken(e.target.value)}
              placeholder="Введите ключ из .env"
            />
          </label>
          <button
            className={s.secondary}
            onClick={() => {
              token
                ? sessionStorage.setItem('adminToken', token)
                : sessionStorage.removeItem('adminToken');
              setMessage('Ключ сохранён только для этой вкладки');
            }}
          >
            Сохранить ключ
          </button>
          <div className={s.notice}>
            <ShieldCheck size={18} /> Во время перевода браузер передаёт только координаты ключевых
            точек. Видео для обучения загружается отдельно, с явным согласием.
          </div>
        </section>
      </div>
      {message && (
        <div className={s.notice} role="status">
          {message}
        </div>
      )}
    </>
  );
}
