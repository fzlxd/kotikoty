import type { AudioSettings, LeaderboardEntry } from '../types/game';
import type { Checkpoint, Mode } from '../core/match';
import {
  TILE_NAMES,
  DEFAULT_HAPTICS_ENABLED,
  DEFAULT_MUSIC_VOL,
  DEFAULT_SFX_VOL,
  STORAGE_KEYS,
  storageKey,
  USER_RESET_EPOCH,
} from '../core/constants';
import {
  isValidComboNumber,
  isValidScoreNumber,
  unwrapSignedPayload,
  wrapSignedPayload,
} from '../core/integrity';
import { MAX_PLAUSIBLE_COMBO, MAX_PLAUSIBLE_SCORE } from '../core/leaderboard';
import { sanitizePlayerName } from '../core/playerName';
import { containsProfanity } from '../core/profanity';

export { sanitizePlayerName };

export function clamp01(val: number): number {
  return Math.max(0, Math.min(1, Number.isFinite(val) ? val : 0));
}

function readStorageString(key: string, fallback = ''): string {
  try {
    const val = localStorage.getItem(key);
    return val === null ? fallback : val;
  } catch {
    return fallback;
  }
}

function writeStorageString(key: string, value: string | number): void {
  try {
    localStorage.setItem(key, String(value));
  } catch {
    // Ignore storage errors (private mode, quota)
  }
}

function removeStorageKey(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    // Ignore storage errors (private mode, quota)
  }
}

// Run before creating the player, settings, credentials or level state.
export function applyUserResetEpochIfNeeded(): boolean {
  try {
    if (localStorage.getItem(STORAGE_KEYS.RESET_EPOCH) === USER_RESET_EPOCH) return false;
    // Include dynamic checkpoints and retired modes, without clearing other apps on this origin.
    const keys = Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i));
    for (const key of keys) {
      if (key?.startsWith('kotikoty_')) localStorage.removeItem(key);
    }
    localStorage.setItem(STORAGE_KEYS.RESET_EPOCH, USER_RESET_EPOCH);
    return true;
  } catch {
    // No marker on failure. Retry on the next launch if storage becomes available.
    return false;
  }
}

function readStorageNumber(key: string, fallback: number): number {
  const raw = readStorageString(key, '');
  if (raw === '') return fallback;
  const val = Number(raw);
  return Number.isFinite(val) && val >= 0 ? val : fallback;
}

function readStorageBool(key: string, fallback: boolean): boolean {
  const val = readStorageString(key, '');
  if (val === '') return fallback;
  return val === 'true';
}

function isValidAvatarIndex(val: unknown): val is number {
  return typeof val === 'number' && Number.isInteger(val) && val >= 0 && val < TILE_NAMES.length;
}

function avatarForName(name: string): number {
  let hash = 0;
  const s = String(name || 'cat');
  for (let i = 0; i < s.length; i++) {
    hash = ((hash << 5) - hash + s.charCodeAt(i)) | 0;
  }
  return Math.abs(hash) % TILE_NAMES.length;
}

function isLegacySeededItem(item: unknown): boolean {
  return Boolean(item && typeof item === 'object' && (item as Record<string, unknown>).seeded === true);
}

function isRawLeaderboardItem(item: unknown): boolean {
  if (!item || typeof item !== 'object') return false;
  const rec = item as Record<string, unknown>;
  if (typeof rec.name !== 'string') return false;
  const cleanName = sanitizePlayerName(rec.name);
  const rawScore = Number(rec.score);
  const rawCombo = Number(rec.maxCombo) || 0;
  if (!cleanName) return false;
  return isValidScoreNumber(Math.round(rawScore)) && isValidComboNumber(Math.round(rawCombo));
}

function normalizeLeaderboardEntry(item: unknown): LeaderboardEntry | null {
  if (!isRawLeaderboardItem(item) || isLegacySeededItem(item)) return null;
  const rec = item as Record<string, unknown>;
  const cleanName = sanitizePlayerName(rec.name);
  const rawScore = Number(rec.score);
  const rawCombo = Number(rec.maxCombo) || 0;
  const avatarNum = typeof rec.avatar === 'number' ? rec.avatar : NaN;
  return {
    name: cleanName,
    score: Math.max(0, Math.min(MAX_PLAUSIBLE_SCORE, Math.round(rawScore))),
    maxCombo: Math.max(0, Math.min(MAX_PLAUSIBLE_COMBO, Math.round(rawCombo))),
    avatar: Number.isInteger(avatarNum) && avatarNum >= 0 && avatarNum < TILE_NAMES.length
      ? avatarNum
      : avatarForName(cleanName),
  };
}

function isValidStoredLeaderboardArray(data: unknown): data is unknown[] {
  if (!Array.isArray(data) || data.length > 200) return false;
  return data.every(isRawLeaderboardItem);
}

function sortLeaderboard(list: readonly LeaderboardEntry[]): LeaderboardEntry[] {
  return list.slice().sort((a, b) => b.score - a.score || b.maxCombo - a.maxCombo || a.name.localeCompare(b.name, 'ru'));
}

function saveLeaderboard(list: readonly LeaderboardEntry[]): LeaderboardEntry[] {
  const clean = sortLeaderboard(
    list.map(normalizeLeaderboardEntry).filter((item): item is LeaderboardEntry => item !== null),
  ).slice(0, 100);
  writeStorageString(STORAGE_KEYS.LEADERBOARD, wrapSignedPayload(clean));
  return clean;
}

export function loadLeaderboard(): LeaderboardEntry[] {
  const signedRaw = readStorageString(STORAGE_KEYS.LEADERBOARD, '');
  if (signedRaw) {
    const check = unwrapSignedPayload<unknown[]>(signedRaw, isValidStoredLeaderboardArray);
    if (check.ok && check.data) {
      const hadLegacySeededField = check.data.some((item) =>
        Boolean(item && typeof item === 'object' && 'seeded' in (item as Record<string, unknown>)),
      );
      const cleaned = sortLeaderboard(
        check.data.map(normalizeLeaderboardEntry).filter((item): item is LeaderboardEntry => item !== null),
      );
      if (hadLegacySeededField) {
        return saveLeaderboard(cleaned);
      }
      return cleaned;
    }
    // Tampered or malformed signed store -> reset safely to empty real-only list
    return saveLeaderboard([]);
  }

  // Graceful one-time migration from unsigned v1 key (also strips legacy seeded rows)
  const legacyRaw = readStorageString(STORAGE_KEYS.LEGACY_LEADERBOARD, '');
  if (legacyRaw) {
    try {
      const parsed: unknown = JSON.parse(legacyRaw);
      if (isValidStoredLeaderboardArray(parsed)) {
        const migrated = parsed
          .map(normalizeLeaderboardEntry)
          .filter((item): item is LeaderboardEntry => item !== null);
        return saveLeaderboard(migrated);
      }
    } catch {
      // Fall through to empty list
    }
  }

  return saveLeaderboard([]);
}

export function loadBestScore(): number {
  const signedRaw = readStorageString(STORAGE_KEYS.BEST, '');
  if (signedRaw) {
    const check = unwrapSignedPayload<number>(signedRaw, isValidScoreNumber);
    if (check.ok && check.data !== null) return check.data;
    saveBestScore(0);
    return 0;
  }
  const legacy = Math.round(readStorageNumber(STORAGE_KEYS.LEGACY_BEST, 0));
  const safe = isValidScoreNumber(legacy) ? legacy : 0;
  saveBestScore(safe);
  return safe;
}

export function saveBestScore(value: number): number {
  const safe = Math.max(0, Math.min(MAX_PLAUSIBLE_SCORE, Math.round(Number(value) || 0)));
  writeStorageString(STORAGE_KEYS.BEST, wrapSignedPayload(safe));
  return safe;
}

// A first profile may be created after playing as a guest, even in a later session.
export function loadGuestCombo() {
  return unwrapSignedPayload(readStorageString(STORAGE_KEYS.GUEST_COMBO), isValidComboNumber).data ?? 0;
}

export function saveGuestCombo(combo: number) {
  if (combo === 0) removeStorageKey(STORAGE_KEYS.GUEST_COMBO);
  else if (isValidComboNumber(combo)) writeStorageString(STORAGE_KEYS.GUEST_COMBO, wrapSignedPayload(combo));
}

export function loadPlayerName(): string {
  const clean = sanitizePlayerName(readStorageString(STORAGE_KEYS.PLAYER_NAME, ''));
  return containsProfanity(clean) ? '' : clean;
}

export function savePlayerName(name: string): string {
  const clean = sanitizePlayerName(name);
  if (clean) writeStorageString(STORAGE_KEYS.PLAYER_NAME, clean);
  return clean;
}

export function loadPlayerAvatar(fallbackName = ''): number {
  const raw = readStorageString(STORAGE_KEYS.PLAYER_AVATAR, '');
  if (raw !== '') {
    const parsed = Number(raw);
    if (isValidAvatarIndex(parsed)) return parsed;
  }
  return fallbackName ? avatarForName(fallbackName) : 4;
}

export function savePlayerAvatar(avatarIndex: number): number {
  const safe = isValidAvatarIndex(avatarIndex) ? avatarIndex : 4;
  writeStorageString(STORAGE_KEYS.PLAYER_AVATAR, safe);
  return safe;
}

const UUID_V4_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const PLAYER_TOKEN_RE = /^[A-Za-z0-9_-]{32,128}$/;

function generateUuidV4(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 16; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function generateSecretToken(): string {
  const bytes = new Uint8Array(24);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 24; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function getOrCreatePlayerCredentials(): { playerId: string; playerToken: string } {
  let playerId = readStorageString(STORAGE_KEYS.PLAYER_ID, '');
  if (!UUID_V4_RE.test(playerId)) {
    playerId = generateUuidV4();
    writeStorageString(STORAGE_KEYS.PLAYER_ID, playerId);
  }
  let playerToken = readStorageString(STORAGE_KEYS.PLAYER_TOKEN, '');
  if (!PLAYER_TOKEN_RE.test(playerToken)) {
    playerToken = generateSecretToken();
    writeStorageString(STORAGE_KEYS.PLAYER_TOKEN, playerToken);
  }
  return { playerId: playerId.toLowerCase(), playerToken };
}

export function getLeaderboardEntry(leaderboard: readonly LeaderboardEntry[], name: string): LeaderboardEntry | null {
  const key = sanitizePlayerName(name).toLowerCase();
  if (!key) return null;
  return leaderboard.find((item) => item.name.toLowerCase() === key) || null;
}

export function getPlayerRank(leaderboard: readonly LeaderboardEntry[], name: string): number | null {
  const key = sanitizePlayerName(name).toLowerCase();
  if (!key) return null;
  const sorted = sortLeaderboard(leaderboard);
  const idx = sorted.findIndex((item) => item.name.toLowerCase() === key);
  return idx === -1 ? null : idx + 1;
}

export function upsertPlayerScore(
  leaderboard: readonly LeaderboardEntry[],
  name: string,
  scoreVal: number,
  comboVal = 0,
  avatarIndex?: number,
): { leaderboard: LeaderboardEntry[]; entry: LeaderboardEntry | null } {
  const clean = sanitizePlayerName(name);
  if (!clean) return { leaderboard: leaderboard.slice(), entry: null };
  const safeScore = Math.max(0, Math.min(MAX_PLAUSIBLE_SCORE, Math.round(Number(scoreVal) || 0)));
  const safeCombo = Math.max(0, Math.min(MAX_PLAUSIBLE_COMBO, Math.round(Number(comboVal) || 0)));
  const key = clean.toLowerCase();
  const next = leaderboard.map((item) => ({ ...item }));
  let entry = next.find((item) => item.name.toLowerCase() === key);
  if (entry) {
    entry.name = clean;
    if (safeScore > entry.score) entry.score = safeScore;
    if (safeCombo > entry.maxCombo) entry.maxCombo = safeCombo;
    if (isValidAvatarIndex(avatarIndex)) entry.avatar = avatarIndex;
  } else {
    entry = {
      name: clean,
      score: safeScore,
      maxCombo: safeCombo,
      avatar: isValidAvatarIndex(avatarIndex) ? avatarIndex : avatarForName(clean),
    };
    next.push(entry);
  }
  const saved = saveLeaderboard(next);
  return { leaderboard: saved, entry: getLeaderboardEntry(saved, clean) };
}

// A profile edit keeps the same playerId. Move its local row, which is keyed by name.
export function updatePlayerProfile(
  leaderboard: readonly LeaderboardEntry[],
  previousName: string,
  name: string,
  avatar: number,
  bestScore: number,
  maxCombo: number,
): { leaderboard: LeaderboardEntry[]; bestScore: number } {
  const previous = getLeaderboardEntry(leaderboard, previousName);
  const playerName = savePlayerName(name);
  const playerAvatar = savePlayerAvatar(avatar);
  const score = Math.max(bestScore, previous?.score ?? 0);
  const combo = Math.max(maxCombo, previous?.maxCombo ?? 0);
  const result = upsertPlayerScore(
    leaderboard.filter((item) => item !== previous), playerName, score, combo, playerAvatar,
  );
  return { leaderboard: result.leaderboard, bestScore: saveBestScore(result.entry?.score ?? score) };
}

export function loadAudioSettings(): AudioSettings {
  const legacySoundEnabled = readStorageBool(STORAGE_KEYS.LEGACY_SOUND, true);
  const musicVol = clamp01(readStorageNumber(STORAGE_KEYS.MUSIC_VOL, legacySoundEnabled ? DEFAULT_MUSIC_VOL : 0));
  const sfxVol = clamp01(readStorageNumber(STORAGE_KEYS.SFX_VOL, legacySoundEnabled ? DEFAULT_SFX_VOL : 0));
  return { musicVol, sfxVol };
}

export function saveMusicVolume(vol: number): void {
  writeStorageString(STORAGE_KEYS.MUSIC_VOL, clamp01(vol).toFixed(2));
}

export function saveSfxVolume(vol: number): void {
  writeStorageString(STORAGE_KEYS.SFX_VOL, clamp01(vol).toFixed(2));
}

export function loadHapticsEnabled(): boolean {
  return readStorageBool(STORAGE_KEYS.HAPTICS_ENABLED, DEFAULT_HAPTICS_ENABLED);
}

export function saveHapticsEnabled(enabled: boolean): void {
  writeStorageString(STORAGE_KEYS.HAPTICS_ENABLED, String(Boolean(enabled)));
}

// Each level owns a separate slot. A classic run never crosses this boundary.
export function localRuns() {
  const session = new Map<string, Checkpoint | null>();
  return {
    load(mode: Mode, level: number) {
      if (mode === 'classic') return null;
      const key = storageKey(`kotikoty_run_${mode}_${level}_v2`);
      return session.has(key) ? session.get(key) : unwrapSignedPayload<Checkpoint>(readStorageString(key)).data;
    },
    save(mode: Mode, level: number, run: Checkpoint | null) {
      if (mode === 'classic') return;
      const key = storageKey(`kotikoty_run_${mode}_${level}_v2`);
      session.set(key, run);
      if (run) writeStorageString(key, wrapSignedPayload(run));
      else removeStorageKey(key);
    },
  };
}

// Keep completed stages even if persistence or the network is unavailable.
export function localProgress() {
  const name = storageKey('kotikoty_stage_v1');
  const stored = readStorageNumber(name, 0);
  let value = isValidScoreNumber(stored) ? stored : 0;
  // A separate, level-specific timestamp keeps the original numeric progress key readable.
  const key = (level: number) => storageKey('kotikoty_completed_' + level + '_v1');
  const time = readStorageNumber(key(value), 0);
  let completedAt = value && Number.isSafeInteger(time) && time > 0 ? time : undefined;
  return {
    get value() { return value; },
    get completedAt() { return completedAt; },
    save(next: number) {
      if (next === value) return;
      value = next;
      completedAt = next ? Date.now() : undefined;
      if (completedAt) writeStorageString(key(next), completedAt);
      writeStorageString(name, next);
    },
  };
}
