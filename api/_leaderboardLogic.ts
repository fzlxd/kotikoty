import { createHash, timingSafeEqual } from 'node:crypto';
import { containsProfanity } from '../src/core/profanity.js';

export const TOP_LIMIT = 10;
export const MAX_PLAUSIBLE_SCORE = 500_000;
export const MAX_PLAUSIBLE_COMBO = 200;
export const MAX_AVATAR_INDEX = 4;
export const MAX_PLAYER_NAME_LENGTH = 18;

const UUID_V4_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const PLAYER_TOKEN_RE = /^[A-Za-z0-9_-]{32,128}$/;

export interface StoredLeaderboardProfile {
  id: string;
  tokenHash: string;
  name: string;
  score: number;
  maxCombo: number;
  avatar: number;
  updatedAt: string;
}

export interface PublicLeaderboardEntry {
  id: string;
  name: string;
  score: number;
  maxCombo: number;
  avatar: number;
}

export interface LeaderboardSubmitInput {
  playerId: string;
  playerToken: string;
  name: string;
  score: number;
  maxCombo: number;
  avatar: number;
}

export type SubmitValidationResult =
  | { ok: true; value: LeaderboardSubmitInput }
  | { ok: false; error: string };

function splitGraphemes(text: string): string[] {
  const IntlWithSegmenter = Intl as typeof Intl & {
    Segmenter?: new (locales?: string, options?: { granularity: 'grapheme' }) => {
      segment(input: string): Iterable<{ segment: string }>;
    };
  };
  if (typeof IntlWithSegmenter.Segmenter === 'function') {
    const seg = new IntlWithSegmenter.Segmenter('ru', { granularity: 'grapheme' });
    return Array.from(seg.segment(text), (part) => part.segment);
  }
  return Array.from(text);
}

export function sanitizeLeaderboardName(raw: unknown): string {
  const cleaned = String(raw ?? '')
    .replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, '')
    .replace(/[\u0000-\u001f\u007f-\u009f]/g, '')
    .replace(/[\u202a-\u202e\u2066-\u2069]/g, '')
    .replace(/[\u200b\u200c\u200e\u200f\u2060-\u2065\ufeff]/g, '')
    .replace(/\p{Mn}{2,}/gu, '')
    .replace(/[<>"'`]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return splitGraphemes(cleaned).slice(0, MAX_PLAYER_NAME_LENGTH).join('').trim();
}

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
  if (!isValidPlayerId(rec.playerId)) {
    return { ok: false, error: 'Invalid playerId' };
  }
  if (!isValidPlayerToken(rec.playerToken)) {
    return { ok: false, error: 'Invalid playerToken' };
  }
  const name = sanitizeLeaderboardName(rec.name);
  if (!name) {
    return { ok: false, error: 'Invalid player name' };
  }
  if (containsProfanity(name)) {
    return { ok: false, error: 'Inappropriate player name' };
  }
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
      score,
      maxCombo,
      avatar,
    },
  };
}

export function toPublicEntry(stored: StoredLeaderboardProfile): PublicLeaderboardEntry {
  return {
    id: stored.id,
    name: stored.name,
    score: stored.score,
    maxCombo: stored.maxCombo,
    avatar: stored.avatar,
  };
}
