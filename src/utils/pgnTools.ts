import { Chess } from 'chess.js';
import type { AnalyzedMove, MoveRecord } from '../types/chess';
import { detectOpening } from './openings';

export interface ParsedPgnGame {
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
}

export interface PgnParseOutcome {
  game: ParsedPgnGame | null;
  error?: string;
}

/**
 * Normalizes messy real-world PGN text pasted from Chess.com, Lichess, Word,
 * PDFs, or messaging apps before passing it to chess.js.
 */
export function normalizePgnText(raw: string): string {
  let text = raw
    // Strip UTF-8 BOM and zero-width formatting characters
    .replace(/^\uFEFF/, '')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    // Normalize line endings and non-breaking spaces
    .replace(/\r\n?/g, '\n')
    .replace(/\u00A0/g, ' ')
    // Normalize smart quotes pasted from docs/social posts
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2018\u2019]/g, "'")
    // Normalize Unicode dashes & half symbols in results (e.g. 1–0, ½–½)
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u00BD/g, '1/2')
    .trim();

  // Normalize digit-based castling (0-0-0 -> O-O-O, 0-0 -> O-O) outside tag headers
  const lines = text.split('\n');
  const headerLines: string[] = [];
  const bodyLines: string[] = [];
  let inHeaders = true;

  for (const line of lines) {
    const trimmed = line.trim();
    if (inHeaders && /^\[[A-Za-z0-9_]+\s+"[^"]*"\]$/.test(trimmed)) {
      headerLines.push(trimmed);
    } else if (inHeaders && trimmed === '') {
      if (headerLines.length > 0) inHeaders = false;
    } else {
      inHeaders = false;
      bodyLines.push(line);
    }
  }

  let body = bodyLines
    .join('\n')
    .replace(/\b0-0-0\b/g, 'O-O-O')
    .replace(/\b0-0\b/g, 'O-O')
    // Ensure a space after move numbers like "1.e4" or "1...e5"
    .replace(/(\d+\.{1,3})([A-Za-zO])/g, '$1 $2')
    .trim();

  if (headerLines.length > 0) {
    return `${headerLines.join('\n')}\n\n${body}`;
  }
  return body;
}

function stripPgnAnnotations(pgn: string): string {
  // Remove {...} brace comments, ; end-of-line comments, and $NAG tokens
  let cleaned = pgn
    .replace(/\{[^}]*\}/g, ' ')
    .replace(/;[^\n]*/g, ' ')
    .replace(/\$\d+/g, ' ');
  // Iteratively strip parenthetical variations (handles nested variations)
  let prev = '';
  while (prev !== cleaned) {
    prev = cleaned;
    cleaned = cleaned.replace(/\([^()]*\)/g, ' ');
  }
  return cleaned.replace(/[ \t]+/g, ' ').trim();
}

function readHeaderCI(headers: Record<string, string | null | undefined>, name: string): string | undefined {
  const lower = name.toLowerCase();
  for (const [k, v] of Object.entries(headers)) {
    if (k.toLowerCase() === lower && typeof v === 'string' && v.trim()) {
      return v.trim();
    }
  }
  return undefined;
}

export function splitMultiPgn(raw: string): string[] {
  const trimmed = normalizePgnText(raw);
  if (!trimmed) return [];

  // Split whenever a new [Event "..."] header block starts at the beginning of a line
  const blocks = trimmed.split(/(?=^\[Event\s+")/gm).map((b) => b.trim()).filter(Boolean);
  return blocks.length > 0 ? blocks : [trimmed];
}

function buildParsedGame(chess: Chess): ParsedPgnGame | null {
  const headers = chess.getHeaders();
  const history = chess.history({ verbose: true });
  if (history.length === 0) return null;

  const standardFen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  const rawFen = readHeaderCI(headers, 'FEN');
  const startFen = rawFen || standardFen;
  const replay = new Chess(startFen);
  const moves: MoveRecord[] = [];

  for (let i = 0; i < history.length; i++) {
    const h = history[i];
    const fenBefore = replay.fen();
    const res = replay.move(h.san);
    if (!res) break;
    moves.push({
      ply: i + 1,
      moveNumber: Math.ceil((i + 1) / 2),
      color: res.color,
      san: res.san,
      uci: `${res.from}${res.to}${res.promotion || ''}`,
      from: res.from,
      to: res.to,
      fenBefore,
      fenAfter: replay.fen(),
      isCapture: Boolean(res.captured),
      isCheck: replay.inCheck(),
      isCastle: res.flags.includes('k') || res.flags.includes('q'),
      isPromotion: Boolean(res.promotion),
    });
  }

  if (moves.length === 0) return null;
  const opening = detectOpening(moves.map((m) => m.san));

  return {
    white: readHeaderCI(headers, 'White') || 'White',
    black: readHeaderCI(headers, 'Black') || 'Black',
    event: readHeaderCI(headers, 'Event') || 'Imported Game',
    date: readHeaderCI(headers, 'Date') || new Date().toISOString().slice(0, 10),
    result: readHeaderCI(headers, 'Result') || '*',
    eco: readHeaderCI(headers, 'ECO') || opening.eco,
    openingName: readHeaderCI(headers, 'Opening') || opening.name,
    pgn: chess.pgn(),
    initialFen: startFen,
    moves,
  };
}

export function parseSinglePgnWithReason(pgnText: string): PgnParseOutcome {
  const normalized = normalizePgnText(pgnText);
  if (!normalized) {
    return { game: null, error: 'Please paste a PGN game or FEN position.' };
  }

  if (/^https?:\/\//i.test(normalized)) {
    return {
      game: null,
      error: 'Game URLs cannot be fetched directly in the browser. Copy and paste the game PGN text instead.',
    };
  }

  const attempts = [normalized, stripPgnAnnotations(normalized)];
  let lastError = 'No legal moves found in the pasted PGN.';

  for (const candidate of attempts) {
    if (!candidate) continue;
    try {
      const chess = new Chess();
      chess.loadPgn(candidate, { strict: false });
      const parsed = buildParsedGame(chess);
      if (parsed) return { game: parsed };
      lastError = 'The PGN was readable, but it contained no moves to analyse.';
    } catch (err) {
      lastError = err instanceof Error ? err.message : 'Invalid PGN syntax.';
    }
  }

  return { game: null, error: `Could not parse PGN: ${lastError}` };
}

export function parseSinglePgn(pgnText: string): ParsedPgnGame | null {
  return parseSinglePgnWithReason(pgnText).game;
}

export function parseMultiplePgns(rawText: string): {
  games: ParsedPgnGame[];
  failedCount: number;
} {
  const chunks = splitMultiPgn(rawText);
  const games: ParsedPgnGame[] = [];
  let failedCount = 0;

  for (const chunk of chunks) {
    const parsed = parseSinglePgn(chunk);
    if (parsed) {
      games.push(parsed);
    } else {
      failedCount++;
    }
  }

  return { games, failedCount };
}

export interface PgnHeaderMetadata {
  event?: string;
  site?: string;
  date?: string;
  round?: string;
  white?: string;
  black?: string;
  whiteElo?: string | number;
  blackElo?: string | number;
  result?: string;
  eco?: string;
  openingName?: string;
  opening?: string;
  timeControl?: string;
  initialFen?: string;
  analyzedMoves?: AnalyzedMove[];
}

function normalizePgnDate(rawDate?: string): string {
  const trimmed = (rawDate || '').trim();
  if (!trimmed) {
    const now = new Date().toISOString().slice(0, 10);
    return now.replace(/-/g, '.');
  }
  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})/.exec(trimmed);
  if (isoMatch) {
    return `${isoMatch[1]}.${isoMatch[2]}.${isoMatch[3]}`;
  }
  return trimmed;
}

function normalizePgnResult(rawResult?: string): string {
  const trimmed = (rawResult || '').trim();
  if (trimmed === '1-0' || trimmed === '0-1' || trimmed === '1/2-1/2' || trimmed === '*') {
    return trimmed;
  }
  return '*';
}

export function buildAnnotatedPgn(
  moves: MoveRecord[],
  headers: PgnHeaderMetadata = {},
): string {
  const standardFen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  const sanitize = (s: string) => s.replace(/["\r\n]/g, ' ').trim();
  const sanitizeComment = (s: string) => s.replace(/[{}]/g, '').replace(/\s+/g, ' ').trim();

  const event = sanitize(headers.event || 'Casual Game') || 'Casual Game';
  const site = sanitize(headers.site || 'Forkwise') || 'Forkwise';
  const date = sanitize(normalizePgnDate(headers.date));
  const round = sanitize(headers.round || '?') || '?';
  const white = sanitize(headers.white || 'White') || 'White';
  const black = sanitize(headers.black || 'Black') || 'Black';
  const result = normalizePgnResult(headers.result);
  const openingName = sanitize(headers.openingName || headers.opening || '');
  const eco = sanitize(headers.eco || '');
  const timeControl = sanitize(headers.timeControl || '');
  const whiteElo = headers.whiteElo !== undefined && headers.whiteElo !== null ? sanitize(String(headers.whiteElo)) : '';
  const blackElo = headers.blackElo !== undefined && headers.blackElo !== null ? sanitize(String(headers.blackElo)) : '';

  const headerLines = [
    `[Event "${event}"]`,
    `[Site "${site}"]`,
    `[Date "${date}"]`,
    `[Round "${round}"]`,
    `[White "${white}"]`,
    `[Black "${black}"]`,
  ];
  if (whiteElo) headerLines.push(`[WhiteElo "${whiteElo}"]`);
  if (blackElo) headerLines.push(`[BlackElo "${blackElo}"]`);
  headerLines.push(`[Result "${result}"]`);
  if (eco) headerLines.push(`[ECO "${eco}"]`);
  if (openingName) headerLines.push(`[Opening "${openingName}"]`);
  if (timeControl) headerLines.push(`[TimeControl "${timeControl}"]`);
  if (headers.initialFen && headers.initialFen !== standardFen) {
    headerLines.push('[SetUp "1"]');
    headerLines.push(`[FEN "${sanitize(headers.initialFen)}"]`);
  }

  const tokens: string[] = [];
  const analyzedMoves = headers.analyzedMoves;
  for (let i = 0; i < moves.length; i++) {
    const m = moves[i];
    const am = analyzedMoves?.[i];
    if (m.color === 'w') {
      tokens.push(`${m.moveNumber}.`);
    } else if (i === 0) {
      tokens.push(`${m.moveNumber}...`);
    }
    tokens.push(m.san);

    if (am) {
      const evalStr =
        am.mateAfter !== null
          ? `#${am.mateAfter}`
          : (am.evaluationAfter / 100).toFixed(2);
      const cls = am.moveClassification.toUpperCase();
      tokens.push(`{ [%eval ${evalStr}] [${cls}] ${sanitizeComment(am.tacticalReason)} }`);
    }
  }

  tokens.push(result);
  return `${headerLines.join('\n')}\n\n${tokens.join(' ')}\n`;
}

export function exportAnnotatedPgn(params: {
  white: string;
  black: string;
  event: string;
  date: string;
  result: string;
  eco: string;
  openingName: string;
  site?: string;
  round?: string;
  whiteElo?: string | number;
  blackElo?: string | number;
  timeControl?: string;
  initialFen?: string;
  moves: MoveRecord[];
  analyzedMoves?: AnalyzedMove[];
}): string {
  const { moves, ...headers } = params;
  return buildAnnotatedPgn(moves, headers);
}
