import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { GET, OPTIONS, POST } from '../api/leaderboard';
import { PUBLIC_API_ORIGIN } from '../src/core/leaderboard';

const limit = vi.hoisted(() => vi.fn());
vi.mock('@vercel/functions', () => ({ metric: vi.fn() }));
vi.mock('@upstash/redis', () => ({
  Redis: class {
    multi() { return this; }
    incr() { return this; }
    expire() { return this; }
    exec = limit;
    zrange() { return []; }
    zcard() { return 0; }
  },
}));

const url = PUBLIC_API_ORIGIN + '/api/leaderboard';
const post = (body: string, headers = {}) => POST(new Request(url, { method: 'POST', headers, body }));
beforeEach(() => {
  vi.stubEnv('UPSTASH_REDIS_REST_URL', 'https://unused.invalid');
  vi.stubEnv('UPSTASH_REDIS_REST_TOKEN', 'unused');
  limit.mockResolvedValue([1, 1]);
});
afterEach(() => vi.unstubAllEnvs());

it('limits POST bodies in bytes even when content length is absent', async () => {
  expect((await post('я'.repeat(2048))).status).toBe(400);
  expect((await post('я'.repeat(2048) + '!')).status).toBe(413);
  expect((await post('{}', { 'Content-Length': '4097' })).status).toBe(413);
  expect((await post('{"score":0}')).status).toBe(400);
});

it('limits reads and writes independently and returns generic errors', async () => {
  limit.mockResolvedValue([31, 0]);
  expect((await post('{}')).status).toBe(429);
  expect((await GET(new Request(url))).status).toBe(200);
  limit.mockResolvedValue([121, 0]);
  expect((await GET(new Request(url))).status).toBe(429);
  limit.mockRejectedValueOnce(new Error('private storage detail'));
  const failed = await GET(new Request(url));
  expect(failed.status).toBe(500);
  expect(await failed.json()).toEqual({ error: 'Internal server error' });
});

it('allows production and native preflights without reflecting arbitrary origins', async () => {
  for (const origin of [PUBLIC_API_ORIGIN, 'capacitor://localhost', 'https://localhost', 'http://localhost:5173', 'https://other.invalid']) {
    const res = await OPTIONS(new Request(url, { method: 'OPTIONS', headers: { origin } }));
    expect(res.status).toBe(204);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe(origin.endsWith('.invalid') ? null : origin);
  }
});
