import type {
  AnalyzedMove,
  ExplanationLevel,
  SavedGame,
} from '../types/chess';

export interface WeaknessInsight {
  id: string;
  title: string;
  description: string;
  count: number;
  severity: 'high' | 'medium' | 'low';
  examples: Array<{
    gameId: string;
    gameLabel: string;
    plyNumber: number;
    moveSan: string;
    bestMoveSan: string;
    fenBefore: string;
    classification: AnalyzedMove['moveClassification'];
  }>;
}

export interface TrainingPuzzle {
  id: string;
  gameId: string;
  gameLabel: string;
  moveNumber: number;
  playerColor: 'w' | 'b';
  playedSan: string;
  bestMoveUci: string;
  bestMoveSan: string;
  fenBefore: string;
  classification: AnalyzedMove['moveClassification'];
  cpLoss: number;
  reason: string;
}

export interface ChessFingerprint {
  gamesCount: number;
  metrics: Array<{
    id: string;
    label: string;
    score: number; // 0..100
    summary: string;
    color: string;
  }>;
}

export function computeChessFingerprint(games: SavedGame[]): ChessFingerprint | null {
  const analyzed = games.filter((g) => g.analysisSummary !== null);
  if (analyzed.length === 0) return null;

  let openSum = 0, openN = 0;
  let midSum = 0, midN = 0;
  let endSum = 0, endN = 0;
  let totalMoves = 0;
  let blunders = 0;
  let misses = 0;
  let sharpMoves = 0;

  for (const g of analyzed) {
    const s = g.analysisSummary!;
    if (s.phasePerformance.opening.whiteAcc !== null) { openSum += s.phasePerformance.opening.whiteAcc; openN++; }
    if (s.phasePerformance.opening.blackAcc !== null) { openSum += s.phasePerformance.opening.blackAcc; openN++; }
    if (s.phasePerformance.middlegame.whiteAcc !== null) { midSum += s.phasePerformance.middlegame.whiteAcc; midN++; }
    if (s.phasePerformance.middlegame.blackAcc !== null) { midSum += s.phasePerformance.middlegame.blackAcc; midN++; }
    if (s.phasePerformance.endgame.whiteAcc !== null) { endSum += s.phasePerformance.endgame.whiteAcc; endN++; }
    if (s.phasePerformance.endgame.blackAcc !== null) { endSum += s.phasePerformance.endgame.blackAcc; endN++; }

    totalMoves += s.moves.length;
    blunders += s.whiteCounts.blunder + s.blackCounts.blunder;
    misses += s.whiteCounts.miss + s.blackCounts.miss;
    sharpMoves += s.whiteCounts.brilliant + s.blackCounts.brilliant + s.whiteCounts.great + s.blackCounts.great;
  }

  const openingScore = openN ? Math.round(openSum / openN) : 50;
  const middlegameScore = midN ? Math.round(midSum / midN) : 50;
  const endgameScore = endN ? Math.round(endSum / endN) : 50;
  const blunderRate = totalMoves ? blunders / totalMoves : 0;
  const safetyScore = Math.max(10, Math.min(100, Math.round(100 - blunderRate * 450)));
  const missRate = totalMoves ? misses / totalMoves : 0;
  const tacticsScore = Math.max(10, Math.min(100, Math.round(90 - missRate * 400 + sharpMoves * 2)));

  const labelFor = (val: number, high: string, mid: string, low: string) =>
    val >= 82 ? high : val >= 65 ? mid : low;

  return {
    gamesCount: analyzed.length,
    metrics: [
      {
        id: 'opening',
        label: 'Opening Preparation',
        score: openingScore,
        summary: labelFor(openingScore, 'Strong opening foundation', 'Solid early play', 'Needs opening study'),
        color: '#f59e0b',
      },
      {
        id: 'tactics',
        label: 'Tactical Alertness',
        score: tacticsScore,
        summary: labelFor(tacticsScore, 'Spots forcing chances', 'Reliable tactics', 'Misses tactical resources'),
        color: '#10b981',
      },
      {
        id: 'safety',
        label: 'Blunder Resistance',
        score: safetyScore,
        summary: labelFor(safetyScore, 'Very disciplined calculation', 'Moderate blunder rate', 'Blunders decide games'),
        color: '#38bdf8',
      },
      {
        id: 'middlegame',
        label: 'Middlegame Play',
        score: middlegameScore,
        summary: labelFor(middlegameScore, 'Handles complex positions well', 'Balanced middlegame', 'Struggles in middlegame'),
        color: '#8b5cf6',
      },
      {
        id: 'endgame',
        label: 'Endgame Conversion',
        score: endgameScore,
        summary: labelFor(endgameScore, 'Strong endgame technique', 'Serviceable endgames', 'Endgame needs practice'),
        color: '#f43f5e',
      },
    ],
  };
}

export function getMoveLearningTip(move: AnalyzedMove): string {
  switch (move.moveClassification) {
    case 'brilliant':
      return 'Sound sacrifices succeed when they strip king safety, deflect defenders, or force material recovery.';
    case 'great':
      return 'In critical positions, pause to calculate the single move that holds everything together.';
    case 'miss':
      return 'Before making a quiet move, always scan forcing checks, captures, and threats.';
    case 'blunder':
      return 'Run a quick blunder check: is your moved piece safe, and what new square did it stop defending?';
    case 'mistake':
      return 'Compare your candidate move against the opponent’s strongest reply before committing.';
    case 'inaccuracy':
      return 'Small positional slips add up; prioritize piece activity and central control.';
    case 'book':
      return 'Opening theory emphasizes rapid development, central pawns, and early castling.';
    default:
      return 'Maintain coordination and look for your opponent’s most active counterplay.';
  }
}

export function formatExplanationByLevel(
  move: AnalyzedMove,
  level: ExplanationLevel
): string {
  const best = move.bestMoveSan || 'the top move';
  const evalAfterPawns = (move.evaluationAfter / 100).toFixed(2);
  const lossPawns = (move.evaluationLoss / 100).toFixed(2);
  const epLossPct = (move.expectedPointsLoss * 100).toFixed(1);

  if (level === 'beginner') {
    if (move.moveClassification === 'brilliant') {
      return `Awesome idea! ${move.sanNotation} gives up a piece to create a winning attack.`;
    }
    if (move.moveClassification === 'great') {
      return `Nice find! ${move.sanNotation} was the only move that kept your position safe.`;
    }
    if (move.moveClassification === 'book') {
      return `${move.sanNotation} is a well-known opening move — good start!`;
    }
    if (move.moveClassification === 'best' || move.moveClassification === 'excellent') {
      return `Great choice! Keep looking for active pieces and safe king moves.`;
    }
    if (move.moveClassification === 'good') {
      return `Solid move. Next time check if ${best} creates a stronger threat.`;
    }
    if (move.moveClassification === 'miss') {
      return `You had a winning chance with ${best}! Always check checks, captures, and threats first.`;
    }
    if (move.moveClassification === 'blunder') {
      return `Oops! ${move.sanNotation} gave your opponent a big advantage. Playing ${best} kept things much safer.`;
    }
    return `${move.sanNotation} slipped slightly. Look at ${best} to keep your pieces better protected.`;
  }

  if (level === 'advanced') {
    return `${move.tacticalReason} [ΔEP: -${epLossPct}% | ΔEval: -${lossPawns} cp | Eval after: ${evalAfterPawns} | Depth: ${move.engineDepth}]`;
  }

  return move.tacticalReason;
}

export function extractTrainingPuzzles(games: SavedGame[]): TrainingPuzzle[] {
  const puzzles: TrainingPuzzle[] = [];

  for (const game of games) {
    const summary = game.analysisSummary;
    if (!summary) continue;

    for (const m of summary.moves) {
      if (
        (m.moveClassification === 'blunder' ||
          m.moveClassification === 'mistake' ||
          m.moveClassification === 'miss') &&
        m.bestMoveUci &&
        m.bestMoveUci.length >= 4
      ) {
        puzzles.push({
          id: `${game.id}-ply-${m.plyNumber}`,
          gameId: game.id,
          gameLabel: `${game.white} vs ${game.black}`,
          moveNumber: m.moveNumber,
          playerColor: m.playerColor,
          playedSan: m.sanNotation,
          bestMoveUci: m.bestMoveUci,
          bestMoveSan: m.bestMoveSan,
          fenBefore: m.fenBefore,
          classification: m.moveClassification,
          cpLoss: m.evaluationLoss,
          reason: m.tacticalReason,
        });
      }
    }
  }

  // Sort biggest learning opportunities first
  return puzzles.sort((a, b) => b.cpLoss - a.cpLoss);
}

export function computeWeaknessInsights(games: SavedGame[]): WeaknessInsight[] {
  const analyzed = games.filter((g) => g.analysisSummary !== null);
  if (analyzed.length === 0) return [];

  const blunderExamples: WeaknessInsight['examples'] = [];
  const missExamples: WeaknessInsight['examples'] = [];
  const openingExamples: WeaknessInsight['examples'] = [];
  const endgameExamples: WeaknessInsight['examples'] = [];
  const middlegameExamples: WeaknessInsight['examples'] = [];

  for (const g of analyzed) {
    const s = g.analysisSummary!;
    const label = `${g.white} vs ${g.black}`;

    for (const m of s.moves) {
      const ex = {
        gameId: g.id,
        gameLabel: label,
        plyNumber: m.plyNumber,
        moveSan: m.sanNotation,
        bestMoveSan: m.bestMoveSan,
        fenBefore: m.fenBefore,
        classification: m.moveClassification,
      };

      if (m.moveClassification === 'blunder') blunderExamples.push(ex);
      if (m.moveClassification === 'miss') missExamples.push(ex);

      if (
        m.moveClassification === 'inaccuracy' ||
        m.moveClassification === 'mistake' ||
        m.moveClassification === 'blunder'
      ) {
        if (m.plyNumber <= Math.max(s.lastBookPly, 12)) {
          openingExamples.push(ex);
        } else if (m.plyNumber >= Math.max(s.moves.length - 16, 40)) {
          endgameExamples.push(ex);
        } else {
          middlegameExamples.push(ex);
        }
      }
    }
  }

  const insights: WeaknessInsight[] = [
    {
      id: 'blunders',
      title: 'Severe Blunders & Hanging Material',
      description:
        'Positions where a single move caused a large expected-points drop. Practice blunder-checking before releasing a piece.',
      count: blunderExamples.length,
      severity: blunderExamples.length >= 3 ? 'high' : blunderExamples.length >= 1 ? 'medium' : 'low',
      examples: blunderExamples.slice(0, 4),
    },
    {
      id: 'misses',
      title: 'Missed Tactical Opportunities',
      description:
        'Moments where the opponent allowed a decisive tactic or winning advantage that went unpunished.',
      count: missExamples.length,
      severity: missExamples.length >= 2 ? 'high' : missExamples.length >= 1 ? 'medium' : 'low',
      examples: missExamples.slice(0, 4),
    },
    {
      id: 'opening',
      title: 'Opening Development & Theory',
      description:
        'Early inaccuracies and mistakes (first 6+ moves). Focusing on centre control and king safety stabilizes your games.',
      count: openingExamples.length,
      severity: openingExamples.length >= 4 ? 'high' : openingExamples.length >= 2 ? 'medium' : 'low',
      examples: openingExamples.slice(0, 4),
    },
    {
      id: 'middlegame',
      title: 'Middlegame Tactical Accuracy',
      description:
        'Errors during complex piece battles. Review candidate moves and opponent counterplay.',
      count: middlegameExamples.length,
      severity: middlegameExamples.length >= 5 ? 'high' : middlegameExamples.length >= 2 ? 'medium' : 'low',
      examples: middlegameExamples.slice(0, 4),
    },
    {
      id: 'endgame',
      title: 'Endgame Conversion & Precision',
      description:
        'Inaccuracies in the final phase of the game where king activity and calculation matter most.',
      count: endgameExamples.length,
      severity: endgameExamples.length >= 3 ? 'high' : endgameExamples.length >= 1 ? 'medium' : 'low',
      examples: endgameExamples.slice(0, 4),
    },
  ];

  return insights.filter((i) => i.count > 0).sort((a, b) => b.count - a.count);
}
