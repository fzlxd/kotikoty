import type { GlobalLeaderboardResponse, LeaderboardEntry } from '../types/game';
import { CAT_PALETTES, MAX_PLAUSIBLE_COMBO, MAX_PLAUSIBLE_SCORE, PUBLIC_API_ORIGIN } from '../core/constants';
import { sanitizePlayerName } from './storage';

const REQUEST_TIMEOUT_MS = 6000;

export interface SubmitGlobalScoreInput {
  playerId: string;
  playerToken: string;
  name: string;
  score: number;
  maxCombo: number;
  avatar: number;
}

export function resolveLeaderboardApiUrl(isNative: boolean): string {
  return isNative ? `${PUBLIC_API_ORIGIN}/api/leaderboard` : '/api/leaderboard';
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
    score: Math.max(0, Math.min(MAX_PLAUSIBLE_SCORE, Math.round(score))),
    maxCombo: Math.max(0, Math.min(MAX_PLAUSIBLE_COMBO, Math.round(maxCombo))),
    avatar: Math.max(0, Math.min(CAT_PALETTES.length - 1, Math.round(avatar))),
  };
}

function parseGlobalResponse(data: unknown): GlobalLeaderboardResponse | null {
  if (!data || typeof data !== 'object') return null;
  const rec = data as Record<string, unknown>;
  if (!Array.isArray(rec.top)) return null;
  const top = rec.top
    .map(normalizeRemoteEntry)
    .filter((entry): entry is LeaderboardEntry => entry !== null)
    .slice(0, 10);
  const playerEntry = normalizeRemoteEntry(rec.playerEntry);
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
): Promise<GlobalLeaderboardResponse | null> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const baseUrl = resolveLeaderboardApiUrl(isNative);
    const url = playerId ? `${baseUrl}?playerId=${encodeURIComponent(playerId)}` : baseUrl;
    const res = await fetch(url, {
      method: 'GET',
      cache: 'no-store',
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const data: unknown = await res.json();
    return parseGlobalResponse(data);
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

export async function submitGlobalScore(
  input: SubmitGlobalScoreInput,
  isNative: boolean,
): Promise<GlobalLeaderboardResponse | null> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const res = await fetch(resolveLeaderboardApiUrl(isNative), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      cache: 'no-store',
      body: JSON.stringify(input),
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const data: unknown = await res.json();
    return parseGlobalResponse(data);
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}
