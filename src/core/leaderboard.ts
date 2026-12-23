// Shared by the browser, Capacitor and the Node API. Keep free of platform imports.
export const TOP_LIMIT = 10;
export const MAX_PLAUSIBLE_SCORE = 500_000;
export const MAX_PLAUSIBLE_COMBO = 200;
export const MAX_AVATAR_INDEX = 4;
export const PUBLIC_API_ORIGIN = 'https://kotikoty.vercel.app';

export interface LeaderboardSubmitInput {
  playerId: string;
  playerToken: string;
  name: string;
  level?: number;
  completedAt?: number;
  score: number;
  maxCombo: number;
  avatar: number;
}
