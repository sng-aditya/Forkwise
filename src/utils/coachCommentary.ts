import type { MoveClassification } from '../types/chess';
import type { CoachFactType, VerifiedFact } from './coachFacts';

export interface CoachCommentaryItem {
  ply: number;
  text: string;
  caption: string;
  highlights: string[];
  arrows: Array<{ from: string; to: string; color: string }>;
  line: string[];
  priority: 'high' | 'medium' | 'low';
  factsUsed: VerifiedFact['type'][];
}

export interface BuildCoachCommentaryInput {
  ply: number;
  moveSan: string;
  moveUci: string;
  classification: MoveClassification | 'clean';
  facts: VerifiedFact[];
  bestMoveSan?: string;
  bestMoveUci?: string;
  engineLine?: string[];
  isTurningPoint?: boolean;
  lastTemplateKey?: string | null;
}

export interface BuildCoachCommentaryResult {
  item: CoachCommentaryItem;
  lastTemplateKey: string;
}

export interface CoachSummaryInput {
  result?: string | null;
  opening?: string | { eco?: string; name?: string } | null;
  counts: {
    blunders: number;
    mistakes: number;
    inaccuracies: number;
    best?: number;
  };
  accuracy?: number | 'incomplete' | null;
  biggestTurningPoint?: {
    ply: number;
    moveSan: string;
    side?: 'white' | 'black';
    swingWc?: number | null;
    bestMoveSan?: string | null;
  } | null;
  improvementThemes?: string[];
}

export interface CoachSummary {
  coachName: 'Sage';
  intro: string;
  body: string;
  accuracyLabel: string;
  turningPointText: string | null;
  themes: string[];
}

const ARROW_COLORS = {
  best: '#22c55e',
  played: '#ef4444',
  tactic: '#f59e0b',
} as const;

const FACT_PRIORITY: readonly CoachFactType[] = [
  'checkmate',
  'missed_mate',
  'allowed_mate',
  'stalemate',
  'draw',
  'fork',
  'pin',
  'skewer',
  'hanging_piece',
  'only_good_move',
  'promotion',
  'check',
  'castling',
  'capture',
  'material_change',
  'passed_pawn',
  'open_file',
  'development',
  'book',
];

const FACT_TEMPLATES: Record<CoachFactType, readonly string[]> = {
  checkmate: [
    '{san} delivers checkmate.',
    'That is checkmate with {san}.',
  ],
  check: [
    '{san} gives check.',
    '{san} puts the king in check.',
  ],
  stalemate: [
    '{san} leads to stalemate.',
    'No legal moves remain after {san} — stalemate.',
  ],
  draw: [
    '{san} ends the game in a draw.',
    'The position is drawn after {san}.',
  ],
  capture: [
    '{san} captures the {p1} on {sq0}.',
    'The {p0} takes the {p1} on {sq0}.',
  ],
  castling: [
    '{san} castles to tuck the king away.',
    '{san} completes castling ({ev0}).',
  ],
  promotion: [
    '{san} promotes the pawn to a {p1} on {sq0}.',
    'A pawn reaches {sq0} and becomes a {p1}.',
  ],
  fork: [
    '{san} creates a fork: {ev0}.',
    'Double attack after {san} — {ev0}.',
  ],
  pin: [
    '{san} sets up a pin ({ev0}).',
    'Nice line tactic: {ev0}.',
  ],
  skewer: [
    '{san} lands a skewer ({ev0}).',
    'After {san}, {ev0}.',
  ],
  hanging_piece: [
    'Heads up: {ev0}.',
    'Careful — {ev0}.',
  ],
  material_change: [
    '{ev0}.',
    'After {san}, {ev0}.',
  ],
  missed_mate: [
    '{san} misses a forced mate ({ev0}).',
    'There was a forced mate here — {ev0}.',
  ],
  allowed_mate: [
    '{san} allows a forced mate ({ev0}).',
    'Watch out: {ev0}.',
  ],
  only_good_move: [
    '{san} was the only move that keeps things together.',
    'Precision matters here: {san} stands well above the alternatives.',
  ],
  development: [
    '{ev0}.',
    '{san} gets the {p0} into the game on {sq1}.',
  ],
  passed_pawn: [
    '{san} creates a passed pawn on {sq0}.',
    'The pawn on {sq0} is now passed.',
  ],
  open_file: [
    '{ev0}.',
    '{san} places the {p0} on the open file.',
  ],
  book: [
    '{san} follows opening theory.',
    '{san} is a known book move.',
  ],
};

const JUDGEMENT_OPENERS: Record<string, readonly string[]> = {
  blunder: [
    'Tough miss with {san}.',
    '{san} swings the game sharply.',
    'That one hurts — {san} drops major ground.',
  ],
  mistake: [
    '{san} gives away a real chunk of advantage.',
    'A slip with {san}.',
    '{san} is less accurate here.',
  ],
  inaccuracy: [
    '{san} is playable, though a touch imprecise.',
    'Small wobble with {san}.',
  ],
  routine: [
    '{san} keeps the game moving.',
    'Solid play with {san}.',
    '{san} stays on track.',
  ],
};

const ROUTINE_EMPTY_FACT_LINES: readonly string[] = [
  '{san} keeps the position steady.',
  'Quiet move: {san}.',
  '{san} maintains the balance.',
];

function fillTemplate(
  template: string,
  moveSan: string,
  fact?: VerifiedFact
): string {
  return template
    .replaceAll('{san}', moveSan)
    .replaceAll('{p0}', fact?.pieces[0] ?? 'piece')
    .replaceAll('{p1}', fact?.pieces[1] ?? 'piece')
    .replaceAll('{sq0}', fact?.squares[0] ?? '')
    .replaceAll('{sq1}', fact?.squares[1] ?? '')
    .replaceAll('{ev0}', fact?.evidence[0] ?? '');
}

function pickNonRepeatingTemplate(
  groupKey: string,
  templates: readonly string[],
  seed: number,
  lastTemplateKey?: string | null
): { text: string; key: string } {
  if (templates.length === 0) {
    return { text: '', key: `${groupKey}:0` };
  }
  let idx = Math.abs(seed) % templates.length;
  let candidateKey = `${groupKey}:${idx}`;
  if (templates.length > 1 && candidateKey === lastTemplateKey) {
    idx = (idx + 1) % templates.length;
    candidateKey = `${groupKey}:${idx}`;
  }
  return { text: templates[idx], key: candidateKey };
}

function determinePriority(
  classification: MoveClassification | 'clean',
  facts: VerifiedFact[],
  isTurningPoint?: boolean
): 'high' | 'medium' | 'low' {
  if (
    isTurningPoint ||
    classification === 'blunder' ||
    facts.some((f) => f.type === 'missed_mate' || f.type === 'allowed_mate' || f.type === 'checkmate')
  ) {
    return 'high';
  }
  if (classification === 'mistake' || classification === 'inaccuracy') {
    return 'medium';
  }
  return 'low';
}

function orderFactsByPriority(facts: VerifiedFact[]): VerifiedFact[] {
  return [...facts].sort((a, b) => {
    const ai = FACT_PRIORITY.indexOf(a.type);
    const bi = FACT_PRIORITY.indexOf(b.type);
    return (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi);
  });
}

function uniqueStrings(values: string[]): string[] {
  return Array.from(new Set(values.filter(Boolean)));
}

/**
 * Generates concise, strictly fact-grounded commentary from Sage (no LLM, zero API keys).
 * Every factual claim in `text` maps directly to a verified fact in `factsUsed`.
 */
export function buildCoachCommentary(
  input: BuildCoachCommentaryInput
): BuildCoachCommentaryResult {
  const {
    ply,
    moveSan,
    moveUci,
    classification,
    facts,
    bestMoveSan,
    bestMoveUci,
    engineLine = [],
    isTurningPoint = false,
    lastTemplateKey = null,
  } = input;

  const priority = determinePriority(classification, facts, isTurningPoint);
  const orderedFacts = orderFactsByPriority(facts);
  const factTypesAvailable = new Set<CoachFactType>(facts.map((f) => f.type));

  const sentences: string[] = [];
  const usedFacts = new Set<CoachFactType>();
  let currentLastKey = lastTemplateKey;

  const maxFacts = priority === 'high' ? 2 : priority === 'medium' ? 1 : 1;

  if (priority === 'high') {
    const openerGroup =
      classification === 'blunder' ? 'blunder' : classification === 'mistake' ? 'mistake' : 'routine';
    if (classification === 'blunder' || classification === 'mistake') {
      const picked = pickNonRepeatingTemplate(
        `opener:${openerGroup}`,
        JUDGEMENT_OPENERS[openerGroup],
        ply,
        currentLastKey
      );
      currentLastKey = picked.key;
      sentences.push(fillTemplate(picked.text, moveSan));
    }
  } else if (priority === 'medium') {
    const openerGroup = classification === 'mistake' ? 'mistake' : 'inaccuracy';
    const picked = pickNonRepeatingTemplate(
      `opener:${openerGroup}`,
      JUDGEMENT_OPENERS[openerGroup],
      ply,
      currentLastKey
    );
    currentLastKey = picked.key;
    sentences.push(fillTemplate(picked.text, moveSan));
  }

  for (const fact of orderedFacts.slice(0, maxFacts)) {
    const templates = FACT_TEMPLATES[fact.type];
    const picked = pickNonRepeatingTemplate(
      `fact:${fact.type}`,
      templates,
      ply + fact.type.length,
      currentLastKey
    );
    currentLastKey = picked.key;
    const rendered = fillTemplate(picked.text, moveSan, fact).trim();
    if (rendered && factTypesAvailable.has(fact.type)) {
      sentences.push(rendered);
      usedFacts.add(fact.type);
    }
  }

  if (sentences.length === 0) {
    const picked = pickNonRepeatingTemplate(
      'empty:routine',
      ROUTINE_EMPTY_FACT_LINES,
      ply,
      currentLastKey
    );
    currentLastKey = picked.key;
    sentences.push(fillTemplate(picked.text, moveSan));
  }

  const showBetterLine =
    (priority === 'high' || classification === 'mistake') &&
    Boolean(bestMoveSan) &&
    bestMoveSan !== moveSan;

  if (showBetterLine && bestMoveSan) {
    if (priority === 'high' && engineLine.length > 0) {
      sentences.push(`Better was ${bestMoveSan} (line: ${engineLine.slice(0, 4).join(' ')}).`);
    } else {
      sentences.push(`Better was ${bestMoveSan}.`);
    }
  }

  const highlights = uniqueStrings(
    orderedFacts.slice(0, maxFacts).flatMap((f) => f.squares)
  );
  if (highlights.length === 0 && moveUci.length >= 4) {
    highlights.push(moveUci.slice(2, 4));
  }

  const arrows: Array<{ from: string; to: string; color: string }> = [];
  if (showBetterLine && bestMoveUci && bestMoveUci.length >= 4) {
    arrows.push({
      from: bestMoveUci.slice(0, 2),
      to: bestMoveUci.slice(2, 4),
      color: ARROW_COLORS.best,
    });
  }
  if (moveUci.length >= 4 && (priority === 'high' || usedFacts.has('fork') || usedFacts.has('pin') || usedFacts.has('skewer'))) {
    arrows.push({
      from: moveUci.slice(0, 2),
      to: moveUci.slice(2, 4),
      color: priority === 'high' ? ARROW_COLORS.played : ARROW_COLORS.tactic,
    });
  }

  const text = sentences.join(' ');
  const caption = sentences[0] ?? moveSan;

  return {
    item: {
      ply,
      text,
      caption,
      highlights,
      arrows,
      line: priority === 'high' ? engineLine.slice(0, 5) : [],
      priority,
      factsUsed: Array.from(usedFacts),
    },
    lastTemplateKey: currentLastKey ?? '',
  };
}

function formatOpening(opening: CoachSummaryInput['opening']): string | null {
  if (!opening) return null;
  if (typeof opening === 'string') return opening.trim() || null;
  const parts = [opening.eco, opening.name].filter(Boolean).map((p) => String(p).trim());
  return parts.length > 0 ? parts.join(' ') : null;
}

/**
 * Builds Sage's post-game summary strictly from real game data.
 * Uses "incomplete" when accuracy is missing or explicitly marked incomplete.
 */
export function buildCoachSummary(input: CoachSummaryInput): CoachSummary {
  const {
    result,
    opening,
    counts,
    accuracy,
    biggestTurningPoint,
    improvementThemes = [],
  } = input;

  const openingLabel = formatOpening(opening);
  const accuracyLabel =
    typeof accuracy === 'number' && Number.isFinite(accuracy)
      ? `${accuracy.toFixed(1)}%`
      : 'incomplete';

  const introParts: string[] = [];
  if (result && result !== '*') {
    introParts.push(`Result: ${result}.`);
  }
  if (openingLabel) {
    introParts.push(`Opening: ${openingLabel}.`);
  }
  const intro =
    introParts.length > 0
      ? `Sage here — quick recap. ${introParts.join(' ')}`
      : 'Sage here — quick recap of the game.';

  const countLine = `Accuracy: ${accuracyLabel}. Counts: ${counts.blunders} blunder${
    counts.blunders === 1 ? '' : 's'
  }, ${counts.mistakes} mistake${counts.mistakes === 1 ? '' : 's'}, ${
    counts.inaccuracies
  } inaccurac${counts.inaccuracies === 1 ? 'y' : 'ies'}.`;

  let turningPointText: string | null = null;
  if (biggestTurningPoint) {
    const moveNum = Math.ceil(biggestTurningPoint.ply / 2);
    const sideLabel = biggestTurningPoint.side ? `${biggestTurningPoint.side}'s ` : '';
    const swing =
      typeof biggestTurningPoint.swingWc === 'number' && Number.isFinite(biggestTurningPoint.swingWc)
        ? ` (${(Math.abs(biggestTurningPoint.swingWc) * 100).toFixed(0)}% winning-chances swing)`
        : '';
    const better = biggestTurningPoint.bestMoveSan
      ? ` ${biggestTurningPoint.bestMoveSan} was better.`
      : '';
    turningPointText = `Biggest turning point: move ${moveNum}, ${sideLabel}${biggestTurningPoint.moveSan}${swing}.${better}`;
  }

  const derivedThemes: string[] = [];
  for (const theme of improvementThemes) {
    const trimmed = theme.trim();
    if (trimmed && !derivedThemes.includes(trimmed)) {
      derivedThemes.push(trimmed);
    }
    if (derivedThemes.length >= 2) break;
  }

  if (derivedThemes.length === 0) {
    if (counts.blunders > 0) {
      derivedThemes.push('Check for undefended pieces and forcing replies before moving.');
    }
    if (derivedThemes.length < 2 && counts.mistakes > 0) {
      derivedThemes.push('Compare candidate moves on key turning points.');
    }
  }

  const themes = derivedThemes.slice(0, 2);
  const bodyParts = [countLine];
  if (turningPointText) bodyParts.push(turningPointText);
  if (themes.length > 0) {
    bodyParts.push(`Focus next: ${themes.join(' ')}`);
  }

  return {
    coachName: 'Sage',
    intro,
    body: bodyParts.join(' '),
    accuracyLabel,
    turningPointText,
    themes,
  };
}
