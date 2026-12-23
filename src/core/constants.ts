import type { ShapeDef } from '../types/game';

export const GRID_SIZE = 8;
export const ALL_CLEAR_BONUS = 360;
export const COMBO_GRACE_MOVES = 3;

export const DEFAULT_MUSIC_VOL = 0.55;
export const DEFAULT_SFX_VOL = 0.55;
export const DEFAULT_HAPTICS_ENABLED = true;

export const USER_RESET_EPOCH = '2026-12-20-1';

export const STORAGE_KEYS = Object.freeze({
  BEST: 'kotikoty_best_v2',
  GUEST_COMBO: 'kotikoty_guest_combo_v1',
  LEGACY_BEST: 'kotikoty_block_blast_best_v1',
  PLAYER_NAME: 'kotikoty_player_name_v1',
  PLAYER_AVATAR: 'kotikoty_player_avatar_v1',
  PLAYER_ID: 'kotikoty_player_id_v1',
  PLAYER_TOKEN: 'kotikoty_player_token_v1',
  RESET_EPOCH: 'kotikoty_reset_epoch_v1',
  LEADERBOARD: 'kotikoty_leaderboard_v2',
  LEGACY_LEADERBOARD: 'kotikoty_leaderboard_v1',
  MUSIC_VOL: 'kotikoty_music_vol_v1',
  SFX_VOL: 'kotikoty_sfx_vol_v1',
  HAPTICS_ENABLED: 'kotikoty_haptics_enabled_v1',
  LEGACY_SOUND: 'kotikoty_block_blast_sound_v1',
});

export const ASSET_PATHS = Object.freeze({
  BGM: './assets/audio/bgm.mp3',
  PLACE_SFX: './assets/audio/place.wav',
});

export const TILE_NAMES = ['Круг', 'Треугольник', 'Квадрат', 'Ромб', 'Звезда'] as const;

export const RANDOM_CAT_NAMES: readonly string[] = Object.freeze([
  'Мурзик', 'Пушок', 'Снежок', 'Барсик', 'Ириска', 'Клёпа',
  'Карамель', 'Пломбир', 'Тимоша', 'Алиса', 'Марсик', 'Бусинка',
  'Шустрик', 'Лапка', 'Кокос', 'Симба', 'Милка', 'Огонёк',
]);

// Fixed orientations, unlocked by score
export const SHAPES: readonly ShapeDef[] = Object.freeze([
  // Singles & Dominoes
  { matrix: [[1]], weight: 4, minScore: 0 },
  { matrix: [[1, 1]], weight: 6, minScore: 0 },
  { matrix: [[1], [1]], weight: 6, minScore: 0 },
  { matrix: [[1, 0], [0, 1]], weight: 2, minScore: 90 },
  { matrix: [[0, 1], [1, 0]], weight: 2, minScore: 90 },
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
