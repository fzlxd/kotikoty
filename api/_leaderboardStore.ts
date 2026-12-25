import { USER_RESET_EPOCH } from '../src/core/constants.js';
import { LEVEL_COUNT } from '../src/core/journey.js';
import type { Redis } from '@upstash/redis';
import { TOP_LIMIT, MAX_AVATAR_INDEX, MAX_PLAUSIBLE_SCORE, MAX_PLAUSIBLE_COMBO, type LeaderboardSubmitInput } from '../src/core/leaderboard.js';
import {
  toPublicEntry, type PublicLeaderboardEntry, computeCompositeScore, hashSecret, isValidPlayerId, safeHashEquals, sanitizeLeaderboardName, type StoredLeaderboardProfile,
} from './_leaderboardLogic.js';

// Separate the live boards from in-flight writes to older deployments.
const prefix = 'kotikoty:lb:' + USER_RESET_EPOCH + ':';
export const ZSET_KEY = prefix + 'zset';
export const LEVELS_KEY = prefix + 'levels';
// The high digits select a level, the low 13 hold the completion time in milliseconds.
const LEVEL_STRIDE = 10_000_000_000_000;
export const PROFILES_KEY = prefix + 'profiles';

export function parseStoredProfile(raw: unknown): StoredLeaderboardProfile | null {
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
  if (!isValidPlayerId(rec.id) || typeof rec.tokenHash !== 'string' || !/^[0-9a-f]{64}$/.test(rec.tokenHash)) return null;
  const cleanName = typeof rec.name === 'string' ? sanitizeLeaderboardName(rec.name) : '';
  if (!cleanName) return null;
  const { score, maxCombo, avatar, level = 0 } = rec;
  if (typeof level !== 'number' || !Number.isInteger(level) || level < 0 || level > LEVEL_COUNT) return null;
  if (typeof score !== 'number' || !Number.isInteger(score) || score < 0 || (!score && !level) || score > MAX_PLAUSIBLE_SCORE) return null;
  if (typeof maxCombo !== 'number' || !Number.isInteger(maxCombo) || maxCombo < 0 || maxCombo > MAX_PLAUSIBLE_COMBO) return null;
  if (typeof avatar !== 'number' || !Number.isInteger(avatar) || avatar < 0 || avatar > MAX_AVATAR_INDEX) return null;
  return {
    id: rec.id,
    tokenHash: rec.tokenHash,
    name: cleanName,
    score, maxCombo, avatar, level,
    updatedAt: typeof rec.updatedAt === 'string' ? rec.updatedAt : '',
  };
}

// Only replace the exact profile whose ownership and maxima we just checked.
// Return the raw current value on conflict, preserving whitespace and field order.
// All player data is passed as arguments, never interpolated into the script.
const COMMIT_RECORD = `
local current = redis.call('HGET', KEYS[1], ARGV[1])
if current and (ARGV[2] == '' or current ~= ARGV[2]) then
  return 'changed:' .. current
end
if not current and ARGV[2] ~= '' then return 'missing' end
if not current and ARGV[4] == '0' and ARGV[6] == '0' then return 'ignored_zero' end
if ARGV[6] ~= '0' then
  redis.call('ZADD', KEYS[3], ARGV[6], ARGV[1])
end
if ARGV[4] ~= '0' then redis.call('ZADD', KEYS[2], ARGV[3], ARGV[1]) end
redis.call('HSET', KEYS[1], ARGV[1], ARGV[5])
return 'saved'
`;

type Result = 'saved' | 'ignored_zero' | 'forbidden';

export async function saveRecord(redis: Redis, input: LeaderboardSubmitInput): Promise<Result> {
  const { playerId, playerToken, name, score, maxCombo, avatar } = input;
  const tokenHash = hashSecret(playerToken);
  const commit = redis.createScript<string>(COMMIT_RECORD);
  let expected = '';

  for (let attempt = 0; attempt < 5; attempt++) {
    const existing = parseStoredProfile(expected);
    if (expected && (!existing || existing.id !== playerId)) throw new Error('Invalid stored profile');
    if (existing && !safeHashEquals(existing.tokenHash, tokenHash)) return 'forbidden';

    const next: StoredLeaderboardProfile = {
      id: playerId, tokenHash, name, avatar,
      level: Math.max(existing?.level ?? 0, input.level ?? 0),
      score: Math.max(existing?.score ?? 0, score),
      maxCombo: Math.max(existing?.maxCombo ?? 0, maxCombo),
      updatedAt: new Date().toISOString(),
    };
    const composite = computeCompositeScore(next.score, next.maxCombo);
    // Only a new highest completed stage wins a later position. Retries and renames are stable.
    const level = input.level ?? 0;
    const time = Math.min(input.completedAt ?? Date.now(), Date.now(), LEVEL_STRIDE - 1);
    const order = level > (existing?.level ?? 0) ? level * LEVEL_STRIDE + time : 0;
    const result = await commit.exec([PROFILES_KEY, ZSET_KEY, LEVELS_KEY], [
      playerId, expected, String(composite), String(next.score), JSON.stringify(next), String(order),
    ]);
    if (result === 'saved' || result === 'ignored_zero') return result;
    if (!result.startsWith('changed:')) throw new Error('Profile changed during update');
    expected = result.slice('changed:'.length);
    if (!expected) throw new Error('Empty stored profile');
  }
  throw new Error('Concurrent leaderboard updates');
}

interface SnapshotPayload {
  top: PublicLeaderboardEntry[];
  playerRank: number | null;
  playerEntry: PublicLeaderboardEntry | null;
  totalPlayers: number;
}

export async function readSnapshot(redis: Redis, playerId: string | null, journey = false): Promise<SnapshotPayload> {
  const key = journey ? LEVELS_KEY : ZSET_KEY;
  const [topIdsRaw, totalPlayers] = await Promise.all([
    redis.zrange<string[]>(key, 0, TOP_LIMIT - 1, { rev: true }),
    redis.zcard(key),
  ]);
  const topIds = Array.isArray(topIdsRaw) ? topIdsRaw.filter((id): id is string => typeof id === 'string') : [];

  let top: PublicLeaderboardEntry[] = [];
  if (topIds.length > 0) {
    const profileMap = await redis.hmget<Record<string, unknown>>(PROFILES_KEY, ...topIds);
    top = topIds
      .map((id) => parseStoredProfile(profileMap ? profileMap[id] : null))
      .filter((profile) => profile !== null)
      .map(profile => toPublicEntry(profile, journey));
  }

  let playerRank: number | null = null;
  let playerEntry: PublicLeaderboardEntry | null = null;
  if (playerId) {
    const [rankZeroBased, rawProfile] = await Promise.all([
      redis.zrevrank(key, playerId),
      redis.hget<unknown>(PROFILES_KEY, playerId),
    ]);
    const parsed = parseStoredProfile(rawProfile);
    if (typeof rankZeroBased === 'number' && parsed) {
      playerRank = journey
        ? 1 + await redis.zcount(key, ((parsed.level ?? 0) + 1) * LEVEL_STRIDE, '+inf')
        : rankZeroBased + 1;
      playerEntry = toPublicEntry(parsed, journey);
    }
  }

  return {
    top,
    playerRank,
    playerEntry,
    totalPlayers: typeof totalPlayers === 'number' ? totalPlayers : top.length,
  };
}
