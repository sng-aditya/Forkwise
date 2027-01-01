export type AppScreen =
  | 'landing'
  | 'dashboard'
  | 'analyse'
  | 'image-analysis'
  | 'analysis'
  | 'review'
  | 'report'
  | 'library'
  | 'openings'
  | 'performance'
  | 'weaknesses'
  | 'training'
  | 'puzzles'
  | 'settings'
  | 'play'
  | 'play-setup'
  | 'online'
  | 'broadcasts'
  | 'about'
  | 'privacy'
  | 'not-found';

export type ThemeMode = 'system' | 'light' | 'dark';

export type ExplanationLevel = 'beginner' | 'intermediate' | 'advanced';

export type GameMode = 'ai' | 'pvp' | 'analysis';

export type BoardTheme =
  | 'emerald'
  | 'classic'
  | 'slate'
  | 'ocean'
  | 'walnut'
  | 'ice'
  | 'coral'
  | 'sage'
  | 'burgundy'
  | 'newspaper';

export type PieceTheme =
  | 'cburnett'
  | 'merida'
  | 'alpha'
  | 'neo'
  | 'classic'
  | 'crystal'
  | 'minimal'
  | 'guardians';

export type SoundPack = 'lichess' | 'classic' | 'studio' | 'soft';

export type MoveClassification =
  | 'brilliant'
  | 'great'
  | 'best'
  | 'excellent'
  | 'good'
  | 'book'
  | 'inaccuracy'
  | 'mistake'
  | 'miss'
  | 'blunder';

export interface EngineConfig {
  engineVersion: string;
  depth: number;
  movetimeMs: number;
  multiPv: number;
  hashMb: number;
  threads: number;
  nodes?: number;
  useCloudEval?: boolean;
  reviewPreset?: 'quick' | 'standard' | 'deep';
}

export interface ClassificationRulesConfig {
  bestMaxLoss: number;       // 0.00
  excellentMaxLoss: number;  // 0.02
  goodMaxLoss: number;       // 0.05
  inaccuracyMaxLoss: number; // 0.10
  mistakeMaxLoss: number;    // 0.20
  brilliantMinEvalCp: number;
  greatMinDiffCp: number;
  missMinGainCp: number;
}

export const DEFAULT_ENGINE_CONFIG: EngineConfig = {
  engineVersion: 'Stockfish 19 NNUE Lite WASM',
  depth: 16,
  movetimeMs: 0,
  multiPv: 3,
  hashMb: 32,
  threads: 1,
};

export const DEFAULT_CLASSIFICATION_RULES: ClassificationRulesConfig = {
  bestMaxLoss: 0.005,
  excellentMaxLoss: 0.02,
  goodMaxLoss: 0.05,
  inaccuracyMaxLoss: 0.10,
  mistakeMaxLoss: 0.20,
  brilliantMinEvalCp: -30,
  greatMinDiffCp: 135,
  missMinGainCp: 160,
};

export interface TimeControl {
  id: string;
  label: string;
  initialSeconds: number;
  incrementSeconds: number;
}

export interface EngineLine {
  multipv: number;
  depth: number;
  nodes: number;
  nps: number;
  scoreCp: number | null;
  scoreMate: number | null;
  pv: string[];
  sanPv: string[];
}

export interface MoveRecord {
  ply: number;
  moveNumber: number;
  color: 'w' | 'b';
  san: string;
  uci: string;
  from: string;
  to: string;
  fenBefore: string;
  fenAfter: string;
  isCapture: boolean;
  isCheck: boolean;
  isCastle: boolean;
  isPromotion: boolean;
}

export interface AnalyzedMove {
  gameId: string;
  plyNumber: number;
  moveNumber: number;
  playerColor: 'w' | 'b';
  sanNotation: string;
  uciNotation: string;
  from: string;
  to: string;
  fenBefore: string;
  fenAfter: string;
  evaluationBefore: number;
  evaluationAfter: number;
  evaluationLoss: number;
  mateBefore: number | null;
  mateAfter: number | null;
  expectedPointsBefore: number;
  expectedPointsAfter: number;
  expectedPointsLoss: number;
  bestMoveUci: string;
  bestMoveSan: string;
  principalVariation: string[];
  moveClassification: MoveClassification;
  secondaryClassification: MoveClassification | null;
  tacticalReason: string;
  engineDepth: number;
  engineTimeMs: number;
  evalSource?: 'cloud' | 'device';
  openingStatus: string | null;
  engineConfigVersion: string;
}

export interface PhasePerformance {
  opening: { whiteAcc: number | null; blackAcc: number | null; moveCount: number };
  middlegame: { whiteAcc: number | null; blackAcc: number | null; moveCount: number };
  endgame: { whiteAcc: number | null; blackAcc: number | null; moveCount: number };
}

export interface GameAnalysisSummary {
  gameId: string;
  engineConfig: EngineConfig;
  moves: AnalyzedMove[];
  openingName: string;
  ecoCode: string;
  lastBookPly: number;
  whiteAccuracy: number;
  blackAccuracy: number;
  whiteAcpl: number;
  blackAcpl: number;
  whiteEstimatedElo: number;
  blackEstimatedElo: number;
  whiteCounts: Record<MoveClassification, number>;
  blackCounts: Record<MoveClassification, number>;
  phasePerformance: PhasePerformance;
  analyzedAt: string;
}

export interface SavedGame {
  id: string;
  ownerId: string;
  white: string;
  black: string;
  event: string;
  date: string;
  result: string;
  eco: string;
  openingName: string;
  pgn: string;
  initialFen: string;
  moves: MoveRecord[];
  analysisSummary: GameAnalysisSummary | null;
  createdAt: string;
  updatedAt: string;
}

export interface UserPreferences {
  boardTheme: BoardTheme;
  pieceTheme: PieceTheme;
  soundEnabled: boolean;
  soundPack?: SoundPack;
  defaultOrientation: 'w' | 'b';
  themeMode: ThemeMode;
  explanationLevel: ExplanationLevel;
  engineConfig: EngineConfig;
  classificationRules: ClassificationRulesConfig;
}

export interface UserAccount {
  id: string;
  email: string;
  displayName: string;
  isGuest: boolean;
  passwordHash?: string;
  preferences: UserPreferences;
  createdAt: string;
}
