import { Chess } from 'chess.js';

export type LichessErrorKind = 'network' | 'timeout' | 'aborted' | 'http' | 'parse';

export interface LichessApiError {
  kind: LichessErrorKind;
  message: string;
  status?: number;
  cause?: unknown;
}

export type LichessApiResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: LichessApiError };

export interface LichessRequestOptions {
  signal?: AbortSignal;
  timeoutMs?: number;
}

export type NormalizedGameResult = '1-0' | '0-1' | '1/2-1/2' | '*';

export interface MastersMoveStat {
  uci: string;
  san: string;
  white: number;
  draws: number;
  black: number;
  averageRating: number;
}

export interface MastersExplorerResult {
  white: number;
  draws: number;
  black: number;
  opening?: { eco: string; name: string };
  moves: MastersMoveStat[];
  topGames: Array<{
    id: string;
    white: { name: string; rating: number };
    black: { name: string; rating: number };
    winner?: 'white' | 'black';
    year: number;
  }>;
}

export interface LichessDailyPuzzle {
  id: string;
  fen: string;
  solutionUci: string[];
  rating: number;
  plays: number;
  themes: string[];
  playerColor: 'w' | 'b';
  eventLabel: string;
}

export interface LichessCloudEval {
  depth: number;
  pvs: Array<{ moves: string; cp?: number; mate?: number }>;
}

export interface BroadcastTourInfo {
  format?: string;
  tc?: string;
  location?: string;
}

export interface BroadcastTour {
  id: string;
  name: string;
  info?: BroadcastTourInfo;
  tier?: number;
  url?: string;
  image?: string;
  description?: string;
}

export interface BroadcastRound {
  id: string;
  name: string;
  slug?: string;
  ongoing?: boolean;
  finished?: boolean;
  startsAt?: number;
  image?: string;
}

export interface BroadcastTourDetail {
  id: string;
  name: string;
  description?: string;
  image?: string;
  tier?: number;
  info?: BroadcastTourInfo;
  url?: string;
  tour: BroadcastTour;
  rounds: BroadcastRound[];
}

export type TablebaseCategory =
  | 'win'
  | 'draw'
  | 'loss'
  | 'maybe-win'
  | 'cursed-win'
  | 'blessed-loss'
  | 'maybe-loss'
  | 'unknown';

export interface TablebaseMove {
  uci: string;
  san: string;
  category: TablebaseCategory;
  dtz: number | null;
  dtm: number | null;
}

export interface TablebaseResult {
  category: TablebaseCategory;
  dtz: number | null;
  dtm: number | null;
  moves: TablebaseMove[];
}

export interface LichessTvChannelGame {
  channel: string;
  gameId: string;
  user: {
    id?: string;
    name: string;
    title?: string;
  };
  rating?: number;
  color?: 'white' | 'black';
  url: string;
}

export type LichessTvChannels = Record<string, LichessTvChannelGame>;

export interface LichessRatingPerf {
  rating: number;
  games: number;
  rd?: number;
  prog?: number;
  prov?: boolean;
}

export interface LichessUserRatings {
  bullet?: LichessRatingPerf;
  blitz?: LichessRatingPerf;
  rapid?: LichessRatingPerf;
  classical?: LichessRatingPerf;
  puzzle?: LichessRatingPerf;
}

export interface LichessUserProfile {
  id: string;
  username: string;
  title?: string;
  url: string;
  ratings: LichessUserRatings;
}

export interface LichessUserGamePlayer {
  name: string;
  id?: string;
  title?: string;
  rating?: number;
  ratingDiff?: number;
}

export interface LichessUserGame {
  id: string;
  rated?: boolean;
  variant?: string;
  speed?: string;
  perf?: string;
  status?: string;
  createdAt?: number;
  lastMoveAt?: number;
  winner?: 'white' | 'black';
  result: NormalizedGameResult;
  players: {
    white: LichessUserGamePlayer;
    black: LichessUserGamePlayer;
  };
  opening?: { eco?: string; name: string };
  pgn?: string;
  moves?: string;
  url: string;
}

export interface BroadcastTopItem {
  tour: BroadcastTour;
  round: BroadcastRound;
}

export interface BroadcastTopResponse {
  active: BroadcastTopItem[];
  upcoming: BroadcastTopItem[];
}

export interface BroadcastPlayer {
  name: string;
  title?: string;
  rating?: number;
  fed?: string;
  team?: string;
  clock?: number; // centiseconds
}

export interface BroadcastGame {
  id: string;
  name: string;
  fen: string;
  players: [BroadcastPlayer, BroadcastPlayer];
  lastMove?: string;
  status: NormalizedGameResult;
}

export interface BroadcastRoundDetail {
  tour: BroadcastTour;
  round: BroadcastRound;
  games: BroadcastGame[];
}

const DEFAULT_TIMEOUT_MS = 10_000;
const STARTING_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

/**
 * Completes partial FEN strings (e.g., piece placement only from Lichess broadcasts)
 * and validates them with chess.js, falling back to STARTING_FEN if invalid.
 */
export function normalizeFen(raw: string): string {
  if (typeof raw !== 'string') return STARTING_FEN;
  const trimmed = raw.trim();
  if (!trimmed) return STARTING_FEN;

  const parts = trimmed.split(/\s+/);
  const placement = parts[0];
  if (!placement) return STARTING_FEN;

  const turn = parts[1] === 'b' ? 'b' : 'w';
  const castling = parts[2] && /^[KQkq-]+$/.test(parts[2]) ? parts[2] : '-';
  const ep = parts[3] && /^([a-h][36]|-)$/.test(parts[3]) ? parts[3] : '-';
  const halfmove = parts[4] && /^\d+$/.test(parts[4]) ? parts[4] : '0';
  const fullmove = parts[5] && /^[1-9]\d*$/.test(parts[5]) ? parts[5] : '1';
  const candidate = `${placement} ${turn} ${castling} ${ep} ${halfmove} ${fullmove}`;

  try {
    return new Chess(candidate).fen();
  } catch {
    return STARTING_FEN;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function asNonEmptyString(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function asSafeHttpsUrl(value: unknown): string | undefined {
  const str = asNonEmptyString(value);
  if (!str) return undefined;
  try {
    const parsed = new URL(str);
    return parsed.protocol === 'https:' ? parsed.toString() : undefined;
  } catch {
    return undefined;
  }
}

function asFiniteNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function asNonNegativeNumber(value: unknown, fallback = 0): number {
  const num = asFiniteNumber(value);
  return num !== undefined && num >= 0 ? num : fallback;
}

/**
 * Normalizes tournament/game result strings into canonical PGN results.
 */
export function normalizeGameResult(raw: unknown): NormalizedGameResult {
  if (raw && typeof raw === 'object' && 'name' in (raw as Record<string, unknown>)) {
    return normalizeGameResult((raw as Record<string, unknown>).name);
  }
  if (typeof raw !== 'string') return '*';
  const s = raw.trim().toLowerCase().replace(/[–—−]/g, '-');
  if (s === '1-0' || s === 'white') return '1-0';
  if (s === '0-1' || s === 'black') return '0-1';
  if (s === '1/2-1/2' || s === '½-½' || s === '1/2 - 1/2' || s === '0.5-0.5' || s === 'draw') return '1/2-1/2';
  if (s === '*' || s === 'ongoing' || s === 'started' || s === 'created' || s === '') return '*';
  return '*';
}

function formatHttpErrorMessage(status: number): string {
  if (status === 429) return 'Lichess rate limit reached (HTTP 429). Please wait a moment and retry.';
  if (status === 404) return 'Requested resource was not found on Lichess (HTTP 404).';
  if (status >= 500) return `Lichess service is temporarily unavailable (HTTP ${status}).`;
  return `Request failed with HTTP ${status}.`;
}

function isNavigatorOffline(): boolean {
  return typeof navigator !== 'undefined' && navigator.onLine === false;
}

async function fetchWithGuard<T>(
  url: string,
  accept: string,
  parseResponse: (res: Response) => Promise<LichessApiResult<T>>,
  options: LichessRequestOptions = {}
): Promise<LichessApiResult<T>> {
  const safeUrl = asSafeHttpsUrl(url);
  if (!safeUrl) {
    return {
      ok: false,
      error: { kind: 'parse', message: 'Invalid or insecure request URL.' },
    };
  }

  const externalSignal = options.signal;
  if (externalSignal?.aborted) {
    return {
      ok: false,
      error: { kind: 'aborted', message: 'Request was cancelled.' },
    };
  }

  const controller = new AbortController();
  const timeoutMs =
    typeof options.timeoutMs === 'number' && options.timeoutMs > 0
      ? options.timeoutMs
      : DEFAULT_TIMEOUT_MS;
  let timedOut = false;

  const onExternalAbort = () => {
    controller.abort();
  };

  if (externalSignal) {
    externalSignal.addEventListener('abort', onExternalAbort, { once: true });
  }

  const timer = globalThis.setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  try {
    const res = await fetch(safeUrl, {
      headers: { Accept: accept },
      signal: controller.signal,
    });

    if (!res.ok) {
      return {
        ok: false,
        error: {
          kind: 'http',
          status: res.status,
          message: formatHttpErrorMessage(res.status),
        },
      };
    }

    return await parseResponse(res);
  } catch (cause) {
    if (timedOut) {
      return {
        ok: false,
        error: {
          kind: 'timeout',
          message: 'Request timed out while contacting Lichess. Check your connection and retry.',
          cause,
        },
      };
    }
    if (externalSignal?.aborted || (cause instanceof DOMException && cause.name === 'AbortError')) {
      return {
        ok: false,
        error: {
          kind: 'aborted',
          message: 'Request was cancelled.',
          cause,
        },
      };
    }
    return {
      ok: false,
      error: {
        kind: 'network',
        message: isNavigatorOffline()
          ? 'You appear to be offline. Reconnect to load live data.'
          : 'Network error while reaching Lichess (connection or DNS issue).',
        cause,
      },
    };
  } finally {
    globalThis.clearTimeout(timer);
    if (externalSignal) {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }
  }
}

async function fetchJsonWithGuard<T>(
  url: string,
  validate: (raw: unknown) => T | null,
  options: LichessRequestOptions = {}
): Promise<LichessApiResult<T>> {
  return fetchWithGuard(
    url,
    'application/json',
    async (res) => {
      let raw: unknown;
      try {
        raw = await res.json();
      } catch (cause) {
        return {
          ok: false,
          error: {
            kind: 'parse',
            message: 'Received invalid JSON from Lichess.',
            cause,
          },
        };
      }

      const validated = validate(raw);
      if (validated === null) {
        return {
          ok: false,
          error: {
            kind: 'parse',
            message: 'Received an unexpected response format from Lichess.',
          },
        };
      }

      return { ok: true, data: validated };
    },
    options
  );
}

async function fetchNdjsonWithGuard<T>(
  url: string,
  validateItem: (raw: unknown) => T | null,
  options: LichessRequestOptions = {}
): Promise<LichessApiResult<T[]>> {
  return fetchWithGuard(
    url,
    'application/x-ndjson',
    async (res) => {
      let text: string;
      try {
        text = await res.text();
      } catch (cause) {
        return {
          ok: false,
          error: {
            kind: 'parse',
            message: 'Failed to read NDJSON response from Lichess.',
            cause,
          },
        };
      }

      const lines = text.split(/\r?\n/);
      const items: T[] = [];
      let parseFailures = 0;

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        try {
          const parsed: unknown = JSON.parse(trimmed);
          const validated = validateItem(parsed);
          if (validated !== null) {
            items.push(validated);
          }
        } catch {
          parseFailures += 1;
        }
      }

      if (items.length === 0 && parseFailures > 0) {
        return {
          ok: false,
          error: {
            kind: 'parse',
            message: 'Received invalid NDJSON from Lichess.',
          },
        };
      }

      return { ok: true, data: items };
    },
    options
  );
}

function validateTour(raw: unknown): BroadcastTour | null {
  if (!isRecord(raw)) return null;
  const id = asNonEmptyString(raw.id);
  const name = asNonEmptyString(raw.name);
  if (!id || !name) return null;

  let info: BroadcastTourInfo | undefined;
  if (isRecord(raw.info)) {
    const format = asNonEmptyString(raw.info.format);
    const tc = asNonEmptyString(raw.info.tc);
    const location = asNonEmptyString(raw.info.location);
    if (format || tc || location) {
      info = { format, tc, location };
    }
  }

  return {
    id,
    name,
    info,
    tier: asFiniteNumber(raw.tier),
    url: asNonEmptyString(raw.url),
    image: asSafeHttpsUrl(raw.image),
    description: asNonEmptyString(raw.description),
  };
}

function validateRound(raw: unknown): BroadcastRound | null {
  if (!isRecord(raw)) return null;
  const id = asNonEmptyString(raw.id);
  const name = asNonEmptyString(raw.name);
  if (!id || !name) return null;

  return {
    id,
    name,
    slug: asNonEmptyString(raw.slug),
    ongoing: typeof raw.ongoing === 'boolean' ? raw.ongoing : undefined,
    finished: typeof raw.finished === 'boolean' ? raw.finished : undefined,
    startsAt: asFiniteNumber(raw.startsAt),
    image: asSafeHttpsUrl(raw.image),
  };
}

const VALID_TABLEBASE_CATEGORIES = new Set<TablebaseCategory>([
  'win',
  'draw',
  'loss',
  'maybe-win',
  'cursed-win',
  'blessed-loss',
  'maybe-loss',
  'unknown',
]);

function normalizeTablebaseCategory(raw: unknown): TablebaseCategory {
  if (typeof raw !== 'string') return 'unknown';
  const normalized = raw.trim().toLowerCase() as TablebaseCategory;
  return VALID_TABLEBASE_CATEGORIES.has(normalized) ? normalized : 'unknown';
}

/**
 * Counts the number of pieces in a FEN string's piece-placement field.
 * Returns 0 for empty or malformed input.
 */
export function countPiecesInFen(fen: string): number {
  if (typeof fen !== 'string') return 0;
  const placement = fen.trim().split(/\s+/)[0];
  if (!placement) return 0;
  const matches = placement.match(/[pnbrqkPNBRQK]/g);
  return matches ? matches.length : 0;
}

function validateBroadcastTourDetail(raw: unknown): BroadcastTourDetail | null {
  if (!isRecord(raw)) return null;
  const tour = validateTour(raw.tour);
  if (!tour) return null;

  const rounds: BroadcastRound[] = [];
  if (Array.isArray(raw.rounds)) {
    for (const entry of raw.rounds) {
      const round = validateRound(entry);
      if (round) rounds.push(round);
    }
  }

  return {
    id: tour.id,
    name: tour.name,
    description: tour.description,
    image: tour.image,
    tier: tour.tier,
    info: tour.info,
    url: asSafeHttpsUrl(tour.url),
    tour,
    rounds,
  };
}

function validateTablebaseResult(raw: unknown): TablebaseResult | null {
  if (!isRecord(raw)) return null;
  const category = normalizeTablebaseCategory(raw.category);
  const dtz = asFiniteNumber(raw.dtz) ?? null;
  const dtm = asFiniteNumber(raw.dtm) ?? null;

  const moves: TablebaseMove[] = [];
  if (Array.isArray(raw.moves)) {
    for (const entry of raw.moves) {
      if (!isRecord(entry)) continue;
      const uci = asNonEmptyString(entry.uci);
      const san = asNonEmptyString(entry.san);
      if (!uci || !san) continue;
      moves.push({
        uci,
        san,
        category: normalizeTablebaseCategory(entry.category),
        dtz: asFiniteNumber(entry.dtz) ?? null,
        dtm: asFiniteNumber(entry.dtm) ?? null,
      });
      if (moves.length >= 5) break;
    }
  }

  return { category, dtz, dtm, moves };
}

function validateTvChannels(raw: unknown): LichessTvChannels | null {
  if (!isRecord(raw)) return null;
  const channels: LichessTvChannels = {};
  for (const [channel, entry] of Object.entries(raw)) {
    if (!isRecord(entry)) continue;
    const gameId = asNonEmptyString(entry.gameId);
    const userRaw = isRecord(entry.user) ? entry.user : null;
    const userName = userRaw ? asNonEmptyString(userRaw.name) : undefined;
    if (!gameId || !userName) continue;
    const color = entry.color === 'white' || entry.color === 'black' ? entry.color : undefined;
    const ratingRaw = asFiniteNumber(entry.rating);
    const url = asSafeHttpsUrl(`https://lichess.org/${encodeURIComponent(gameId)}`);
    if (!url) continue;

    channels[channel] = {
      channel,
      gameId,
      user: {
        id: userRaw ? asNonEmptyString(userRaw.id) : undefined,
        name: userName,
        title: userRaw ? asNonEmptyString(userRaw.title) : undefined,
      },
      rating: ratingRaw !== undefined && ratingRaw > 0 ? ratingRaw : undefined,
      color,
      url,
    };
  }
  return channels;
}

function validateRatingPerf(raw: unknown): LichessRatingPerf | undefined {
  if (!isRecord(raw)) return undefined;
  const rating = asFiniteNumber(raw.rating);
  const games = asFiniteNumber(raw.games);
  if (rating === undefined || games === undefined) return undefined;
  return {
    rating,
    games,
    rd: asFiniteNumber(raw.rd),
    prog: asFiniteNumber(raw.prog),
    prov: typeof raw.prov === 'boolean' ? raw.prov : undefined,
  };
}

function validateUserProfile(raw: unknown): LichessUserProfile | null {
  if (!isRecord(raw)) return null;
  const id = asNonEmptyString(raw.id);
  const username = asNonEmptyString(raw.username);
  if (!id || !username) return null;

  const perfs = isRecord(raw.perfs) ? raw.perfs : {};
  const fallbackUrl = `https://lichess.org/@/${encodeURIComponent(username)}`;
  const url = asSafeHttpsUrl(raw.url) ?? fallbackUrl;

  return {
    id,
    username,
    title: asNonEmptyString(raw.title),
    url,
    ratings: {
      bullet: validateRatingPerf(perfs.bullet),
      blitz: validateRatingPerf(perfs.blitz),
      rapid: validateRatingPerf(perfs.rapid),
      classical: validateRatingPerf(perfs.classical),
      puzzle: validateRatingPerf(perfs.puzzle),
    },
  };
}

function validateUserGamePlayer(raw: unknown, fallbackName: string): LichessUserGamePlayer {
  if (!isRecord(raw)) return { name: fallbackName };
  const user = isRecord(raw.user) ? raw.user : null;
  const name = (user ? asNonEmptyString(user.name) : undefined) || asNonEmptyString(raw.name) || fallbackName;
  const ratingRaw = asFiniteNumber(raw.rating);
  return {
    name,
    id: user ? asNonEmptyString(user.id) : undefined,
    title: user ? asNonEmptyString(user.title) : undefined,
    rating: ratingRaw !== undefined && ratingRaw > 0 ? ratingRaw : undefined,
    ratingDiff: asFiniteNumber(raw.ratingDiff),
  };
}

function validateUserGame(raw: unknown): LichessUserGame | null {
  if (!isRecord(raw)) return null;
  const id = asNonEmptyString(raw.id);
  if (!id) return null;

  const url = asSafeHttpsUrl(`https://lichess.org/${encodeURIComponent(id)}`);
  if (!url) return null;

  const playersRaw = isRecord(raw.players) ? raw.players : {};
  const white = validateUserGamePlayer(playersRaw.white, 'White');
  const black = validateUserGamePlayer(playersRaw.black, 'Black');
  const winner = raw.winner === 'white' || raw.winner === 'black' ? raw.winner : undefined;
  const status = asNonEmptyString(raw.status);
  const result = winner
    ? winner === 'white'
      ? '1-0'
      : '0-1'
    : status === 'draw' || status === 'stalemate'
      ? '1/2-1/2'
      : normalizeGameResult(status);

  let opening: LichessUserGame['opening'];
  if (isRecord(raw.opening)) {
    const name = asNonEmptyString(raw.opening.name);
    if (name) {
      opening = {
        eco: asNonEmptyString(raw.opening.eco),
        name,
      };
    }
  }

  return {
    id,
    rated: typeof raw.rated === 'boolean' ? raw.rated : undefined,
    variant: asNonEmptyString(raw.variant),
    speed: asNonEmptyString(raw.speed),
    perf: asNonEmptyString(raw.perf),
    status,
    createdAt: asFiniteNumber(raw.createdAt),
    lastMoveAt: asFiniteNumber(raw.lastMoveAt),
    winner,
    result,
    players: { white, black },
    opening,
    pgn: asNonEmptyString(raw.pgn),
    moves: asNonEmptyString(raw.moves),
    url,
  };
}

function validateTopItems(raw: unknown): BroadcastTopItem[] {
  if (!Array.isArray(raw)) return [];
  const items: BroadcastTopItem[] = [];
  for (const entry of raw) {
    if (!isRecord(entry)) continue;
    const tour = validateTour(entry.tour);
    const round = validateRound(entry.round);
    if (!tour || !round) continue;
    items.push({ tour, round });
  }
  return items;
}

function validatePlayer(raw: unknown, fallbackName: string): BroadcastPlayer {
  if (!isRecord(raw)) {
    return { name: fallbackName };
  }
  const clockRaw = asFiniteNumber(raw.clock);
  const ratingRaw = asFiniteNumber(raw.rating);
  return {
    name: asNonEmptyString(raw.name) || fallbackName,
    title: asNonEmptyString(raw.title),
    rating: ratingRaw !== undefined && ratingRaw > 0 ? ratingRaw : undefined,
    fed: asNonEmptyString(raw.fed),
    team: asNonEmptyString(raw.team),
    clock: clockRaw !== undefined && clockRaw >= 0 ? clockRaw : undefined,
  };
}

function validateBroadcastTop(raw: unknown): BroadcastTopResponse | null {
  if (!isRecord(raw)) return null;
  // Lichess has deprecated/omitted `upcoming` in some contexts; handle missing/non-array gracefully.
  return {
    active: validateTopItems(raw.active),
    upcoming: validateTopItems(raw.upcoming),
  };
}

function validateBroadcastRound(raw: unknown): BroadcastRoundDetail | null {
  if (!isRecord(raw)) return null;
  const tour = validateTour(raw.tour);
  const round = validateRound(raw.round);
  if (!tour || !round) return null;

  const games: BroadcastGame[] = [];
  if (Array.isArray(raw.games)) {
    for (let i = 0; i < raw.games.length; i++) {
      const entry = raw.games[i];
      if (!isRecord(entry)) continue;
      const id = asNonEmptyString(entry.id) || `game-${i + 1}`;
      const playersArr = Array.isArray(entry.players) ? entry.players : [];
      const white = validatePlayer(playersArr[0], 'White');
      const black = validatePlayer(playersArr[1], 'Black');
      const fenRaw = asNonEmptyString(entry.fen);
      const fenCandidate = fenRaw ? normalizeFen(fenRaw) : STARTING_FEN;
      const lastMoveRaw = asNonEmptyString(entry.lastMove);
      const lastMove = lastMoveRaw && lastMoveRaw.length >= 4 ? lastMoveRaw : undefined;
      const normalizedStatus = normalizeGameResult(entry.status);
      const fallbackResult = normalizedStatus === '*' ? normalizeGameResult(entry.result) : normalizedStatus;
      games.push({
        id,
        name: asNonEmptyString(entry.name) || `${white.name} - ${black.name}`,
        fen: fenCandidate,
        players: [white, black],
        lastMove,
        status: fallbackResult,
      });
    }
  }

  return { tour, round, games };
}

function validateMastersExplorer(raw: unknown): MastersExplorerResult | null {
  if (!isRecord(raw)) return null;

  const moves: MastersMoveStat[] = [];
  if (Array.isArray(raw.moves)) {
    for (const entry of raw.moves) {
      if (!isRecord(entry)) continue;
      const uci = asNonEmptyString(entry.uci);
      const san = asNonEmptyString(entry.san);
      if (!uci || !san) continue;
      moves.push({
        uci,
        san,
        white: asNonNegativeNumber(entry.white, 0),
        draws: asNonNegativeNumber(entry.draws, 0),
        black: asNonNegativeNumber(entry.black, 0),
        averageRating: asNonNegativeNumber(entry.averageRating, 0),
      });
    }
  }

  const topGames: MastersExplorerResult['topGames'] = [];
  if (Array.isArray(raw.topGames)) {
    for (let i = 0; i < raw.topGames.length; i++) {
      const entry = raw.topGames[i];
      if (!isRecord(entry)) continue;
      const wRaw = isRecord(entry.white) ? entry.white : {};
      const bRaw = isRecord(entry.black) ? entry.black : {};
      const winner =
        entry.winner === 'white' || entry.winner === 'black' ? entry.winner : undefined;
      topGames.push({
        id: asNonEmptyString(entry.id) || `top-${i + 1}`,
        white: {
          name: asNonEmptyString(wRaw.name) || 'White',
          rating: asNonNegativeNumber(wRaw.rating, 0),
        },
        black: {
          name: asNonEmptyString(bRaw.name) || 'Black',
          rating: asNonNegativeNumber(bRaw.rating, 0),
        },
        winner,
        year: asNonNegativeNumber(entry.year, 0),
      });
    }
  }

  let opening: MastersExplorerResult['opening'];
  if (isRecord(raw.opening)) {
    const eco = asNonEmptyString(raw.opening.eco);
    const name = asNonEmptyString(raw.opening.name);
    if (eco && name) {
      opening = { eco, name };
    }
  }

  return {
    white: asNonNegativeNumber(raw.white, 0),
    draws: asNonNegativeNumber(raw.draws, 0),
    black: asNonNegativeNumber(raw.black, 0),
    opening,
    moves,
    topGames,
  };
}

function validateDailyPuzzle(raw: unknown): LichessDailyPuzzle | null {
  if (!isRecord(raw) || !isRecord(raw.game) || !isRecord(raw.puzzle)) return null;
  const pgn = asNonEmptyString(raw.game.pgn);
  const puzzleId = asNonEmptyString(raw.puzzle.id);
  if (!pgn || !puzzleId || !Array.isArray(raw.puzzle.solution)) return null;

  const solutionUci = raw.puzzle.solution.filter(
    (m): m is string => typeof m === 'string' && m.trim().length >= 4
  );
  if (solutionUci.length === 0) return null;

  const initialPly = Math.max(0, Math.floor(asNonNegativeNumber(raw.puzzle.initialPly, 0)));

  try {
    const chess = new Chess();
    chess.loadPgn(pgn);
    const history = chess.history({ verbose: true });

    const replay = new Chess();
    for (let i = 0; i <= initialPly && i < history.length; i++) {
      replay.move(history[i].san);
    }

    const playersArr = Array.isArray(raw.game.players) ? raw.game.players : [];
    const whiteName =
      (isRecord(playersArr[0]) ? asNonEmptyString(playersArr[0].name) : undefined) || 'White';
    const blackName =
      (isRecord(playersArr[1]) ? asNonEmptyString(playersArr[1].name) : undefined) || 'Black';
    const themes = Array.isArray(raw.puzzle.themes)
      ? raw.puzzle.themes.filter((t): t is string => typeof t === 'string')
      : [];

    return {
      id: puzzleId,
      fen: replay.fen(),
      solutionUci,
      rating: asNonNegativeNumber(raw.puzzle.rating, 1500),
      plays: asNonNegativeNumber(raw.puzzle.plays, 0),
      themes,
      playerColor: replay.turn(),
      eventLabel: `Lichess Daily Puzzle (${whiteName} vs ${blackName})`,
    };
  } catch {
    return null;
  }
}

function validateCloudEval(raw: unknown): LichessCloudEval | null {
  if (!isRecord(raw) || !Array.isArray(raw.pvs)) return null;
  const pvs: LichessCloudEval['pvs'] = [];
  for (const pv of raw.pvs) {
    if (!isRecord(pv)) continue;
    const moves = asNonEmptyString(pv.moves) || '';
    const cp = asFiniteNumber(pv.cp);
    const mate = asFiniteNumber(pv.mate);
    if (cp === undefined && mate === undefined && !moves) continue;
    pvs.push({ moves, cp, mate });
  }
  return {
    depth: asNonNegativeNumber(raw.depth, 0),
    pvs,
  };
}

export interface BroadcastStandingPlayer {
  name: string;
  title?: string;
  rating?: number;
  fed?: string;
  played: number;
  score: number;
  ratingDiff?: number;
  performance?: number;
}

function validateBroadcastPlayers(raw: unknown): BroadcastStandingPlayer[] | null {
  if (!Array.isArray(raw)) return null;
  const players: BroadcastStandingPlayer[] = [];
  for (const item of raw) {
    if (!isRecord(item)) continue;
    const name = asNonEmptyString(item.name);
    if (!name) continue;
    const played = asNonNegativeNumber(item.played, 0);
    const score = asFiniteNumber(item.score) ?? 0;
    const rating = asFiniteNumber(item.rating);
    const ratingDiff = asFiniteNumber(item.ratingDiff);
    const performance = asFiniteNumber(item.performance);
    players.push({
      name,
      title: asNonEmptyString(item.title),
      rating: rating && rating > 0 ? rating : undefined,
      fed: asNonEmptyString(item.fed),
      played,
      score,
      ratingDiff,
      performance: performance && performance > 0 ? performance : undefined,
    });
  }
  return players;
}

/**
 * Fetches official player standings for a Lichess broadcast tournament
 * (covers all boards, including split Boards 1-30 / Boards 31+ events).
 */
export async function fetchBroadcastPlayers(
  tourId: string,
  options?: LichessRequestOptions
): Promise<LichessApiResult<BroadcastStandingPlayer[]>> {
  const safeId = encodeURIComponent(tourId);
  return fetchJsonWithGuard(
    `https://lichess.org/broadcast/${safeId}/players`,
    validateBroadcastPlayers,
    options
  );
}

/**
 * Fetches top active & (when provided) upcoming official Lichess broadcasts.
 */
export async function fetchBroadcastTop(
  options?: LichessRequestOptions
): Promise<LichessApiResult<BroadcastTopResponse>> {
  return fetchJsonWithGuard(
    'https://lichess.org/api/broadcast/top',
    validateBroadcastTop,
    options
  );
}

/**
 * Fetches games, player metadata, and clocks for a specific Lichess broadcast round.
 */
export async function fetchBroadcastRound(
  roundId: string,
  options?: LichessRequestOptions
): Promise<LichessApiResult<BroadcastRoundDetail>> {
  const safeId = encodeURIComponent(roundId);
  return fetchJsonWithGuard(
    `https://lichess.org/api/broadcast/-/-/${safeId}`,
    validateBroadcastRound,
    options
  );
}

/**
 * Fetches the full PGN for a Lichess broadcast round so actual player moves
 * can be displayed and navigated. Gracefully returns null on any error/abort/timeout.
 */
export async function fetchBroadcastRoundPgn(
  roundId: string,
  options: LichessRequestOptions = {}
): Promise<string | null> {
  const externalSignal = options.signal;
  if (externalSignal?.aborted) return null;

  const controller = new AbortController();
  const timeoutMs =
    typeof options.timeoutMs === 'number' && options.timeoutMs > 0
      ? options.timeoutMs
      : DEFAULT_TIMEOUT_MS;

  const onExternalAbort = () => {
    controller.abort();
  };
  if (externalSignal) {
    externalSignal.addEventListener('abort', onExternalAbort, { once: true });
  }

  const timer = globalThis.setTimeout(() => {
    controller.abort();
  }, timeoutMs);

  try {
    const safeId = encodeURIComponent(roundId);
    const res = await fetch(`https://lichess.org/api/broadcast/round/${safeId}.pgn`, {
      headers: { Accept: 'application/x-chess-pgn, text/plain;q=0.9, */*;q=0.8' },
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const text = await res.text();
    const trimmed = text.trim();
    return trimmed.length > 0 ? trimmed : null;
  } catch {
    return null;
  } finally {
    globalThis.clearTimeout(timer);
    if (externalSignal) {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }
  }
}

/**
 * Fetches live Masters opening statistics from the free public Lichess Explorer API.
 * https://explorer.lichess.ovh/masters
 */
export async function fetchMastersOpeningExplorer(
  fen: string,
  options?: LichessRequestOptions
): Promise<MastersExplorerResult | null> {
  const result = await fetchJsonWithGuard(
    `https://explorer.lichess.ovh/masters?fen=${encodeURIComponent(fen)}`,
    validateMastersExplorer,
    options
  );
  return result.ok ? result.data : null;
}

/**
 * Fetches today's real verified puzzle from Lichess public Daily Puzzle API,
 * returning structured error details on network/HTTP/timeout/parse failure.
 * https://lichess.org/api/puzzle/daily
 */
export async function fetchLichessDailyPuzzleResult(
  options?: LichessRequestOptions
): Promise<LichessApiResult<LichessDailyPuzzle>> {
  return fetchJsonWithGuard(
    'https://lichess.org/api/puzzle/daily',
    validateDailyPuzzle,
    options
  );
}

/**
 * Fetches today's real verified puzzle from Lichess public Daily Puzzle API.
 * https://lichess.org/api/puzzle/daily
 */
export async function fetchLichessDailyPuzzle(
  options?: LichessRequestOptions
): Promise<LichessDailyPuzzle | null> {
  const result = await fetchLichessDailyPuzzleResult(options);
  return result.ok ? result.data : null;
}

const CLOUD_EVAL_MISS_TTL_MS = 10 * 60 * 1000;
const cloudEvalMissCache = new Map<string, number>();

/**
 * Fetches Lichess public cloud Stockfish evaluation cache when available.
 * Negative-caches HTTP 404 responses for 10 minutes to avoid spamming uncached FENs.
 */
export async function fetchLichessCloudEval(
  fen: string,
  options?: LichessRequestOptions
): Promise<LichessCloudEval | null> {
  const cacheKey = fen.trim();
  const cachedMissAt = cloudEvalMissCache.get(cacheKey);
  if (cachedMissAt !== undefined) {
    if (Date.now() - cachedMissAt < CLOUD_EVAL_MISS_TTL_MS) {
      return null;
    }
    cloudEvalMissCache.delete(cacheKey);
  }

  const result = await fetchJsonWithGuard(
    `https://lichess.org/api/cloud-eval?fen=${encodeURIComponent(cacheKey)}&multiPv=3`,
    validateCloudEval,
    options
  );
  if (!result.ok) {
    if (result.error.kind === 'http' && result.error.status === 404) {
      cloudEvalMissCache.set(cacheKey, Date.now());
    }
    return null;
  }
  return result.data;
}

/**
 * Fetches full tournament metadata and all rounds (past, live, upcoming)
 * for a Lichess broadcast tour.
 * https://lichess.org/api/broadcast/{tourId}
 */
export async function fetchBroadcastTour(
  tourId: string,
  options?: LichessRequestOptions
): Promise<LichessApiResult<BroadcastTourDetail>> {
  const trimmed = typeof tourId === 'string' ? tourId.trim() : '';
  if (!trimmed) {
    return {
      ok: false,
      error: { kind: 'parse', message: 'Broadcast tour ID is required.' },
    };
  }
  const safeId = encodeURIComponent(trimmed);
  return fetchJsonWithGuard(
    `https://lichess.org/api/broadcast/${safeId}`,
    validateBroadcastTourDetail,
    options
  );
}

/**
 * Queries the free Lichess Syzygy 7-piece Endgame Tablebase API.
 * Positions with more than 7 pieces fail fast without issuing a network request.
 * https://tablebase.lichess.ovh/standard
 */
export async function fetchTablebase(
  fen: string,
  options?: LichessRequestOptions
): Promise<LichessApiResult<TablebaseResult>> {
  const trimmed = typeof fen === 'string' ? fen.trim() : '';
  const pieceCount = countPiecesInFen(trimmed);
  if (!trimmed || pieceCount === 0 || pieceCount > 7) {
    return {
      ok: false,
      error: {
        kind: 'parse',
        message: 'Tablebase is only available for valid positions with 7 or fewer pieces.',
      },
    };
  }
  return fetchJsonWithGuard(
    `https://tablebase.lichess.ovh/standard?fen=${encodeURIComponent(trimmed)}`,
    validateTablebaseResult,
    options
  );
}

/**
 * Fetches live top featured games per Lichess TV channel (bullet, blitz, rapid, classical, etc.).
 * https://lichess.org/api/tv/channels
 */
export async function fetchLichessTvChannels(
  options?: LichessRequestOptions
): Promise<LichessApiResult<LichessTvChannels>> {
  return fetchJsonWithGuard(
    'https://lichess.org/api/tv/channels',
    validateTvChannels,
    options
  );
}

/**
 * Fetches public profile ratings, title, and URL for a Lichess username.
 * https://lichess.org/api/user/{username}
 */
export async function fetchLichessUserProfile(
  username: string,
  options?: LichessRequestOptions
): Promise<LichessApiResult<LichessUserProfile>> {
  const trimmed = typeof username === 'string' ? username.trim() : '';
  if (!trimmed) {
    return {
      ok: false,
      error: { kind: 'parse', message: 'Lichess username is required.' },
    };
  }
  return fetchJsonWithGuard(
    `https://lichess.org/api/user/${encodeURIComponent(trimmed)}`,
    validateUserProfile,
    options
  );
}

/**
 * Fetches recent public games for a Lichess username, parsed cleanly from NDJSON.
 * https://lichess.org/api/games/user/{username}
 */
export async function fetchLichessUserGames(
  username: string,
  max = 10,
  options?: LichessRequestOptions
): Promise<LichessApiResult<LichessUserGame[]>> {
  const trimmed = typeof username === 'string' ? username.trim() : '';
  if (!trimmed) {
    return {
      ok: false,
      error: { kind: 'parse', message: 'Lichess username is required.' },
    };
  }
  const safeMax = Number.isFinite(max) ? Math.max(1, Math.min(100, Math.floor(max))) : 10;
  return fetchNdjsonWithGuard(
    `https://lichess.org/api/games/user/${encodeURIComponent(trimmed)}?max=${safeMax}&pgnInJson=true`,
    validateUserGame,
    options
  );
}
