import { USER_RESET_EPOCH } from '../core/constants';
import type { Mode } from '../core/match';
import { LEVEL_COUNT } from '../core/journey';
import type { GlobalLeaderboardResponse, LeaderboardEntry } from '../types/game';
import {
  MAX_AVATAR_INDEX, MAX_PLAUSIBLE_COMBO, MAX_PLAUSIBLE_SCORE, PUBLIC_API_ORIGIN, TOP_LIMIT,
  type LeaderboardSubmitInput,
} from '../core/leaderboard';
import { sanitizePlayerName } from './storage';

const REQUEST_TIMEOUT_MS = 6000;

function resolveLeaderboardApiUrl(isNative: boolean, mode: Mode, playerId?: string): string {
  const params = new URLSearchParams({ mode });
  if (playerId) params.set('playerId', playerId);
  return (isNative ? PUBLIC_API_ORIGIN : '') + '/api/leaderboard?' + params;
}

function normalizeRemoteEntry(raw: unknown): LeaderboardEntry | null {
  if (!raw || typeof raw !== 'object') return null;
  const rec = raw as Record<string, unknown>;
  const cleanName = sanitizePlayerName(rec.name);
  const score = Number(rec.score);
  const maxCombo = Number(rec.maxCombo);
  const avatar = Number(rec.avatar);
  if (!cleanName || !Number.isFinite(score) || !Number.isFinite(maxCombo) || !Number.isFinite(avatar)) {
    return null;
  }
  return {
    id: typeof rec.id === 'string' ? rec.id : undefined,
    name: cleanName,
    level: typeof rec.level === 'number' && Number.isInteger(rec.level) && rec.level > 0 && rec.level <= LEVEL_COUNT
      ? rec.level : undefined,
    score: Math.max(0, Math.min(MAX_PLAUSIBLE_SCORE, Math.round(score))),
    maxCombo: Math.max(0, Math.min(MAX_PLAUSIBLE_COMBO, Math.round(maxCombo))),
    avatar: Math.max(0, Math.min(MAX_AVATAR_INDEX, Math.round(avatar))),
  };
}

function parseGlobalResponse(data: unknown, mode: Mode): GlobalLeaderboardResponse | null {
  if (!data || typeof data !== 'object') return null;
  const rec = data as Record<string, unknown>;
  if (!Array.isArray(rec.top)) return null;
  const top = rec.top
    .map(normalizeRemoteEntry)
    .filter((entry): entry is LeaderboardEntry => entry !== null)
    .slice(0, TOP_LIMIT);
  const playerEntry = normalizeRemoteEntry(rec.playerEntry);
  if (mode === 'journey' && (top.some(entry => !entry.level) || (playerEntry && !playerEntry.level))) return null;
  const playerRank = typeof rec.playerRank === 'number' && Number.isInteger(rec.playerRank) && rec.playerRank > 0
    ? rec.playerRank
    : null;
  const totalPlayers = typeof rec.totalPlayers === 'number' && Number.isFinite(rec.totalPlayers) && rec.totalPlayers >= 0
    ? Math.round(rec.totalPlayers)
    : top.length;
  return { top, playerRank, playerEntry, totalPlayers };
}

export async function fetchGlobalLeaderboard(
  playerId: string,
  isNative: boolean,
  mode: Mode,
): Promise<GlobalLeaderboardResponse | null> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const url = resolveLeaderboardApiUrl(isNative, mode, playerId);
    const res = await fetch(url, {
      method: 'GET',
      cache: 'no-store',
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const data: unknown = await res.json();
    return parseGlobalResponse(data, mode);
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

export async function submitGlobalScore(
  input: LeaderboardSubmitInput,
  isNative: boolean,
  mode: Mode,
): Promise<GlobalLeaderboardResponse | null> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const res = await fetch(resolveLeaderboardApiUrl(isNative, mode), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      cache: 'no-store',
      body: JSON.stringify({ ...input, epoch: USER_RESET_EPOCH }),
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const data: unknown = await res.json();
    return parseGlobalResponse(data, mode);
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}
