import { USER_RESET_EPOCH } from '../src/core/constants';
import { describe, expect, it } from 'vitest';
import {
  computeCompositeScore,
  hashSecret,
  isValidPlayerId,
  isValidPlayerToken,
  safeHashEquals,
  toPublicEntry,
  validateSubmitBody,
} from '../api/_leaderboardLogic';

const VALID_ID = '550e8400-e29b-41d4-a716-446655440000';
const VALID_TOKEN = 'a'.repeat(48);

describe('global leaderboard server validation logic', () => {
  it('rejects queued scores from previous clients before storing them', () => {
    const row = { playerId: VALID_ID, playerToken: VALID_TOKEN, name: 'Луна', avatar: 0, score: 300, maxCombo: 1 };
    for (const epoch of [undefined, '2026-12-20-1', null]) {
      expect(validateSubmitBody({ ...row, epoch })).toEqual({ ok: false, error: 'Client update required' });
    }
    expect(validateSubmitBody({ ...row, epoch: USER_RESET_EPOCH }).ok).toBe(true);
  });

  it('rejects invisible names while preserving joined emoji', () => {
    const entry = { epoch: USER_RESET_EPOCH, playerId: VALID_ID, playerToken: VALID_TOKEN, score: 1, maxCombo: 0, avatar: 0 };
    for (const name of [23, true, ['Луна'], {}, null, '\u200d', '\u2800', '\u3164', '\ufe0f', '\u0301']) {
      expect(validateSubmitBody({ ...entry, name }).ok).toBe(false);
    }
    const name = '🐈‍⬛';
    expect(validateSubmitBody({ ...entry, name })).toMatchObject({ ok: true, value: { name } });
  });

  it('validates UUID v4 player IDs and secret ownership tokens', () => {
    expect(isValidPlayerId(VALID_ID)).toBe(true);
    expect(isValidPlayerId('not-a-uuid')).toBe(false);
    expect(isValidPlayerId('550e8400-e29b-11d4-a716-446655440000')).toBe(false);

    expect(isValidPlayerToken(VALID_TOKEN)).toBe(true);
    expect(isValidPlayerToken('short')).toBe(false);
    expect(isValidPlayerToken('bad token with spaces '.repeat(3))).toBe(false);
  });

  it('validates completed levels and their offline timestamps', () => {
    const row = { epoch: USER_RESET_EPOCH, playerId: VALID_ID, playerToken: VALID_TOKEN, name: 'Луна', avatar: 0, score: 0, maxCombo: 0 };
    for (const level of [-1, 1.5, '2', null, 11]) expect(validateSubmitBody({ ...row, level }).ok).toBe(false);
    for (const completedAt of [null, 0, -1, 1.5, '123']) {
      expect(validateSubmitBody({ ...row, level: 2, completedAt }).ok).toBe(false);
    }
    expect(validateSubmitBody({ ...row, level: 10, completedAt: 10 }).ok).toBe(true);
  });

  it('orders scores with deterministic combo tie-breaking', () => {
    expect(computeCompositeScore(500, 1)).toBeGreaterThan(computeCompositeScore(499, 200));
    expect(computeCompositeScore(500, 4)).toBeGreaterThan(computeCompositeScore(500, 2));
  });

  it('hashes and compares secrets safely without leaking tokenHash', () => {
    const h1 = hashSecret(VALID_TOKEN);
    const h2 = hashSecret(VALID_TOKEN);
    const h3 = hashSecret('b'.repeat(48));
    expect(safeHashEquals(h1, h2)).toBe(true);
    expect(safeHashEquals(h1, h3)).toBe(false);
    expect(safeHashEquals(h1, 'short')).toBe(false);

    const pub = toPublicEntry({
      id: VALID_ID,
      tokenHash: h1,
      name: 'Тамерлан',
      score: 1200,
      maxCombo: 4,
      avatar: 2,
      updatedAt: '2026-12-20T14:00:00.000Z',
    });
    expect(pub).toEqual({
      id: VALID_ID,
      name: 'Тамерлан',
      score: 1200,
      maxCombo: 4,
      avatar: 2,
    });
    expect('tokenHash' in pub).toBe(false);
  });

  it('accepts valid payloads and rejects profane, XSS-empty, and out-of-range fields', () => {
    const ok = validateSubmitBody({
      epoch: USER_RESET_EPOCH, playerId: VALID_ID,
      playerToken: VALID_TOKEN,
      name: '  🐈‍⬛Мур123!  ',
      score: 1200,
      maxCombo: 5,
      avatar: 3,
    });
    expect(ok.ok).toBe(true);
    if (ok.ok) {
      expect(ok.value.name).toBe('🐈‍⬛Мур123!');
      expect(ok.value.playerId).toBe(VALID_ID.toLowerCase());
    }

    expect(
      validateSubmitBody({
        epoch: USER_RESET_EPOCH, playerId: VALID_ID,
        playerToken: VALID_TOKEN,
        name: 'х.у.й',
        score: 100,
        maxCombo: 1,
        avatar: 0,
      }),
    ).toEqual({ ok: false, error: 'Inappropriate player name' });

    expect(
      validateSubmitBody({
        epoch: USER_RESET_EPOCH, playerId: VALID_ID,
        playerToken: VALID_TOKEN,
        name: 'ClassicCat',
        score: 9999999,
        maxCombo: 1,
        avatar: 0,
      }).ok,
    ).toBe(false);

    expect(
      validateSubmitBody({
        epoch: USER_RESET_EPOCH, playerId: VALID_ID,
        playerToken: VALID_TOKEN,
        name: 'ClassicCat',
        score: 100,
        maxCombo: 999,
        avatar: 0,
      }).ok,
    ).toBe(false);

    expect(
      validateSubmitBody({
        epoch: USER_RESET_EPOCH, playerId: VALID_ID,
        playerToken: VALID_TOKEN,
        name: 'ClassicCat',
        score: 100,
        maxCombo: 1,
        avatar: 9,
      }).ok,
    ).toBe(false);
  });
});
