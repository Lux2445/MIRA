import { useEffect, useRef, useState } from 'react';
import { Upload, Video, Square, Play, RefreshCw, CheckCircle2 } from 'lucide-react';
import { Camera } from '../components/Camera';
import { api, listOf } from '../lib/api';
import { Heading } from './Library';
import { Samples } from './Samples';
import s from './Pages.module.css';
function Chart({ label, values }: { label: string; values: number[] }) {
  const max = Math.max(...values, 0.001);
  const points = values
    .map((v, i) => `${(i * 280) / Math.max(values.length - 1, 1)},${85 - (v / max) * 75}`)
    .join(' ');
  return (
    <div className={s.chart}>
      <span>{label}</span>
      {values.length ? (
        <svg viewBox="0 0 280 100" role="img" aria-label={`${label}: ${values.join(', ')}`}>
          <path d="M0 85H280" stroke="#2c3647" />
          <polyline points={points} fill="none" stroke="#7c9cff" strokeWidth="2" />
        </svg>
      ) : (
        <p>Нет измерений</p>
      )}
    </div>
  );
}
function readableMetrics(metrics: any) {
  const { confusionMatrix, ...summary } = metrics;
  return JSON.stringify(summary, null, 2);
}
export function Training() {
  const [models, setModels] = useState<any[]>([]);
  const [signs, setSigns] = useState<any[]>([]);
  const [label, setLabel] = useState('');
  const [description, setDescription] = useState('');
  const [performer, setPerformer] = useState('');
  const [consent, setConsent] = useState(false);
  const [approved, setApproved] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [camera, setCamera] = useState(false);
  const [recording, setRecording] = useState(false);
  const [job, setJob] = useState<any>(null);
  const [architecture, setArchitecture] = useState('gru');
  const [epochs, setEpochs] = useState(30);
  const stream = useRef<MediaStream | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const [preview, setPreview] = useState('');
  async function refresh() {
    try {
      const [m, d] = await Promise.all([api('/models'), api('/signs')]);
      setModels(listOf(m));
      setSigns(listOf(d));
    } catch (e) {
      setMessage((e as Error).message);
    }
  }
  useEffect(() => {
    refresh();
    return () => {
      if (recorder.current?.state === 'recording') recorder.current.stop();
    };
  }, []);
  useEffect(() => {
    if (!file) {
      setPreview('');
      return;
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  useEffect(() => {
    if (!job?.id || ['completed', 'failed', 'cancelled'].includes(job.status)) return;
    const timer = setInterval(() => {
      api(`/training/${encodeURIComponent(job.id)}`)
        .then(setJob)
        .catch((e) => setMessage(e.message));
    }, 2000);
    return () => clearInterval(timer);
  }, [job?.id, job?.status]);
  function record() {
    if (!stream.current || !consent) return;
    try {
      chunks.current = [];
      const rec = new MediaRecorder(stream.current);
      recorder.current = rec;
      rec.ondataavailable = (e) => {
        if (e.data.size) chunks.current.push(e.data);
      };
      rec.onstop = () => {
        const blob = new Blob(chunks.current, { type: rec.mimeType });
        setFile(
          new File(
            [blob],
            `gesture-${Date.now()}.${rec.mimeType.includes('mp4') ? 'mp4' : 'webm'}`,
            { type: rec.mimeType },
          ),
        );
        setRecording(false);
      };
      rec.start();
      setRecording(true);
    } catch (e) {
      setMessage((e as Error).message);
    }
  }
  async function upload() {
    if (!file) return;
    setBusy(true);
    const body = new FormData();
    body.append('file', file);
    body.append('label', label.trim());
    body.append('performerId', performer.trim());
    body.append('consent', String(consent));
    body.append('approved', String(approved));
    try {
      await api('/signs/upload', { method: 'POST', body });
      setMessage('Видео загружено. Проверка качества выполняется при подготовке датасета.');
      setFile(null);
      refresh();
    } catch (e) {
      setMessage((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function train() {
    setBusy(true);
    try {
      setJob(
        await api('/models/train', {
          method: 'POST',
          body: JSON.stringify({ architecture, epochs }),
        }),
      );
      setMessage('Задача обучения отправлена. Логи обновляются автоматически.');
    } catch (e) {
      setMessage((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const history = job?.history || job?.metrics?.history || [];
  const metrics = job?.metrics;
  return (
    <>
      <Heading
        eyebrow="ЛАБОРАТОРИЯ РАСПОЗНАВАНИЯ"
        title="Обучаемся понимать"
        description="Реальные примеры, проверяемые эксперименты, измеримое качество."
      />
      {message && (
        <div className={s.notice} role="status">
          {message}
        </div>
      )}
      <div className={s.grid}>
        <section className={s.card}>
          <h2>01 / Обучающие примеры</h2>
          <div className={s.row}>
            <span className={s.smallBadge}>{signs.length} классов в словаре</span>
          </div>
          <label className={s.field}>
            Название жеста
            <input
              className={s.input}
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="Например, спасибо"
              maxLength={100}
            />
          </label>
          <label className={s.field}>
            Описание / разметка
            <input
              className={s.input}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Контекст и особенности исполнения"
            />
          </label>
          <button
            className={s.secondary}
            disabled={!label.trim()}
            onClick={() =>
              api('/signs', {
                method: 'POST',
                body: JSON.stringify({ label: label.trim(), description }),
              })
                .then(() => {
                  setMessage('Класс жеста добавлен');
                  refresh();
                })
                .catch((e) => setMessage(e.message))
            }
          >
            Добавить класс
          </button>
          <label className={s.field}>
            Идентификатор исполнителя
            <input
              className={s.input}
              value={performer}
              onChange={(e) => setPerformer(e.target.value)}
              placeholder="Например, signer-01"
              maxLength={100}
            />
          </label>
          <p>
            Один идентификатор на человека. Это позволяет разделять обучение и тестирование по
            исполнителям.
          </p>
          <label className={s.check}>
            <input
              type="checkbox"
              checked={consent}
              onChange={(e) => setConsent(e.target.checked)}
            />
            Я имею разрешение исполнителя на сохранение и использование этого видео для обучения.
          </label>
          <div className={s.row}>
            <label className={s.secondary}>
              <Upload size={15} /> Выбрать видео
              <input
                hidden
                type="file"
                accept="video/mp4,video/webm"
                onChange={(e) => setFile(e.target.files?.[0] || null)}
              />
            </label>
            <button className={s.secondary} disabled={recording} onClick={() => setCamera(!camera)}>
              <Video size={15} />
              {camera ? 'Скрыть камеру' : 'Записать с камеры'}
            </button>
          </div>
          {camera && (
            <>
              <Camera
                enabled={camera}
                onStream={(value) => {
                  stream.current = value;
                }}
              />
              <div className={s.row}>
                <button
                  className={s.secondary}
                  disabled={!consent}
                  onClick={() => (recording ? recorder.current?.stop() : record())}
                >
                  {recording ? <Square size={14} /> : <Video size={14} />}{' '}
                  {recording ? 'Завершить запись' : 'Начать запись'}
                </button>
                {recording && <span className={s.error}>Идёт запись</span>}
              </div>
            </>
          )}
          {preview && (
            <>
              <video src={preview} controls playsInline className={s.video} />
              <p>
                {file?.name} · {((file?.size || 0) / 1048576).toFixed(1)} МБ
              </p>
            </>
          )}
          <label className={s.check}>
            <input
              type="checkbox"
              checked={approved}
              onChange={(e) => setApproved(e.target.checked)}
            />
            Корректность жеста подтверждена знающим РЖЯ проверяющим. Разрешить видео в словаре
            обратного перевода.
          </label>
          <button
            className={s.primary}
            disabled={!file || !consent || !label.trim() || !performer.trim() || busy}
            onClick={upload}
          >
            <Upload size={15} />
            Загрузить пример
          </button>
        </section>
        <div className={s.list}>
          <section className={s.card}>
            <h2>02 / Новый эксперимент</h2>
            <label className={s.field}>
              Архитектура
              <select value={architecture} onChange={(e) => setArchitecture(e.target.value)}>
                <option value="gru">GRU · baseline</option>
                <option value="lstm">LSTM</option>
                <option value="tcn">Temporal Convolutional Network</option>
              </select>
            </label>
            <label className={s.field}>
              Максимум эпох
              <input
                className={s.input}
                type="number"
                min="1"
                max="200"
                value={epochs}
                onChange={(e) => setEpochs(Number(e.target.value))}
              />
            </label>
            <p>
              Обучение запускается отдельной задачей. Нужны качественные примеры разных
              исполнителей; малый набор не доказывает обобщение модели.
            </p>
            <button
              className={s.primary}
              disabled={busy || epochs < 1 || epochs > 200}
              onClick={train}
            >
              <Play size={15} />
              Запустить обучение
            </button>
          </section>
          <section className={s.card}>
            <h2>Ход эксперимента</h2>
            {job ? (
              <>
                <div className={s.row}>
                  <span className={s.smallBadge}>{job.status}</span>
                  <small className={s.muted}>{job.id}</small>
                </div>
                {job.progress != null && (
                  <progress value={job.progress} max={1} style={{ width: '100%' }} />
                )}
                <pre className={s.log}>
                  {Array.isArray(job.logs)
                    ? job.logs.join('\n')
                    : job.logs || job.error || 'Ожидание логов…'}
                </pre>
                <div className={s.charts}>
                  {[
                    ['Training loss', 'trainLoss'],
                    ['Validation loss', 'validationLoss'],
                    ['Accuracy', 'accuracy'],
                    ['Macro F1', 'f1'],
                  ].map(([name, key]) => (
                    <Chart
                      key={key}
                      label={name}
                      values={history
                        .map((h: any) => h[key])
                        .filter((v: any) => typeof v === 'number')}
                    />
                  ))}
                </div>
                {metrics && <pre className={s.log}>{readableMetrics(metrics)}</pre>}
              </>
            ) : (
              <p>
                После запуска здесь появятся реальные логи и метрики. Результаты не генерируются до
                завершения эксперимента.
              </p>
            )}
          </section>
        </div>
      </div>
      <section className={s.card} style={{ marginTop: 20 }}>
        <div className={s.itemHeader}>
          <h2>03 / Версии модели</h2>
          <button className={s.iconButton} title="Обновить модели" onClick={refresh}>
            <RefreshCw size={16} />
          </button>
        </div>
        {models.length ? (
          <div className={s.list}>
            {models.map((m) => (
              <article className={s.item} key={m.id}>
                <div className={s.itemHeader}>
                  <div>
                    <h3>{m.name || m.id}</h3>
                    <small>
                      {m.architecture || 'Временная модель'} ·{' '}
                      {m.classes?.length || m.numClasses || '—'} классов
                    </small>
                  </div>
                  <button
                    className={s.secondary}
                    disabled={m.active}
                    onClick={() =>
                      api('/models/activate', {
                        method: 'POST',
                        body: JSON.stringify({ id: m.id }),
                      })
                        .then(() => {
                          setMessage('Модель активирована');
                          refresh();
                        })
                        .catch((e) => setMessage(e.message))
                    }
                  >
                    <CheckCircle2 size={15} />
                    {m.active ? 'Активна' : 'Активировать'}
                  </button>
                </div>
                {m.metrics && <pre className={s.log}>{readableMetrics(m.metrics)}</pre>}
              </article>
            ))}
          </div>
        ) : (
          <p>Обученные версии пока недоступны. Добавьте данные и запустите первый эксперимент.</p>
        )}
      </section>
      <Samples />
    </>
  );
}
