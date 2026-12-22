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

export function splitMultiPgn(raw: string): string[] {
  const trimmed = raw.trim();
  if (!trimmed) return [];

  // Split whenever a new [Event "..."] header block starts after blank lines or moves
  const blocks = trimmed.split(/(?=\[Event\s+")/g).map((b) => b.trim()).filter(Boolean);
  return blocks.length > 0 ? blocks : [trimmed];
}

export function parseSinglePgn(pgnText: string): ParsedPgnGame | null {
  try {
    const chess = new Chess();
    chess.loadPgn(pgnText);
    const headers = chess.header();
    const history = chess.history({ verbose: true });
    if (history.length === 0) return null;

    const startFen = headers.FEN || new Chess().fen();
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
      white: headers.White || 'White',
      black: headers.Black || 'Black',
      event: headers.Event || 'Imported Game',
      date: headers.Date || new Date().toISOString().slice(0, 10),
      result: headers.Result || '*',
      eco: headers.ECO || opening.eco,
      openingName: headers.Opening || opening.name,
      pgn: chess.pgn(),
      initialFen: startFen,
      moves,
    };
  } catch {
    return null;
  }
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

export function exportAnnotatedPgn(params: {
  white: string;
  black: string;
  event: string;
  date: string;
  result: string;
  eco: string;
  openingName: string;
  initialFen?: string;
  moves: MoveRecord[];
  analyzedMoves?: AnalyzedMove[];
}): string {
  const {
    white,
    black,
    event,
    date,
    result,
    eco,
    openingName,
    initialFen,
    moves,
    analyzedMoves,
  } = params;
  const standardFen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  const sanitize = (s: string) => s.replace(/["\r\n]/g, ' ').trim();
  const sanitizeComment = (s: string) => s.replace(/[{}]/g, '').replace(/\s+/g, ' ').trim();

  const headerLines = [
    `[Event "${sanitize(event)}"]`,
    `[Date "${sanitize(date)}"]`,
    `[White "${sanitize(white)}"]`,
    `[Black "${sanitize(black)}"]`,
    `[Result "${sanitize(result)}"]`,
    `[ECO "${sanitize(eco)}"]`,
    `[Opening "${sanitize(openingName)}"]`,
  ];
  if (initialFen && initialFen !== standardFen) {
    headerLines.push('[SetUp "1"]');
    headerLines.push(`[FEN "${sanitize(initialFen)}"]`);
  }
  const headers = headerLines.join('\n');

  const tokens: string[] = [];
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

  tokens.push(result || '*');
  return `${headers}\n\n${tokens.join(' ')}\n`;
}
