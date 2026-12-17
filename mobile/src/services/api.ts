import type { Preferences } from '../types';
export function normalizeServer(value: string): string {
  const url = new URL(value.trim());
  const local =
    url.hostname === 'localhost' ||
    url.hostname === '10.0.2.2' ||
    url.hostname.startsWith('127.') ||
    url.hostname.startsWith('192.168.') ||
    /^10\./.test(url.hostname) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(url.hostname);
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && local))
    throw new Error(
      'Используйте HTTPS. HTTP разрешён только для локального сервера.',
    );
  if (
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    (url.pathname !== '/' && url.pathname !== '')
  )
    throw new Error('Нужен адрес сервера без пути, пароля и параметров.');
  return url.origin;
}
export class Api {
  constructor(readonly server: string, private token = '') {}
  async request<T>(path: string, options: RequestInit = {}): Promise<T> {
    if (!this.server) throw new Error('Укажите адрес сервера в настройках.');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 20000);
    try {
      const response = await fetch(`${this.server}/api${path}`, {
        ...options,
        signal: controller.signal,
        headers: {
          'ngrok-skip-browser-warning': '1',
          ...(options.body && !(options.body instanceof FormData)
            ? { 'Content-Type': 'application/json' }
            : {}),
          ...(this.token ? { Authorization: `Bearer ${this.token}` } : {}),
          ...options.headers,
        },
      });
      if (response.status === 204) return undefined as T;
      if (!response.headers.get('content-type')?.includes('application/json'))
        throw new Error(
          'Сервер вернул страницу вместо данных. Проверьте адрес.',
        );
      const data = await response.json();
      if (!response.ok)
        throw new Error(
          data.message || data.error || `Ошибка сервера ${response.status}`,
        );
      return data as T;
    } finally {
      clearTimeout(timer);
    }
  }
  media(path: string) {
    return new URL(path, this.server).toString();
  }
  socket() {
    return `${this.server.replace(/^http/, 'ws')}/ws/recognition`;
  }
}
export const defaults: Preferences = {
  server: __DEV__ ? 'http://127.0.0.1:3001' : '',
  showSkeleton: true,
  fps: 10,
  frontCamera: true,
};
export const message = (e: unknown) =>
  e instanceof Error ? e.message : String(e);
