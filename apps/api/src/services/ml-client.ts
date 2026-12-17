import { config } from '../config.js';
export class ServiceError extends Error {
  constructor(
    public statusCode: number,
    message: string,
  ) {
    super(message);
  }
}
export async function mlRequest(endpoint: string, body?: unknown) {
  let response: Response;
  try {
    response = await fetch(`${config.mlUrl}${endpoint}`, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(
        endpoint === '/prepare-sample' ? 120000 : endpoint === '/train' ? 30000 : 8000,
      ),
    });
  } catch {
    throw new ServiceError(503, 'ML-сервис недоступен. Проверьте его запуск.');
  }
  const data = await response.json().catch(() => ({ message: 'Invalid ML response' }));
  if (!response.ok)
    throw new ServiceError(
      response.status >= 500 ? 503 : response.status,
      typeof data.detail === 'string' ? data.detail : data.message || 'ML request failed',
    );
  return data;
}
