import type { CatPalette, CelebrationBanner, LeaderboardEntry, ShapeDef } from '../types/game';

export const GRID_SIZE = 8;
export const ALL_CLEAR_BONUS = 360;
export const COMBO_GRACE_MOVES = 3;
export const MAX_BUBBLES = 150;
export const MAX_PLAYER_NAME_LENGTH = 18;
export const MAX_PLAUSIBLE_SCORE = 500000;
export const MAX_PLAUSIBLE_COMBO = 200;

export const DEFAULT_MUSIC_VOL = 0.55;
export const DEFAULT_SFX_VOL = 0.55;
export const DEFAULT_HAPTICS_ENABLED = true;
export const DEFAULT_HAPTICS_INTENSITY = 0.7;

export const STORAGE_KEYS = Object.freeze({
  BEST: 'kotikoty_best_v2',
  LEGACY_BEST: 'kotikoty_block_blast_best_v1',
  PLAYER_NAME: 'kotikoty_player_name_v1',
  LEADERBOARD: 'kotikoty_leaderboard_v2',
  LEGACY_LEADERBOARD: 'kotikoty_leaderboard_v1',
  MUSIC_VOL: 'kotikoty_music_vol_v1',
  SFX_VOL: 'kotikoty_sfx_vol_v1',
  HAPTICS_ENABLED: 'kotikoty_haptics_enabled_v1',
  HAPTICS_INTENSITY: 'kotikoty_haptics_intensity_v1',
  LEGACY_SOUND: 'kotikoty_block_blast_sound_v1',
});

export const ASSET_PATHS = Object.freeze({
  BGM: './assets/audio/bgm.mp3',
  PLACE_SFX: './assets/audio/place.wav',
});

export const CAT_PALETTES: readonly CatPalette[] = Object.freeze([
  { name: 'Серый кот', src: './assets/images/cats/cat-grey.png', particle: ['#D0D5E2', '#9EA4B8', '#F4C668', '#FFFFFF'] },
  { name: 'Рыжий кот', src: './assets/images/cats/cat-orange.png', particle: ['#FFD3A5', '#F4A25B', '#FFE8C2', '#FFFFFF'] },
  { name: 'Чёрный кот', src: './assets/images/cats/cat-black.png', particle: ['#8D88A8', '#524D6B', '#C9B8FF', '#F2D06B'] },
  { name: 'Голубой кот', src: './assets/images/cats/cat-blue.png', particle: ['#C3EAFF', '#76C1F0', '#96E8CF', '#FFFFFF'] },
  { name: 'Лавандовый кот', src: './assets/images/cats/cat-lavender.png', particle: ['#DFD0FF', '#B494F5', '#C2D8FF', '#FFFFFF'] },
]);

export const STARTER_LEADERBOARD: readonly LeaderboardEntry[] = Object.freeze([
  { name: 'Луна', score: 1450, maxCombo: 5, avatar: 4, seeded: true },
  { name: 'Зефир', score: 880, maxCombo: 4, avatar: 3, seeded: true },
  { name: 'Облачко', score: 520, maxCombo: 3, avatar: 0, seeded: true },
  { name: 'Персик', score: 280, maxCombo: 2, avatar: 1, seeded: true },
  { name: 'Мурка', score: 120, maxCombo: 1, avatar: 2, seeded: true },
]);

export const RANDOM_CAT_NAMES: readonly string[] = Object.freeze([
  'Мурзик', 'Пушок', 'Снежок', 'Барсик', 'Ириска', 'Клёпа',
  'Карамель', 'Пломбир', 'Тимоша', 'Алиса', 'Марсик', 'Бусинка',
  'Шустрик', 'Лапка', 'Кокос', 'Симба', 'Милка', 'Огонёк',
]);

export const SINGLE_CLEAR_WORDS: readonly string[] = Object.freeze(['Мяу!', 'Чисто!', 'Супер!', 'Отлично!']);

export const TOP_BANNERS: Readonly<Record<string, CelebrationBanner>> = Object.freeze({
  DOUBLE: { title: 'Круто!', kicker: 'Двойная линия', tier: '2' },
  TRIPLE: { title: 'Мяутильно!', kicker: 'Тройная линия', tier: '3' },
  MEGA: { title: 'Мяувосхитительно!', kicker: 'Мега-очистка', tier: 'mega' },
  ULTRA: { title: 'Абсолютный Мяу!', kicker: 'Ультра-очистка', tier: 'mega' },
  COMBO_2: { title: 'Мурр-классно!', kicker: 'Комбо ×2', tier: '2' },
  COMBO_3: { title: 'Круто!', kicker: 'Комбо ×3', tier: '2' },
  COMBO_4: { title: 'Мяутильно!', kicker: 'Комбо ×4', tier: '3' },
  COMBO_5: { title: 'Пушисто круто!', kicker: 'Комбо ×5', tier: '3' },
  COMBO_6: { title: 'Мяувосхитительно!', kicker: 'Комбо ×6', tier: 'mega' },
  ALL_CLEAR: { title: 'Идеальная очистка!', kicker: 'Всё поле чисто • +360', tier: 'mega' },
  NEW_RECORD: { title: 'Новый рекорд!', kicker: 'Корона твоя 👑', tier: 'record' },
});

// 37 authentic non-rotatable Block Blast shapes with progression thresholds
export const SHAPES: readonly ShapeDef[] = Object.freeze([
  // Singles & Dominoes
  { matrix: [[1]], weight: 4, minScore: 0 },
  { matrix: [[1, 1]], weight: 6, minScore: 0 },
  { matrix: [[1], [1]], weight: 6, minScore: 0 },
  // Trominoes
  { matrix: [[1, 1, 1]], weight: 6, minScore: 0 },
  { matrix: [[1], [1], [1]], weight: 6, minScore: 0 },
  { matrix: [[1, 1], [1, 0]], weight: 5, minScore: 0 },
  { matrix: [[1, 1], [0, 1]], weight: 5, minScore: 0 },
  { matrix: [[1, 0], [1, 1]], weight: 5, minScore: 0 },
  { matrix: [[0, 1], [1, 1]], weight: 5, minScore: 0 },
  // Squares & Rectangles
  { matrix: [[1, 1], [1, 1]], weight: 8, minScore: 0 },
  { matrix: [[1, 1, 1], [1, 1, 1]], weight: 3.4, minScore: 50 },
  { matrix: [[1, 1], [1, 1], [1, 1]], weight: 3.4, minScore: 50 },
  { matrix: [[1, 1, 1], [1, 1, 1], [1, 1, 1]], weight: 2.2, minScore: 0 },
  // Bars (4 & 5)
  { matrix: [[1, 1, 1, 1]], weight: 4.5, minScore: 0 },
  { matrix: [[1], [1], [1], [1]], weight: 4.5, minScore: 0 },
  { matrix: [[1, 1, 1, 1, 1]], weight: 2.8, minScore: 90 },
  { matrix: [[1], [1], [1], [1], [1]], weight: 2.8, minScore: 90 },
  // T-Tetrominoes
  { matrix: [[1, 1, 1], [0, 1, 0]], weight: 4, minScore: 0 },
  { matrix: [[0, 1, 0], [1, 1, 1]], weight: 4, minScore: 0 },
  { matrix: [[1, 0], [1, 1], [1, 0]], weight: 4, minScore: 0 },
  { matrix: [[0, 1], [1, 1], [0, 1]], weight: 4, minScore: 0 },
  // S / Z Tetrominoes
  { matrix: [[1, 1, 0], [0, 1, 1]], weight: 3.2, minScore: 0 },
  { matrix: [[0, 1, 1], [1, 1, 0]], weight: 3.2, minScore: 0 },
  { matrix: [[1, 0], [1, 1], [0, 1]], weight: 3.2, minScore: 0 },
  { matrix: [[0, 1], [1, 1], [1, 0]], weight: 3.2, minScore: 0 },
  // L / J Tetrominoes
  { matrix: [[1, 0], [1, 0], [1, 1]], weight: 3.2, minScore: 0 },
  { matrix: [[0, 1], [0, 1], [1, 1]], weight: 3.2, minScore: 0 },
  { matrix: [[1, 1], [1, 0], [1, 0]], weight: 3.2, minScore: 0 },
  { matrix: [[1, 1], [0, 1], [0, 1]], weight: 3.2, minScore: 0 },
  { matrix: [[1, 1, 1], [1, 0, 0]], weight: 3.2, minScore: 0 },
  { matrix: [[1, 1, 1], [0, 0, 1]], weight: 3.2, minScore: 0 },
  { matrix: [[1, 0, 0], [1, 1, 1]], weight: 3.2, minScore: 0 },
  { matrix: [[0, 0, 1], [1, 1, 1]], weight: 3.2, minScore: 0 },
  // Big 5-cell L-shapes (3x3 corner)
  { matrix: [[1, 0, 0], [1, 0, 0], [1, 1, 1]], weight: 2.1, minScore: 150 },
  { matrix: [[0, 0, 1], [0, 0, 1], [1, 1, 1]], weight: 2.1, minScore: 150 },
  { matrix: [[1, 1, 1], [1, 0, 0], [1, 0, 0]], weight: 2.1, minScore: 150 },
  { matrix: [[1, 1, 1], [0, 0, 1], [0, 0, 1]], weight: 2.1, minScore: 150 },
]);
