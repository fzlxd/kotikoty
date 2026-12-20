import { describe, expect, it } from 'vitest';
import { createRunLedger, isValidComboNumber, isValidScoreNumber, unwrapSignedPayload, wrapSignedPayload } from '../src/core/integrity';
import { sanitizePlayerName } from '../src/platform/storage';

describe('integrity & sanitization', () => {
  it('round-trips valid signed payloads and rejects tampered ones', () => {
    const payload = [{ name: 'Игрок', score: 1450, maxCombo: 5 }];
    const wrapped = wrapSignedPayload(payload);
    const ok = unwrapSignedPayload(wrapped);
    expect(ok.ok).toBe(true);
    expect(ok.data).toEqual(payload);

    const parsed = JSON.parse(wrapped);
    parsed.data[0].score = 99999;
    const tampered = unwrapSignedPayload(JSON.stringify(parsed));
    expect(tampered.ok).toBe(false);
    expect(tampered.tampered).toBe(true);
  });

  it('validates score and combo bounds', () => {
    expect(isValidScoreNumber(0)).toBe(true);
    expect(isValidScoreNumber(500000)).toBe(true);
    expect(isValidScoreNumber(500001)).toBe(false);
    expect(isValidScoreNumber(-5)).toBe(false);
    expect(isValidComboNumber(10)).toBe(true);
    expect(isValidComboNumber(201)).toBe(false);
  });

  it('tracks authoritative run ledger totals', () => {
    const ledger = createRunLedger();
    ledger.recordPlace(4);
    ledger.recordClear(2, 2);
    ledger.recordAllClear();
    expect(ledger.verifyScore(4 + 80 + 360)).toBe(true);
    expect(ledger.verifyScore(999)).toBe(false);
    expect(ledger.getStats().linesCleared).toBe(2);
    expect(ledger.getStats().maxCombo).toBe(2);
    expect(ledger.getStats().allClears).toBe(1);
    ledger.reset();
    expect(ledger.getStats().totalScore).toBe(0);
  });

  it('handles XSS, whitespace, control, bidi, and zero-width spoofing inputs', () => {
    expect(sanitizePlayerName('')).toBe('');
    expect(sanitizePlayerName('   \t\n  ')).toBe('');
    expect(sanitizePlayerName('Я')).toBe('Я');
    expect(sanitizePlayerName('<img src=x onerror=alert(1)>Мур')).toBe('img src=x onerror=');
    expect(sanitizePlayerName('  Мур\u200bзик\n\t  ')).toBe('Мурзик');
    expect(sanitizePlayerName('Кот\u202eотик')).toBe('Кототик');
    expect(sanitizePlayerName("'; DROP TABLE users;--")).toBe('; DROP TABLE users');
  });

  it('preserves emojis/ZWJ clusters without splitting surrogate pairs and strips Zalgo/lone surrogates', () => {
    const manyCats = '🐱'.repeat(25);
    const cleanedCats = sanitizePlayerName(manyCats);
    expect(Array.from(cleanedCats)).toHaveLength(18);
    expect(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(cleanedCats)).toBe(false);

    expect(sanitizePlayerName('🐈‍⬛Мур123!')).toBe('🐈‍⬛Мур123!');
    expect(sanitizePlayerName('К\u0300\u0301\u0302\u0303от')).toBe('Кот');
    expect(sanitizePlayerName('Кот\uD83Dик')).toBe('Котик');
    expect(sanitizePlayerName('А'.repeat(40))).toHaveLength(18);
    expect(sanitizePlayerName('⌬★∞12345')).toBe('⌬★∞12345');
  });
});
