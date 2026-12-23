type CellValue = number | null;
export type Grid = CellValue[][];
export type ShapeMatrix = ReadonlyArray<ReadonlyArray<number>>;

export interface ShapeDef {
  readonly matrix: ShapeMatrix;
  readonly weight: number;
  readonly minScore: number;
}

export interface TrayPiece {
  id: number;
  matrix: ShapeMatrix;
  color: number;
  rows: number;
  cols: number;
}

export interface GridCoord {
  r: number;
  c: number;
}

export interface FullLines {
  rows: number[];
  cols: number[];
}

export interface ClearGroup {
  cells: GridCoord[];
  centerR: number;
  centerC: number;
}

export interface MoveScoring {
  placedPoints: number;
  lineBonus: number;
  allClearBonus: number;
  totalDelta: number;
}

export interface LeaderboardEntry {
  id?: string;
  level?: number;
  name: string;
  score: number;
  maxCombo: number;
  avatar: number;
}

export interface GlobalLeaderboardResponse {
  top: LeaderboardEntry[];
  playerRank: number | null;
  playerEntry: LeaderboardEntry | null;
  totalPlayers: number;
}

export interface ReleaseManifest {
  version: string;
  buildId: string;
  minNativeVersion: string;
  builtAt: string;
}

export interface OtaAdapter {
  notifyAppReady(): Promise<void>;
  checkForUpdate(currentVersion: string): Promise<string | null>;
  applyPendingUpdate(): Promise<boolean>;
}

export interface RunStats {
  placedCells: number;
  linesCleared: number;
  maxCombo: number;
  allClears: number;
  totalScore: number;
}

export interface AudioSettings {
  musicVol: number;
  sfxVol: number;
}

export interface BoardMetrics {
  originX: number;
  originY: number;
  cellW: number;
  cellH: number;
  stepX: number;
  stepY: number;
  gapX: number;
  gapY: number;
  boardRect: DOMRect;
}
