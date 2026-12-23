import type { RunStats } from '../types/game';
import { MAX_PLAUSIBLE_COMBO, MAX_PLAUSIBLE_SCORE } from './leaderboard';
import { calculateMoveScoring } from './rules';

const INTEGRITY_SALT = 'kotikoty::v2::cat-paw-seal';
const ENVELOPE_VERSION = 2;

interface UnwrapResult<T> {
  ok: boolean;
  data: T | null;
  tampered?: boolean;
}

interface RunLedger {
  reset(saved?: RunStats): void;
  recordPlace(count: number): number;
  recordClear(lines: number, comboLevel: number): number;
  recordAllClear(): number;
  verifyScore(candidateScore: number): boolean;
  getStats(): RunStats;
}

function canonicalize(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalize).join(',')}]`;
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalize(record[k])}`).join(',')}}`;
}

// Lightweight salted dual-lane checksum to detect casual localStorage tampering
function computeIntegritySig(data: unknown): string {
  const input = `${INTEGRITY_SALT}|${canonicalize(data)}`;
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + ((i * 31) & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  const p1 = (h1 >>> 0).toString(16).padStart(8, '0');
  const p2 = (h2 >>> 0).toString(16).padStart(8, '0');
  return `${p1}${p2}`;
}

export function wrapSignedPayload<T>(data: T): string {
  return JSON.stringify({
    v: ENVELOPE_VERSION,
    data,
    sig: computeIntegritySig(data),
  });
}

export function unwrapSignedPayload<T>(
  raw: string,
  validator: ((data: unknown) => data is T) | null = null,
): UnwrapResult<T> {
  if (typeof raw !== 'string' || !raw) return { ok: false, data: null };
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return { ok: false, data: null };
    const env = parsed as Record<string, unknown>;
    if (env.v !== ENVELOPE_VERSION || typeof env.sig !== 'string' || !('data' in env)) {
      return { ok: false, data: null };
    }
    const expected = computeIntegritySig(env.data);
    if (env.sig !== expected) return { ok: false, data: null, tampered: true };
    if (validator && !validator(env.data)) return { ok: false, data: null, tampered: true };
    return { ok: true, data: env.data as T };
  } catch {
    return { ok: false, data: null };
  }
}

export function isValidScoreNumber(val: unknown): val is number {
  return typeof val === 'number' && Number.isInteger(val) && val >= 0 && val <= MAX_PLAUSIBLE_SCORE;
}

export function isValidComboNumber(val: unknown): val is number {
  return typeof val === 'number' && Number.isInteger(val) && val >= 0 && val <= MAX_PLAUSIBLE_COMBO;
}

// Authoritative in-memory run ledger preventing accidental score drift
export function createRunLedger(): RunLedger {
  let placedCells = 0;
  let linesCleared = 0;
  let maxCombo = 0;
  let allClears = 0;
  let totalScore = 0;

  return {
    reset(saved) {
      placedCells = saved?.placedCells ?? 0;
      linesCleared = saved?.linesCleared ?? 0;
      maxCombo = saved?.maxCombo ?? 0;
      allClears = saved?.allClears ?? 0;
      totalScore = saved?.totalScore ?? 0;
    },
    recordPlace(count: number) {
      const { placedPoints } = calculateMoveScoring({ placedCount: count, linesCleared: 0, combo: 0 });
      placedCells += placedPoints;
      totalScore += placedPoints;
      return placedPoints;
    },
    recordClear(lines: number, comboLevel: number) {
      const safeLines = Math.max(0, Math.round(lines));
      const safeCombo = Math.max(1, Math.round(comboLevel));
      const { lineBonus } = calculateMoveScoring({ placedCount: 0, linesCleared: safeLines, combo: safeCombo });
      linesCleared += safeLines;
      if (safeCombo > maxCombo) maxCombo = safeCombo;
      totalScore += lineBonus;
      return lineBonus;
    },
    recordAllClear() {
      const { allClearBonus } = calculateMoveScoring({ placedCount: 0, linesCleared: 0, combo: 0, isAllClear: true });
      allClears += 1;
      totalScore += allClearBonus;
      return allClearBonus;
    },
    verifyScore(candidateScore: number) {
      return Number.isInteger(candidateScore) && candidateScore === totalScore && isValidScoreNumber(totalScore);
    },
    getStats() {
      return {
        placedCells,
        linesCleared,
        maxCombo,
        allClears,
        totalScore,
      };
    },
  };
}
