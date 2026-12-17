import { Api, normalizeServer } from '../src/services/api';
test('rejects public cleartext endpoints and credentials in URLs', () => {
  expect(() => normalizeServer('http://example.com')).toThrow();
  expect(() => normalizeServer('https://user:secret@example.com')).toThrow();
  expect(() => normalizeServer('https://example.com/path')).toThrow();
  expect(normalizeServer(' https://example.com/ ')).toBe('https://example.com');
  expect(normalizeServer('http://10.0.2.2:3001')).toBe('http://10.0.2.2:3001');
});
test('secure server uses WSS and resolves local media', () => {
  const api = new Api('https://mira.example');
  expect(api.socket()).toBe('wss://mira.example/ws/recognition');
  expect(api.media('/media/hello.mp4')).toBe(
    'https://mira.example/media/hello.mp4',
  );
});
test('HTML tunnel warning is not interpreted as JSON data', async () => {
  const mock = jest
    .spyOn(globalThis, 'fetch')
    .mockResolvedValue({
      status: 200,
      headers: { get: () => 'text/html' },
    } as unknown as Response);
  await expect(
    new Api('https://example.com').request('/health'),
  ).rejects.toThrow('страницу');
  mock.mockRestore();
});
