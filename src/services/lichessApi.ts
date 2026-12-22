import { Chess } from 'chess.js';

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

/**
 * Fetches live Masters opening statistics from the free public Lichess Explorer API.
 * https://explorer.lichess.ovh/masters
 */
export async function fetchMastersOpeningExplorer(
  fen: string
): Promise<MastersExplorerResult | null> {
  try {
    const url = `https://explorer.lichess.ovh/masters?fen=${encodeURIComponent(fen)}`;
    const res = await fetch(url, { headers: { Accept: 'application/json' } });
    if (!res.ok) return null;
    const data = (await res.json()) as MastersExplorerResult;
    return data;
  } catch {
    return null;
  }
}

/**
 * Fetches today's real verified puzzle from Lichess public Daily Puzzle API.
 * https://lichess.org/api/puzzle/daily
 */
export async function fetchLichessDailyPuzzle(): Promise<LichessDailyPuzzle | null> {
  try {
    const res = await fetch('https://lichess.org/api/puzzle/daily', {
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      game: { id: string; pgn: string; players?: Array<{ name: string }> };
      puzzle: {
        id: string;
        rating: number;
        plays: number;
        solution: string[];
        themes: string[];
        initialPly: number;
      };
    };

    const chess = new Chess();
    chess.loadPgn(data.game.pgn);
    const history = chess.history({ verbose: true });

    const replay = new Chess();
    for (let i = 0; i <= data.puzzle.initialPly && i < history.length; i++) {
      replay.move(history[i].san);
    }

    const whiteName = data.game.players?.[0]?.name || 'White';
    const blackName = data.game.players?.[1]?.name || 'Black';

    return {
      id: data.puzzle.id,
      fen: replay.fen(),
      solutionUci: data.puzzle.solution,
      rating: data.puzzle.rating,
      plays: data.puzzle.plays,
      themes: data.puzzle.themes || [],
      playerColor: replay.turn(),
      eventLabel: `Lichess Daily Puzzle (${whiteName} vs ${blackName})`,
    };
  } catch {
    return null;
  }
}

/**
 * Fetches Lichess public cloud Stockfish evaluation cache when available.
 */
export async function fetchLichessCloudEval(fen: string): Promise<{
  depth: number;
  pvs: Array<{ moves: string; cp?: number; mate?: number }>;
} | null> {
  try {
    const url = `https://lichess.org/api/cloud-eval?fen=${encodeURIComponent(fen)}&multiPv=3`;
    const res = await fetch(url, { headers: { Accept: 'application/json' } });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}
