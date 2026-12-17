import { useEffect, useState } from 'react';
import './Brand.css';

export function MiraMark({ className = '' }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 100 76" fill="none" aria-hidden="true">
      <path className="mira-left" d="M12 64V12L43 35" />
      <path className="mira-right" d="M88 64V12L57 35" />
    </svg>
  );
}

export function Brand() {
  return (
    <span className="mira-brand">
      <MiraMark />
      <span>mira</span>
    </span>
  );
}

export function BrandIntro() {
  const [visible, setVisible] = useState(true);
  useEffect(() => {
    if (!visible) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const timer = window.setTimeout(
      () => {
        setVisible(false);
      },
      reduced ? 100 : 1700,
    );
    return () => window.clearTimeout(timer);
  }, [visible]);
  return visible ? (
    <div className="mira-intro" role="status" aria-label="MIRA запускается">
      <MiraMark />
      <span>mira</span>
    </div>
  ) : null;
}
