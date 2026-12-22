import { MAX_AVATAR_INDEX, PUBLIC_API_ORIGIN, TOP_LIMIT } from '../src/core/leaderboard.js';
import { Redis } from '@upstash/redis';
import { metric } from '@vercel/functions';
import {
  computeCompositeScore,
  hashSecret,
  isValidPlayerId,
  safeHashEquals,
  sanitizeLeaderboardName,
  toPublicEntry,
  validateSubmitBody,
  type PublicLeaderboardEntry,
  type StoredLeaderboardProfile,
} from './_leaderboardLogic.js';

const ZSET_KEY = 'kotikoty:lb:zset';
const PROFILES_KEY = 'kotikoty:lb:profiles';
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
  const count = await redis.incr(key);
  if (count === 1) {
    await redis.expire(key, RATE_WINDOW_SEC);
  }
  return count > limit;
}

function parseStoredProfile(raw: unknown): StoredLeaderboardProfile | null {
  if (!raw) return null;
  let obj: unknown = raw;
  if (typeof raw === 'string') {
    try {
      obj = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  if (!obj || typeof obj !== 'object') return null;
  const rec = obj as Record<string, unknown>;
  if (typeof rec.id !== 'string' || typeof rec.tokenHash !== 'string') return null;
  const cleanName = sanitizeLeaderboardName(rec.name);
  if (!cleanName) return null;
  const score = Number(rec.score);
  const maxCombo = Number(rec.maxCombo);
  const avatar = Number(rec.avatar);
  if (!Number.isFinite(score) || !Number.isFinite(maxCombo) || !Number.isFinite(avatar)) return null;
  return {
    id: rec.id,
    tokenHash: rec.tokenHash,
    name: cleanName,
    score: Math.max(0, Math.round(score)),
    maxCombo: Math.max(0, Math.round(maxCombo)),
    avatar: Math.max(0, Math.min(MAX_AVATAR_INDEX, Math.round(avatar))),
    updatedAt: typeof rec.updatedAt === 'string' ? rec.updatedAt : '',
  };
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
      .filter((p): p is StoredLeaderboardProfile => p !== null)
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
  } catch (err) {
    console.error('GET /api/leaderboard failed:', err);
    metric('leaderboard.read', 1, { outcome: 'error' });
    return jsonResponse(request, { error: 'Internal server error' }, 500);
  } finally {
    metric('leaderboard.duration_ms', Math.round(performance.now() - startedAt), { method: 'GET' });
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

    const rawText = await request.text();
    if (Buffer.byteLength(rawText, 'utf8') > MAX_BODY_BYTES) {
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

    const { playerId, playerToken, name, score, maxCombo, avatar } = validated.value;
    const tokenHash = hashSecret(playerToken);
    const existingRaw = await redis.hget<unknown>(PROFILES_KEY, playerId);
    const existing = parseStoredProfile(existingRaw);

    if (existing && !safeHashEquals(existing.tokenHash, tokenHash)) {
      metric('leaderboard.submit', 1, { outcome: 'forbidden' });
      return jsonResponse(request, { error: 'Player token mismatch' }, 403);
    }

    // Ignore brand-new 0-score profiles so the global Top-10 stays full of real played runs
    if (!existing && score === 0) {
      const snapshot = await readSnapshot(redis, playerId);
      metric('leaderboard.submit', 1, { outcome: 'ignored_zero' });
      return jsonResponse(request, { ...snapshot, accepted: false }, 200);
    }

    const nextProfile: StoredLeaderboardProfile = {
      id: playerId,
      tokenHash: existing ? existing.tokenHash : tokenHash,
      name,
      score: Math.max(existing?.score ?? 0, score),
      maxCombo: Math.max(existing?.maxCombo ?? 0, maxCombo),
      avatar,
      updatedAt: new Date().toISOString(),
    };

    const composite = computeCompositeScore(nextProfile.score, nextProfile.maxCombo);
    const pipe = redis.pipeline();
    pipe.hset(PROFILES_KEY, { [playerId]: JSON.stringify(nextProfile) });
    pipe.zadd(ZSET_KEY, { score: composite, member: playerId });
    await pipe.exec();

    const snapshot = await readSnapshot(redis, playerId);
    metric('leaderboard.submit', 1, { outcome: 'success' });
    return jsonResponse(request, { ...snapshot, accepted: true }, 200);
  } catch (err) {
    console.error('POST /api/leaderboard failed:', err);
    metric('leaderboard.submit', 1, { outcome: 'error' });
    return jsonResponse(request, { error: 'Internal server error' }, 500);
  } finally {
    metric('leaderboard.duration_ms', Math.round(performance.now() - startedAt), { method: 'POST' });
  }
}
