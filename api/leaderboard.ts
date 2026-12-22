import { PUBLIC_API_ORIGIN, TOP_LIMIT } from '../src/core/leaderboard.js';
import { Redis } from '@upstash/redis';
import { metric } from '@vercel/functions';
import {
  hashSecret,
  isValidPlayerId,
  toPublicEntry,
  validateSubmitBody,
  type PublicLeaderboardEntry,
} from './_leaderboardLogic.js';
import { parseStoredProfile, PROFILES_KEY, saveRecord, ZSET_KEY } from './_leaderboardStore.js';

const MAX_BODY_BYTES = 4096;
const RATE_WINDOW_SEC = 60;
const RATE_LIMIT_GET = 120;
const RATE_LIMIT_POST = 30;

const ALLOWED_ORIGINS = new Set([
  PUBLIC_API_ORIGIN,
  'capacitor://localhost',
  'https://localhost',
]);

let cachedRedis: Redis | null = null;

function getRedis(): Redis | null {
  if (cachedRedis) return cachedRedis;
  const url = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
  if (!url || !token) return null;
  cachedRedis = new Redis({ url, token });
  return cachedRedis;
}

function resolveCorsOrigin(request: Request): string | null {
  const origin = request.headers.get('origin');
  if (!origin) return null;
  if (ALLOWED_ORIGINS.has(origin)) return origin;
  if (/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) return origin;
  return null;
}

function buildHeaders(request: Request): Headers {
  const headers = new Headers({
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Vary': 'Origin',
    'X-Content-Type-Options': 'nosniff',
  });
  const allowedOrigin = resolveCorsOrigin(request);
  if (allowedOrigin) {
    headers.set('Access-Control-Allow-Origin', allowedOrigin);
    headers.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    headers.set('Access-Control-Allow-Headers', 'Content-Type');
  }
  return headers;
}

function jsonResponse(request: Request, body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: buildHeaders(request),
  });
}

function getClientIpHash(request: Request): string {
  const rawIp =
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    request.headers.get('x-real-ip')?.trim() ||
    'unknown';
  return hashSecret(`kotikoty-rl:${rawIp}`).slice(0, 24);
}

async function isRateLimited(redis: Redis, request: Request, method: 'GET' | 'POST'): Promise<boolean> {
  const limit = method === 'POST' ? RATE_LIMIT_POST : RATE_LIMIT_GET;
  const key = `kotikoty:rl:${method}:${getClientIpHash(request)}`;
  // NX attaches or repairs the expiry without extending an existing window.
  const [count] = await redis.multi().incr(key).expire(key, RATE_WINDOW_SEC, 'NX').exec<[number, number]>();
  return count > limit;
}

interface SnapshotPayload {
  top: PublicLeaderboardEntry[];
  playerRank: number | null;
  playerEntry: PublicLeaderboardEntry | null;
  totalPlayers: number;
}

async function readSnapshot(redis: Redis, playerId: string | null): Promise<SnapshotPayload> {
  const [topIdsRaw, totalPlayers] = await Promise.all([
    redis.zrange<string[]>(ZSET_KEY, 0, TOP_LIMIT - 1, { rev: true }),
    redis.zcard(ZSET_KEY),
  ]);
  const topIds = Array.isArray(topIdsRaw) ? topIdsRaw.filter((id): id is string => typeof id === 'string') : [];

  let top: PublicLeaderboardEntry[] = [];
  if (topIds.length > 0) {
    const profileMap = await redis.hmget<Record<string, unknown>>(PROFILES_KEY, ...topIds);
    top = topIds
      .map((id) => parseStoredProfile(profileMap ? profileMap[id] : null))
      .filter((profile) => profile !== null)
      .map(toPublicEntry);
  }

  let playerRank: number | null = null;
  let playerEntry: PublicLeaderboardEntry | null = null;
  if (playerId) {
    const [rankZeroBased, rawProfile] = await Promise.all([
      redis.zrevrank(ZSET_KEY, playerId),
      redis.hget<unknown>(PROFILES_KEY, playerId),
    ]);
    const parsed = parseStoredProfile(rawProfile);
    if (typeof rankZeroBased === 'number' && parsed) {
      playerRank = rankZeroBased + 1;
      playerEntry = toPublicEntry(parsed);
    }
  }

  return {
    top,
    playerRank,
    playerEntry,
    totalPlayers: typeof totalPlayers === 'number' ? totalPlayers : top.length,
  };
}

export async function OPTIONS(request: Request): Promise<Response> {
  return new Response(null, {
    status: 204,
    headers: buildHeaders(request),
  });
}

export async function GET(request: Request): Promise<Response> {
  const startedAt = performance.now();
  const redis = getRedis();
  if (!redis) {
    metric('leaderboard.read', 1, { outcome: 'unconfigured' });
    return jsonResponse(request, { error: 'Leaderboard storage is not configured' }, 503);
  }

  try {
    if (await isRateLimited(redis, request, 'GET')) {
      metric('leaderboard.read', 1, { outcome: 'rate_limited' });
      return jsonResponse(request, { error: 'Too many requests' }, 429);
    }

    const reqUrl = new URL(request.url);
    const rawPlayerId = reqUrl.searchParams.get('playerId');
    const playerId = rawPlayerId && isValidPlayerId(rawPlayerId) ? rawPlayerId.toLowerCase() : null;

    const snapshot = await readSnapshot(redis, playerId);
    metric('leaderboard.read', 1, { outcome: 'success' });
    return jsonResponse(request, snapshot, 200);
  } catch {
    metric('leaderboard.read', 1, { outcome: 'error' });
    return jsonResponse(request, { error: 'Internal server error' }, 500);
  } finally {
    metric('leaderboard.duration_ms', Math.round(performance.now() - startedAt), { method: 'GET' });
  }
}

// Bound memory even for streamed requests with no Content-Length.
async function readBody(request: Request): Promise<string | null> {
  if (Number(request.headers.get('content-length')) > MAX_BODY_BYTES) return null;
  if (!request.body) return '';
  const reader = request.body.getReader();
  const bytes = new Uint8Array(MAX_BODY_BYTES);
  let length = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return new TextDecoder().decode(bytes.subarray(0, length));
      if (length + value.byteLength > MAX_BODY_BYTES) {
        void reader.cancel().catch(() => {});
        return null;
      }
      bytes.set(value, length);
      length += value.byteLength;
    }
  } finally {
    reader.releaseLock();
  }
}

export async function POST(request: Request): Promise<Response> {
  const startedAt = performance.now();
  const redis = getRedis();
  if (!redis) {
    metric('leaderboard.submit', 1, { outcome: 'unconfigured' });
    return jsonResponse(request, { error: 'Leaderboard storage is not configured' }, 503);
  }

  try {
    if (await isRateLimited(redis, request, 'POST')) {
      metric('leaderboard.submit', 1, { outcome: 'rate_limited' });
      return jsonResponse(request, { error: 'Too many requests' }, 429);
    }

    const rawText = await readBody(request);
    if (rawText === null) {
      metric('leaderboard.submit', 1, { outcome: 'payload_too_large' });
      return jsonResponse(request, { error: 'Payload too large' }, 413);
    }

    let parsedBody: unknown;
    try {
      parsedBody = JSON.parse(rawText);
    } catch {
      metric('leaderboard.submit', 1, { outcome: 'bad_json' });
      return jsonResponse(request, { error: 'Invalid JSON' }, 400);
    }

    const validated = validateSubmitBody(parsedBody);
    if (!validated.ok) {
      metric('leaderboard.submit', 1, { outcome: 'invalid' });
      return jsonResponse(request, { error: validated.error }, 400);
    }

    const result = await saveRecord(redis, validated.value);
    if (result === 'forbidden') {
      metric('leaderboard.submit', 1, { outcome: 'forbidden' });
      return jsonResponse(request, { error: 'Player token mismatch' }, 403);
    }
    const snapshot = await readSnapshot(redis, validated.value.playerId);
    if (result === 'ignored_zero') {
      metric('leaderboard.submit', 1, { outcome: 'ignored_zero' });
      return jsonResponse(request, { ...snapshot, accepted: false }, 200);
    }

    metric('leaderboard.submit', 1, { outcome: 'success' });
    return jsonResponse(request, { ...snapshot, accepted: true }, 200);
  } catch {
    metric('leaderboard.submit', 1, { outcome: 'error' });
    return jsonResponse(request, { error: 'Internal server error' }, 500);
  } finally {
    metric('leaderboard.duration_ms', Math.round(performance.now() - startedAt), { method: 'POST' });
  }
}
