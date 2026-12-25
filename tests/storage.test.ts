import { loadPlayer } from '../src/platform/player';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as constants from '../src/core/constants';
import { STORAGE_KEYS } from '../src/core/constants';
import { wrapSignedPayload } from '../src/core/integrity';
import { createMatch } from '../src/core/match';
import {
  localRuns, localProgress,
  applyUserResetEpochIfNeeded,
  getLeaderboardEntry,
  getOrCreatePlayerCredentials,
  getPlayerRank,
  loadAudioSettings,
  loadBestScore,
  loadHapticsEnabled,
  loadLeaderboard,
  loadPlayerAvatar,
  loadPlayerName,
  saveBestScore,
  saveHapticsEnabled,
  saveMusicVolume,
  savePlayerAvatar,
  savePlayerName,
  saveSfxVolume,
  updatePlayerProfile,
  upsertPlayerScore,
} from '../src/platform/storage';

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
}

describe('real-only leaderboard storage & legacy migration', () => {
  let memStorage: Storage;

  beforeEach(() => {
    memStorage = createMemoryStorage();
    vi.stubGlobal('localStorage', memStorage);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('preserves the original completion time across reloads, replays and offline sync', () => {
    const progress = localProgress();
    progress.save(2);
    const time = progress.completedAt;
    expect(time).toBeGreaterThan(0);
    const restored = localProgress();
    restored.save(2);
    expect(restored.completedAt).toBe(time);
    expect(restored.value).toBe(2);
  });

  it('keeps guest records until the first profile is created', () => {
    const guest = loadPlayer();
    guest.record(200, 3);
    guest.record(12, 1);
    expect(guest.leaderboard).toEqual([]);
    const player = loadPlayer();
    player.edit('Луна', 1, 0);
    expect(loadPlayer()).toMatchObject({ name: 'Луна', best: 200, maxCombo: 3 });
    expect(memStorage.getItem(STORAGE_KEYS.GUEST_COMBO)).toBeNull();
  });

  it('persists extra runs separately and ignores damaged data without touching classic', () => {
    saveBestScore(72);
    const m = createMatch();
    m.reset('journey', 2);
    m.settle(m.place(0, 0, 0)!);
    const run = m.checkpoint()!;
    const slots = localRuns();
    slots.save('journey', 2, run);
    slots.save('classic', 0, run);
    expect(localRuns().load('journey', 2)).toEqual(run);
    expect(slots.load('classic', 0)).toBeNull();
    expect(slots.load('journey', 1)).toBeNull();
    const key = constants.storageKey('kotikoty_run_journey_2_v2');
    memStorage.setItem(key, memStorage.getItem(key)! + '!');
    expect(localRuns().load('journey', 2)).toBeNull();
    slots.save('journey', 2, null);
    expect(memStorage.getItem(key)).toBeNull();
    expect(loadBestScore()).toBe(72);
    expect(loadLeaderboard()).toEqual([]);
    vi.stubGlobal('localStorage', undefined);
    slots.save('journey', 2, run);
    expect(slots.load('journey', 2)).toEqual(run);
  });

  it.each([[400, 230], [230, 400]])('repairs interrupted best/row writes (%i, %i)', (best, row) => {
    savePlayerName('Кот');
    saveBestScore(best);
    upsertPlayerScore([], 'Кот', row, 3, 2);
    const player = loadPlayer();
    expect(player.best).toBe(400);
    expect(loadBestScore()).toBe(400);
    expect(getLeaderboardEntry(loadLeaderboard(), player.name)).toMatchObject({ score: 400, maxCombo: 3 });
  });

  it('does not expose any starter or seeded leaderboard constant', () => {
    expect('STARTER_LEADERBOARD' in constants).toBe(false);
  });

  it('starts empty on a brand-new install and round-trips signed empty array', () => {
    expect(loadLeaderboard()).toEqual([]);
    expect(memStorage.getItem(STORAGE_KEYS.LEADERBOARD)).toBeTruthy();
    expect(loadLeaderboard()).toEqual([]);
  });

  it('strips legacy seeded:true entries from signed v2 storage while keeping real players', () => {
    const legacyV2 = [
      { name: 'ФейкБот1', score: 1450, maxCombo: 5, avatar: 4, seeded: true },
      { name: 'ФейкБот2', score: 880, maxCombo: 4, avatar: 3, seeded: true },
      { name: 'Тамерлан', score: 420, maxCombo: 3, avatar: 1, seeded: false },
    ];
    memStorage.setItem(STORAGE_KEYS.LEADERBOARD, wrapSignedPayload(legacyV2));

    const migrated = loadLeaderboard();
    expect(migrated).toEqual([{ name: 'Тамерлан', score: 420, maxCombo: 3, avatar: 1 }]);
    expect('seeded' in migrated[0]).toBe(false);

    const rewritten = JSON.parse(memStorage.getItem(STORAGE_KEYS.LEADERBOARD)!) as {
      data: Array<Record<string, unknown>>;
    };
    expect(rewritten.data).toHaveLength(1);
    expect(rewritten.data[0].name).toBe('Тамерлан');
    expect('seeded' in rewritten.data[0]).toBe(false);
  });

  it('returns empty array when legacy signed v2 storage contained only seeded rows', () => {
    const onlySeeded = [
      { name: 'ФейкБот1', score: 1450, maxCombo: 5, avatar: 4, seeded: true },
      { name: 'ФейкБот2', score: 880, maxCombo: 4, avatar: 3, seeded: true },
    ];
    memStorage.setItem(STORAGE_KEYS.LEADERBOARD, wrapSignedPayload(onlySeeded));

    expect(loadLeaderboard()).toEqual([]);
  });

  it('migrates legacy unsigned v1 storage and strips seeded entries', () => {
    const legacyV1 = [
      { name: 'ФейкБот1', score: 500, maxCombo: 2, avatar: 0, seeded: true },
      { name: 'Алиса', score: 260, maxCombo: 2, avatar: 2 },
    ];
    memStorage.setItem(STORAGE_KEYS.LEGACY_LEADERBOARD, JSON.stringify(legacyV1));

    const migrated = loadLeaderboard();
    expect(migrated).toEqual([{ name: 'Алиса', score: 260, maxCombo: 2, avatar: 2 }]);
  });

  it('resets tampered signed leaderboard safely to empty list', () => {
    const tampered = wrapSignedPayload([{ name: 'Игрок', score: 100, maxCombo: 1, avatar: 0 }]);
    const parsed = JSON.parse(tampered);
    parsed.data[0].score = 99999;
    memStorage.setItem(STORAGE_KEYS.LEADERBOARD, JSON.stringify(parsed));

    expect(loadLeaderboard()).toEqual([]);
  });

  it('upserts and ranks real players accurately starting at #1', () => {
    let list = loadLeaderboard();
    list = upsertPlayerScore(list, 'Алиса', 300, 2).leaderboard;
    list = upsertPlayerScore(list, 'Мурзик', 520, 4).leaderboard;

    expect(list).toHaveLength(2);
    expect(getPlayerRank(list, 'Мурзик')).toBe(1);
    expect(getPlayerRank(list, 'Алиса')).toBe(2);
    expect(getLeaderboardEntry(list, 'алиса')?.score).toBe(300);
  });

  it('persists chosen avatar and updates existing leaderboard entry avatar', () => {
    expect(savePlayerAvatar(1)).toBe(1);
    expect(loadPlayerAvatar('Тамерлан')).toBe(1);
    expect(savePlayerAvatar(99)).toBe(4);
    expect(loadPlayerAvatar('Тамерлан')).toBe(4);

    let list = loadLeaderboard();
    list = upsertPlayerScore(list, 'Тамерлан', 300, 2, 1).leaderboard;
    expect(getLeaderboardEntry(list, 'Тамерлан')?.avatar).toBe(1);

    list = upsertPlayerScore(list, 'Тамерлан', 300, 2, 3).leaderboard;
    expect(getLeaderboardEntry(list, 'Тамерлан')?.avatar).toBe(3);
  });

  it('moves a renamed profile without losing its record, combo or identity after a restart', () => {
    const creds = getOrCreatePlayerCredentials();
    const list = upsertPlayerScore([], 'Снежок', 150, 3, 0).leaderboard;
    const result = updatePlayerProfile(list, 'Снежок', 'Пушок', 2, 150, 0);
    expect(result.bestScore).toBe(150);
    expect(loadBestScore()).toBe(150);
    expect(loadPlayerName()).toBe('Пушок');
    expect(loadPlayerAvatar()).toBe(2);
    expect(getOrCreatePlayerCredentials()).toEqual(creds);
    expect(loadLeaderboard()).toEqual([{ name: 'Пушок', score: 150, maxCombo: 3, avatar: 2 }]);
  });

  it('merges old aliases by name while retaining unrelated records and both maxima', () => {
    let list = upsertPlayerScore([], 'Алиса', 400, 1, 0).leaderboard;
    list = upsertPlayerScore(list, 'Рыжик', 150, 5, 1).leaderboard;
    list = upsertPlayerScore(list, 'Барсик', 200, 3, 2).leaderboard;
    const result = updatePlayerProfile(list, 'Рыжик', 'барсик', 4, 150, 2);
    expect(result.bestScore).toBe(200);
    expect(loadLeaderboard()).toEqual([
      { name: 'Алиса', score: 400, maxCombo: 1, avatar: 0 },
      { name: 'барсик', score: 200, maxCombo: 5, avatar: 4 },
    ]);
  });

  it('creates stable UUID v4 player credentials and clears profane stored names', () => {
    const creds1 = getOrCreatePlayerCredentials();
    const creds2 = getOrCreatePlayerCredentials();
    expect(creds1).toEqual(creds2);
    expect(creds1.playerId).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
    expect(creds1.playerToken.length).toBeGreaterThanOrEqual(32);

    savePlayerName('хуй');
    expect(loadPlayerName()).toBe('');
    savePlayerName('Классика');
    expect(loadPlayerName()).toBe('Классика');
  });

  it('resets every game setting, record and checkpoint once, leaving unrelated data alone', () => {
    savePlayerName('СтарыйКот');
    savePlayerAvatar(2);
    saveBestScore(999);
    const oldCreds = getOrCreatePlayerCredentials();
    upsertPlayerScore(loadLeaderboard(), 'СтарыйКот', 999, 4, 2);
    memStorage.setItem(STORAGE_KEYS.LEGACY_BEST, '777');
    memStorage.setItem(STORAGE_KEYS.LEGACY_LEADERBOARD, JSON.stringify([{ name: 'Old', score: 100, maxCombo: 1 }]));
    saveMusicVolume(0.4);
    saveSfxVolume(0.3);
    saveHapticsEnabled(false);

    memStorage.setItem('other_app', 'keep');
    for (const key of ['reset_epoch_v1', 'stage_v1', 'completed_9_v1', 'sprint_v1', 'shelves_v1',
      'run_sprint_0_v1', 'run_journey_9_v2', 'block_blast_sound_v1']) {
      memStorage.setItem('kotikoty_' + key, '9');
    }
    localProgress().save(3);
    expect(applyUserResetEpochIfNeeded()).toBe(true);
    expect(memStorage.length).toBe(2);
    expect(memStorage.getItem('other_app')).toBe('keep');
    expect(localProgress().value).toBe(0);
    expect(memStorage.getItem(STORAGE_KEYS.RESET_EPOCH)).toBe(constants.USER_RESET_EPOCH);
    expect(loadPlayerName()).toBe('');
    expect(memStorage.getItem(STORAGE_KEYS.PLAYER_AVATAR)).toBeNull();
    expect(memStorage.getItem(STORAGE_KEYS.PLAYER_ID)).toBeNull();
    expect(memStorage.getItem(STORAGE_KEYS.PLAYER_TOKEN)).toBeNull();
    expect(loadBestScore()).toBe(0);
    expect(memStorage.getItem(STORAGE_KEYS.LEGACY_BEST)).toBeNull();
    expect(memStorage.getItem(STORAGE_KEYS.LEGACY_LEADERBOARD)).toBeNull();
    expect(loadLeaderboard()).toEqual([]);
    expect(loadAudioSettings()).toEqual({ musicVol: 0.55, sfxVol: 0.55 });
    expect(loadHapticsEnabled()).toBe(true);
    saveMusicVolume(0.21);
    saveHapticsEnabled(false);
    localProgress().save(1);

    savePlayerName('НовыйКот');
    saveBestScore(120);
    const newCreds = getOrCreatePlayerCredentials();
    expect(newCreds.playerId).not.toBe(oldCreds.playerId);

    // Repeating with same epoch must NOT wipe newly created data
    expect(applyUserResetEpochIfNeeded()).toBe(false);
    memStorage.setItem('kotikoty_player_name_v1', 'СтарыйКот');
    memStorage.setItem('kotikoty_stage_v1', '9');
    memStorage.setItem('kotikoty_best_v2', wrapSignedPayload(999));
    expect(localProgress().value).toBe(1);
    expect(loadAudioSettings().musicVol).toBe(0.21);
    expect(loadHapticsEnabled()).toBe(false);
    expect(loadPlayerName()).toBe('НовыйКот');
    expect(loadBestScore()).toBe(120);
    expect(getOrCreatePlayerCredentials()).toEqual(newCreds);
  });
});
