import {
  CAT_PALETTES,
  MAX_PLAUSIBLE_COMBO,
  MAX_PLAUSIBLE_SCORE,
  MAX_PLAYER_NAME_LENGTH,
  STARTER_LEADERBOARD,
  STORAGE_KEYS,
} from './constants.js';
import {
  isValidComboNumber,
  isValidScoreNumber,
  unwrapSignedPayload,
  wrapSignedPayload,
} from './integrity.js';

export function clamp01(val) {
  return Math.max(0, Math.min(1, Number.isFinite(val) ? val : 0));
}

export function readStorageString(key, fallback = '') {
  try {
    const val = localStorage.getItem(key);
    return val === null ? fallback : val;
  } catch {
    return fallback;
  }
}

export function writeStorageString(key, value) {
  try {
    localStorage.setItem(key, String(value));
  } catch {
    // Ignore storage errors (private mode, quota)
  }
}

export function readStorageNumber(key, fallback) {
  const raw = readStorageString(key, '');
  if (raw === '') return fallback;
  const val = Number(raw);
  return Number.isFinite(val) && val >= 0 ? val : fallback;
}

export function readStorageBool(key, fallback) {
  const val = readStorageString(key, '');
  if (val === '') return fallback;
  return val === 'true';
}

// Strips control chars, zero-width spoofing chars, and HTML/markup characters
export function sanitizePlayerName(raw) {
  return String(raw || '')
    .replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/g, '')
    .replace(/[<>"'`]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_PLAYER_NAME_LENGTH);
}

export function avatarForName(name) {
  let hash = 0;
  const s = String(name || 'cat');
  for (let i = 0; i < s.length; i++) {
    hash = ((hash << 5) - hash + s.charCodeAt(i)) | 0;
  }
  return Math.abs(hash) % CAT_PALETTES.length;
}

function normalizeLeaderboardEntry(item) {
  if (!item || typeof item !== 'object' || typeof item.name !== 'string') return null;
  const cleanName = sanitizePlayerName(item.name);
  const rawScore = Number(item.score);
  const rawCombo = Number(item.maxCombo) || 0;
  if (!cleanName) return null;
  if (!isValidScoreNumber(Math.round(rawScore)) || !isValidComboNumber(Math.round(rawCombo))) return null;
  return {
    name: cleanName,
    score: Math.max(0, Math.min(MAX_PLAUSIBLE_SCORE, Math.round(rawScore))),
    maxCombo: Math.max(0, Math.min(MAX_PLAUSIBLE_COMBO, Math.round(rawCombo))),
    avatar: Number.isInteger(item.avatar) && item.avatar >= 0 && item.avatar < CAT_PALETTES.length
      ? item.avatar
      : avatarForName(cleanName),
    seeded: Boolean(item.seeded),
  };
}

function isValidLeaderboardArray(data) {
  if (!Array.isArray(data) || data.length === 0 || data.length > 200) return false;
  return data.every((item) => normalizeLeaderboardEntry(item) !== null);
}

function sortLeaderboard(list) {
  return list.slice().sort((a, b) => b.score - a.score || b.maxCombo - a.maxCombo || a.name.localeCompare(b.name, 'ru'));
}

export function saveLeaderboard(list) {
  const clean = sortLeaderboard(list.map(normalizeLeaderboardEntry).filter(Boolean)).slice(0, 100);
  writeStorageString(STORAGE_KEYS.LEADERBOARD, wrapSignedPayload(clean));
  return clean;
}

export function loadLeaderboard() {
  const signedRaw = readStorageString(STORAGE_KEYS.LEADERBOARD, '');
  if (signedRaw) {
    const check = unwrapSignedPayload(signedRaw, isValidLeaderboardArray);
    if (check.ok) {
      return sortLeaderboard(check.data.map(normalizeLeaderboardEntry).filter(Boolean));
    }
    // Tampered or malformed signed store -> reset safely to starter rivals
    const fresh = STARTER_LEADERBOARD.map((item) => ({ ...item }));
    saveLeaderboard(fresh);
    return fresh;
  }

  // Graceful one-time migration from unsigned v1 key
  const legacyRaw = readStorageString(STORAGE_KEYS.LEGACY_LEADERBOARD, '');
  if (legacyRaw) {
    try {
      const parsed = JSON.parse(legacyRaw);
      if (isValidLeaderboardArray(parsed)) {
        const migrated = parsed.map(normalizeLeaderboardEntry).filter(Boolean);
        return saveLeaderboard(migrated);
      }
    } catch {
      // Fall through to starter seed
    }
  }

  const seeded = STARTER_LEADERBOARD.map((item) => ({ ...item }));
  saveLeaderboard(seeded);
  return seeded;
}

export function loadBestScore() {
  const signedRaw = readStorageString(STORAGE_KEYS.BEST, '');
  if (signedRaw) {
    const check = unwrapSignedPayload(signedRaw, (val) => isValidScoreNumber(val));
    if (check.ok) return check.data;
    saveBestScore(0);
    return 0;
  }
  const legacy = Math.round(readStorageNumber(STORAGE_KEYS.LEGACY_BEST, 0));
  const safe = isValidScoreNumber(legacy) ? legacy : 0;
  saveBestScore(safe);
  return safe;
}

export function saveBestScore(value) {
  const safe = Math.max(0, Math.min(MAX_PLAUSIBLE_SCORE, Math.round(Number(value) || 0)));
  writeStorageString(STORAGE_KEYS.BEST, wrapSignedPayload(safe));
  return safe;
}

export function loadPlayerName() {
  return sanitizePlayerName(readStorageString(STORAGE_KEYS.PLAYER_NAME, ''));
}

export function savePlayerName(name) {
  const clean = sanitizePlayerName(name);
  if (clean) writeStorageString(STORAGE_KEYS.PLAYER_NAME, clean);
  return clean;
}

export function getLeaderboardEntry(leaderboard, name) {
  const key = sanitizePlayerName(name).toLowerCase();
  if (!key) return null;
  return leaderboard.find((item) => !item.seeded && item.name.toLowerCase() === key) || null;
}

export function getPlayerRank(leaderboard, name) {
  const key = sanitizePlayerName(name).toLowerCase();
  if (!key) return null;
  const sorted = sortLeaderboard(leaderboard);
  const idx = sorted.findIndex((item) => !item.seeded && item.name.toLowerCase() === key);
  return idx === -1 ? null : idx + 1;
}

export function upsertPlayerScore(leaderboard, name, scoreVal, comboVal = 0) {
  const clean = sanitizePlayerName(name);
  if (!clean) return { leaderboard, entry: null };
  const safeScore = Math.max(0, Math.min(MAX_PLAUSIBLE_SCORE, Math.round(Number(scoreVal) || 0)));
  const safeCombo = Math.max(0, Math.min(MAX_PLAUSIBLE_COMBO, Math.round(Number(comboVal) || 0)));
  const key = clean.toLowerCase();
  const next = leaderboard.map((item) => ({ ...item }));
  let entry = next.find((item) => !item.seeded && item.name.toLowerCase() === key);
  if (entry) {
    entry.name = clean;
    if (safeScore > entry.score) entry.score = safeScore;
    if (safeCombo > entry.maxCombo) entry.maxCombo = safeCombo;
  } else {
    entry = {
      name: clean,
      score: safeScore,
      maxCombo: safeCombo,
      avatar: avatarForName(clean),
      seeded: false,
    };
    next.push(entry);
  }
  const saved = saveLeaderboard(next);
  return { leaderboard: saved, entry: getLeaderboardEntry(saved, clean) };
}

export function loadAudioSettings() {
  const legacySoundEnabled = readStorageBool(STORAGE_KEYS.LEGACY_SOUND, true);
  const musicVol = clamp01(readStorageNumber(STORAGE_KEYS.MUSIC_VOL, legacySoundEnabled ? 0.55 : 0));
  const sfxVol = clamp01(readStorageNumber(STORAGE_KEYS.SFX_VOL, legacySoundEnabled ? 0.85 : 0));
  return { musicVol, sfxVol };
}

export function saveMusicVolume(vol) {
  writeStorageString(STORAGE_KEYS.MUSIC_VOL, clamp01(vol).toFixed(2));
}

export function saveSfxVolume(vol) {
  writeStorageString(STORAGE_KEYS.SFX_VOL, clamp01(vol).toFixed(2));
}
