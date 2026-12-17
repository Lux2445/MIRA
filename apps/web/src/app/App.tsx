import { useEffect, useState } from 'react';
import { NavLink, Route, Routes, Link } from 'react-router-dom';
import {
  Hand,
  ArrowLeftRight,
  History,
  BookOpen,
  SlidersHorizontal,
  FlaskConical,
  ChevronRight,
  ArrowUpRight,
  Menu,
  X,
  Languages,
} from 'lucide-react';
import { Translator } from '../features/Translator';
import { Dictionary, History as HistoryPage, TextToSign } from '../features/Library';
import { Training } from '../features/Training';
import { Settings } from '../features/Settings';
import { api } from '../lib/api';
import s from './App.module.css';
import { Brand, BrandIntro, MiraMark } from '../components/Brand';
const links = [
  { to: '/', label: 'Переводчик', icon: ArrowLeftRight },
  { to: '/text-to-sign', label: 'Текст в жесты', icon: Languages },
  { to: '/history', label: 'История', icon: History },
  { to: '/dictionary', label: 'Словарь', icon: BookOpen },
  { to: '/training', label: 'Обучение модели', icon: FlaskConical },
  { to: '/settings', label: 'Настройки', icon: SlidersHorizontal },
];
export function App() {
  const [open, setOpen] = useState(false);
  const [health, setHealth] = useState(false);
  useEffect(() => {
    const check = () =>
      api('/health')
        .then(() => setHealth(true))
        .catch(() => setHealth(false));
    check();
    const timer = setInterval(check, 15000);
    return () => clearInterval(timer);
  }, []);
  return (
    <div className={s.app}>
      <BrandIntro />
      <aside className={`${s.sidebar} ${open ? s.open : ''}`}>
        <Link className={s.brand} to="/">
          <Brand />
        </Link>
        <div className={s.navLabel}>ВАШЕ ПРОСТРАНСТВО</div>
        <nav aria-label="Главная навигация">
          {links.map(({ to, label, icon: Icon }, i) => (
            <NavLink
              key={to}
              to={to}
              end={to === '/'}
              onClick={() => setOpen(false)}
              className={({ isActive }) =>
                `${s.navItem} ${isActive ? s.active : ''} ${i === 4 ? s.navBreak : ''}`
              }
            >
              <Icon size={17} />
              <span>{label}</span>
              <ChevronRight className={s.chevron} size={13} />
            </NavLink>
          ))}
        </nav>
        <div className={s.sideBottom}>
          <div className={s.about}>
            <span className={s.aboutMark}>
              <MiraMark />
            </span>
            <h3>Понимать друг друга.</h3>
            <p>Технологии, которые делают общение ближе.</p>
            <Link to="/dictionary">
              Открыть словарь <ArrowUpRight size={13} />
            </Link>
          </div>
          <div className={s.local}>
            <span className={health ? s.green : s.gray} />
            <div>
              Локальное пространство<small>{health ? 'API доступен' : 'Ожидание сервера'}</small>
            </div>
            <span className={s.avatar}>РЖ</span>
          </div>
        </div>
      </aside>
      {open && (
        <button className={s.scrim} aria-label="Закрыть меню" onClick={() => setOpen(false)} />
      )}
      <main className={s.main}>
        <header className={s.header}>
          <button
            className={s.menu}
            aria-label={open ? 'Закрыть меню' : 'Открыть меню'}
            onClick={() => setOpen(!open)}
          >
            {open ? <X size={20} /> : <Menu size={20} />}
          </button>
          <span className={s.breadcrumb}>
            Пространство <ChevronRight size={12} /> <b>Русский жестовый язык</b>
          </span>
          <span className={s.headerRight}>
            <i /> Создано для общения <span className={s.avatar}>RU</span>
          </span>
        </header>
        <div className={s.content}>
          <Routes>
            <Route path="/" element={<Translator />} />
            <Route path="/text-to-sign" element={<TextToSign />} />
            <Route path="/history" element={<HistoryPage />} />
            <Route path="/dictionary" element={<Dictionary />} />
            <Route path="/training" element={<Training />} />
            <Route path="/settings" element={<Settings />} />
            <Route
              path="*"
              element={
                <div>
                  <h1>Страница не найдена</h1>
                  <Link to="/">Вернуться к переводчику</Link>
                </div>
              }
            />
          </Routes>
          <footer className={s.footer}>
            <span>MIRA · ПОНИМАТЬ ДРУГ ДРУГА</span>
            <span>Исследовательская платформа РЖЯ</span>
          </footer>
        </div>
      </main>
    </div>
  );
}
