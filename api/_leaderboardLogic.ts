import { USER_RESET_EPOCH } from '../src/core/constants.js';
import { LEVEL_COUNT } from '../src/core/journey.js';
import {
  MAX_AVATAR_INDEX, MAX_PLAUSIBLE_COMBO, MAX_PLAUSIBLE_SCORE, type LeaderboardSubmitInput,
} from '../src/core/leaderboard.js';
import { createHash, timingSafeEqual } from 'node:crypto';
import { sanitizePlayerName as sanitizeLeaderboardName } from '../src/core/playerName.js';
import { containsProfanity } from '../src/core/profanity.js';

export { sanitizeLeaderboardName };

const UUID_V4_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const PLAYER_TOKEN_RE = /^[A-Za-z0-9_-]{32,128}$/;

export interface StoredLeaderboardProfile {
  id: string;
  tokenHash: string;
  name: string;
  level?: number;
  score: number;
  maxCombo: number;
  avatar: number;
  updatedAt: string;
}

export interface PublicLeaderboardEntry {
  id: string;
  name: string;
  level?: number;
  score: number;
  maxCombo: number;
  avatar: number;
}

type SubmitValidationResult =
  | { ok: true; value: LeaderboardSubmitInput }
  | { ok: false; error: string };

export function isValidPlayerId(val: unknown): val is string {
  return typeof val === 'string' && UUID_V4_RE.test(val);
}

export function isValidPlayerToken(val: unknown): val is string {
  return typeof val === 'string' && PLAYER_TOKEN_RE.test(val);
}

// Encodes (score, maxCombo) into one safe IEEE-754 integer for Redis ZSET sorting with deterministic combo tie-breaking
export function computeCompositeScore(score: number, maxCombo: number): number {
  const safeScore = Math.max(0, Math.min(MAX_PLAUSIBLE_SCORE, Math.round(score)));
  const safeCombo = Math.max(0, Math.min(MAX_PLAUSIBLE_COMBO, Math.round(maxCombo)));
  return safeScore * 1000 + safeCombo;
}

export function hashSecret(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

export function safeHashEquals(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

export function validateSubmitBody(raw: unknown): SubmitValidationResult {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, error: 'Invalid request body' };
  }
  const rec = raw as Record<string, unknown>;
  if (rec.epoch !== USER_RESET_EPOCH) {
    return { ok: false, error: 'Client update required' };
  }
  if (!isValidPlayerId(rec.playerId)) {
    return { ok: false, error: 'Invalid playerId' };
  }
  if (!isValidPlayerToken(rec.playerToken)) {
    return { ok: false, error: 'Invalid playerToken' };
  }
  const name = typeof rec.name === 'string' ? sanitizeLeaderboardName(rec.name) : '';
  if (!name) {
    return { ok: false, error: 'Invalid player name' };
  }
  if (containsProfanity(name)) {
    return { ok: false, error: 'Inappropriate player name' };
  }
  const level = rec.level === undefined ? 0 : rec.level;
  if (typeof level !== 'number' || !Number.isInteger(level) || level < 0 || level > LEVEL_COUNT) {
    return { ok: false, error: 'Invalid level' };
  }
  const completedAt = rec.completedAt;
  if (completedAt !== undefined && (typeof completedAt !== 'number' || !Number.isSafeInteger(completedAt)
    || completedAt <= 0 || !level)) return { ok: false, error: 'Invalid completion time' };
  const score = rec.score;
  if (typeof score !== 'number' || !Number.isInteger(score) || score < 0 || score > MAX_PLAUSIBLE_SCORE) {
    return { ok: false, error: 'Invalid score' };
  }
  const maxCombo = rec.maxCombo;
  if (
    typeof maxCombo !== 'number' ||
    !Number.isInteger(maxCombo) ||
    maxCombo < 0 ||
    maxCombo > MAX_PLAUSIBLE_COMBO
  ) {
    return { ok: false, error: 'Invalid maxCombo' };
  }
  const avatar = rec.avatar;
  if (typeof avatar !== 'number' || !Number.isInteger(avatar) || avatar < 0 || avatar > MAX_AVATAR_INDEX) {
    return { ok: false, error: 'Invalid avatar' };
  }

  return {
    ok: true,
    value: {
      playerId: rec.playerId.toLowerCase(),
      playerToken: rec.playerToken,
      name,
      level,
      completedAt,
      score,
      maxCombo,
      avatar,
    },
  };
}

export function toPublicEntry(stored: StoredLeaderboardProfile, journey = false): PublicLeaderboardEntry {
  return {
    id: stored.id,
    name: stored.name,
    ...(journey ? { level: stored.level } : {}),
    score: stored.score,
    maxCombo: stored.maxCombo,
    avatar: stored.avatar,
  };
}
