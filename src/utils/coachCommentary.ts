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

export type PlayerPerspective = 'w' | 'b' | 'neutral';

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
  playerPerspective?: PlayerPerspective;
  playerColor?: 'w' | 'b';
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
  playerPerspective?: PlayerPerspective;
  playerColor?: 'w' | 'b';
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

type PerspectiveRole = 'user' | 'opponent' | 'white' | 'black';

interface PerspectiveTokens {
  role: PerspectiveRole;
  subj: string;
  subjLower: string;
  poss: string;
  played: string;
  playedLower: string;
  pronoun: string;
  pronounCap: string;
}

function resolvePerspective(
  perspective: PlayerPerspective | undefined,
  playerColor: 'w' | 'b' | undefined,
  ply: number
): PerspectiveTokens {
  const moveSide: 'w' | 'b' = playerColor ?? (ply % 2 === 1 ? 'w' : 'b');
  if (perspective === 'w' || perspective === 'b') {
    if (moveSide === perspective) {
      return {
        role: 'user',
        subj: 'You',
        subjLower: 'you',
        poss: 'your',
        played: 'You played',
        playedLower: 'you played',
        pronoun: 'you',
        pronounCap: 'You',
      };
    }
    return {
      role: 'opponent',
      subj: 'Your opponent',
      subjLower: 'your opponent',
      poss: 'their',
      played: 'Your opponent played',
      playedLower: 'your opponent played',
      pronoun: 'they',
      pronounCap: 'They',
    };
  }
  if (moveSide === 'w') {
    return {
      role: 'white',
      subj: 'White',
      subjLower: 'White',
      poss: "White's",
      played: 'White played',
      playedLower: 'White played',
      pronoun: 'White',
      pronounCap: 'White',
    };
  }
  return {
    role: 'black',
    subj: 'Black',
    subjLower: 'Black',
    poss: "Black's",
    played: 'Black responded with',
    playedLower: 'Black responded with',
    pronoun: 'Black',
    pronounCap: 'Black',
  };
}

const FACT_TEMPLATES: Record<CoachFactType, readonly string[]> = {
  checkmate: [
    '{played} {san} — checkmate to finish the game.',
    'That seals it: checkmate with {san}.',
  ],
  check: [
    '{san} gives check and asks the king a question.',
    '{san} steps in with check.',
  ],
  stalemate: [
    '{san} leads to stalemate — no legal moves are left.',
    'After {san}, the king has no legal squares, so it ends in stalemate.',
  ],
  draw: [
    '{san} wraps things up in a draw.',
    'Everything settles into a draw after {san}.',
  ],
  capture: [
    '{san} picks up the {p1} on {sq0}.',
    'The {p0} takes the {p1} on {sq0}.',
  ],
  castling: [
    '{san} tucks the king safely away and brings the rook into play.',
    '{san} gets the king castled — {ev0}.',
  ],
  promotion: [
    '{san} promotes the pawn into a brand-new {p1} on {sq0}.',
    'The pawn completes its journey on {sq0} and becomes a {p1}.',
  ],
  fork: [
    '{san} finds a lovely fork — {ev0}.',
    'Nice double attack with {san} — {ev0}.',
  ],
  pin: [
    '{san} sets up a clever pin — {ev0}.',
    'Good eye along the line: {ev0}.',
  ],
  skewer: [
    '{san} lands a sharp skewer — {ev0}.',
    'After {san}, a neat skewer appears — {ev0}.',
  ],
  hanging_piece: [
    'Just watch this square — {ev0}.',
    'Keep an eye on piece safety here: {ev0}.',
  ],
  material_change: [
    '{ev0}.',
    'After {san}, {ev0}.',
  ],
  missed_mate: [
    'There was a forced checkmate available here — {ev0}.',
    'A decisive finish slipped by: {ev0}.',
  ],
  allowed_mate: [
    'Careful — this opens up a forced checkmate: {ev0}.',
    'Watch the king closely here — {ev0}.',
  ],
  only_good_move: [
    'That was the only move — exactly what I would have played.',
    'Composure pays off — {san} is the one move that holds everything together.',
  ],
  development: [
    '{ev0}.',
    '{san} brings the {p0} into the game on {sq1}.',
  ],
  passed_pawn: [
    '{san} creates a dangerous passed pawn on {sq0}.',
    'That pawn on {sq0} now has an open path forward.',
  ],
  open_file: [
    '{ev0}.',
    '{san} gives the {p0} room to breathe on the open file.',
  ],
  book: [
    '{san} follows classic opening theory.',
    '{san} is a trusted book move.',
  ],
};

const FACT_TEMPLATES_BY_ROLE: Partial<
  Record<PerspectiveRole, Partial<Record<CoachFactType, readonly string[]>>>
> = {
  user: {
    checkmate: [
      'Well played! You delivered checkmate with {san} to finish the game.',
      'That seals it — checkmate with {san}, nicely done.',
    ],
    only_good_move: [
      'That was the only move — exactly what I would have played.',
      'Composure pays off — {san} is the one move that keeps your position together.',
    ],
    hanging_piece: [
      'Just watch your piece safety here — {ev0}.',
      'Keep an eye on this square — {ev0}.',
    ],
    allowed_mate: [
      'Careful — this lets your opponent force checkmate: {ev0}.',
      'Watch your king closely here — {ev0}.',
    ],
    missed_mate: [
      'You had a forced checkmate right here — {ev0}.',
      'A decisive finish slipped by — {ev0}.',
    ],
  },
  opponent: {
    checkmate: [
      'Your opponent found checkmate with {san}.',
      'That seals it for them — checkmate with {san}.',
    ],
    only_good_move: [
      'They found the only move — {san} is the lone try that holds their position together.',
      'Your opponent stayed composed and found {san}, the only move that holds.',
    ],
    hanging_piece: [
      'Notice the loose piece here — {ev0}.',
      'Your opponent leaves a target on the board — {ev0}.',
    ],
    allowed_mate: [
      'Your opponent opened up a forced checkmate — {ev0}.',
      'This gives you a winning attack: {ev0}.',
    ],
    missed_mate: [
      'Your opponent missed a forced checkmate here — {ev0}.',
      'A big break for you — they missed {ev0}.',
    ],
  },
};

type JudgedKey =
  | 'blunder'
  | 'miss'
  | 'mistake'
  | 'inaccuracy'
  | 'brilliant'
  | 'great'
  | 'best'
  | 'excellent'
  | 'good'
  | 'book'
  | 'routine';

const JUDGEMENT_OPENERS_USER: Record<JudgedKey, readonly string[]> = {
  blunder: [
    'Easy to miss over the board, though {san} shifts things sharply.',
    'Tough moment with {san} — it lets a big chance slip, so it is a great spot to pause and learn.',
    '{san} swings the evaluation quite a bit — let us check a steadier idea together.',
    'Positions like this punish small oversights, and {san} gives them real momentum.',
    'You were playing with intent, but {san} leaves a tactical gap they can seize.',
  ],
  miss: [
    'Oh, so close — you missed a golden opportunity with {san}.',
    'A strong chance was sitting right there, though {san} walks past it.',
    'You had the initiative within reach, but {san} lets them off the hook.',
  ],
  mistake: [
    '{san} lets a real slice of advantage slip, though your game is far from over.',
    'A small stumble with {san} — worth comparing your alternatives here.',
    '{san} is a bit less accurate in a delicate spot.',
    'Solid instincts, though {san} gives your opponent a little more breathing room than needed.',
    '{san} eases the pressure slightly — a sharper reply kept them on the back foot.',
  ],
  inaccuracy: [
    '{san} is completely playable, just a touch imprecise.',
    'Not a bad idea with {san}, though a slightly tidier move was there.',
    'A gentle nudge here — {san} leaves a little extra on the table.',
    'Nothing alarming about {san}, just a subtle chance to squeeze out a bit more.',
    '{san} keeps things steady, while another option tightens your grip on the position.',
  ],
  brilliant: [
    'What a find — {san} is brilliant!',
    'Lovely imagination — I love {san} here.',
  ],
  great: [
    'What a find! Only a sharp eye spots {san}.',
    'Sharp calculation — {san} is a great move.',
  ],
  best: [
    'Spot on — {san} is the strongest move here.',
    'Nicely played — {san} is the top choice.',
    'Clean move — {san} hits the mark.',
  ],
  excellent: [
    'Very solid choice with {san}.',
    'Good eye — {san} keeps you right on track.',
  ],
  good: [
    'A sensible, steady move with {san}.',
    'Nothing wrong with {san} — calm and practical.',
  ],
  book: [
    'Good opening habits — {san} is right out of theory.',
    'Smooth sailing in the opening with {san}.',
  ],
  routine: [
    '{san} keeps your game flowing nicely.',
    'Steady play with {san}.',
    '{san} keeps things balanced.',
  ],
};

const JUDGEMENT_OPENERS_OPPONENT: Record<JudgedKey, readonly string[]> = {
  blunder: [
    'That is a big opening for you — your opponent played {san}, which shifts the game sharply.',
    'Easy to miss over the board, and {san} gives you a real chance to seize.',
    'Your opponent stumbled with {san}, swinging the balance sharply your way.',
  ],
  miss: [
    'A lucky break for you — they missed a golden chance with {san}.',
    'Your opponent walked past a strong tactic with {san}.',
  ],
  mistake: [
    'Your opponent slipped slightly with {san}, giving you an opening.',
    'A small stumble from them with {san} — worth seeing how to punish it.',
    '{san} is a bit imprecise in a delicate spot for your opponent.',
  ],
  inaccuracy: [
    'Your opponent played {san} — completely playable, just a touch imprecise.',
    'Not a bad try with {san}, though they left a slightly tidier move on the board.',
    '{san} gives you a tiny bit of breathing room.',
  ],
  brilliant: [
    'Credit to your opponent — {san} is a brilliant find.',
    'Impressive imagination from them with {san}.',
  ],
  great: [
    'Credit to your opponent — only a sharp eye spots {san}.',
    'Sharp calculation from them with {san}.',
  ],
  best: [
    'Your opponent played accurately — {san} is the strongest move here.',
    'Strong reply from them with {san}.',
    'No slip there — {san} hits the mark.',
  ],
  excellent: [
    'Solid choice from your opponent with {san}.',
    'They stayed right on track with {san}.',
  ],
  good: [
    'A sensible, steady reply from your opponent with {san}.',
    'Calm and practical from them with {san}.',
  ],
  book: [
    'They follow classic opening theory with {san}.',
    'Smooth sailing in the opening for your opponent with {san}.',
  ],
  routine: [
    'Your opponent played {san}, keeping the game flowing.',
    'Steady play from them with {san}.',
    '{san} keeps things balanced for now.',
  ],
};

const JUDGEMENT_OPENERS_NEUTRAL: Record<JudgedKey, readonly string[]> = {
  blunder: [
    'Tough moment for {subj} — {san} shifts the game sharply.',
    'Easy to miss over the board, though {playedLower} {san}, which changes things dramatically.',
    '{played} {san}, swinging the evaluation quite a bit — a great moment to pause and learn.',
  ],
  miss: [
    'Oh, so close — {playedLower} {san}, missing a golden opportunity here.',
    'A strong chance was sitting right there, though {subj} walked past it with {san}.',
  ],
  mistake: [
    '{played} {san}, letting a real slice of advantage slip.',
    'A small stumble for {subj} with {san} — worth checking the alternatives here.',
    '{san} is a bit less accurate in a delicate spot.',
  ],
  inaccuracy: [
    '{played} {san} — completely playable, just a touch imprecise.',
    'Not a bad idea with {san}, though a slightly tidier move was there.',
    'A gentle nudge here — {san} leaves a little extra on the table.',
  ],
  brilliant: [
    'What a find — {playedLower} {san}, a brilliant move!',
    'Lovely imagination from {subj} with {san}.',
  ],
  great: [
    'What a find! Only a sharp eye spots {san}.',
    'Sharp calculation — {playedLower} {san}, a great move.',
  ],
  best: [
    'Spot on — {san} is the strongest move here.',
    'Strong choice — {playedLower} {san}, the top move on the board.',
    'Clean move — {san} hits the mark.',
  ],
  excellent: [
    'Very solid choice — {playedLower} {san}.',
    'Good eye from {subj} — {san} keeps things right on track.',
  ],
  good: [
    'A sensible, steady move — {playedLower} {san}.',
    'Nothing wrong with {san} — calm and practical.',
  ],
  book: [
    '{played} {san}, following classic opening theory.',
    'Smooth sailing in the opening with {san}.',
  ],
  routine: [
    '{played} {san}, keeping the game flowing nicely.',
    'Steady play from {subj} with {san}.',
    '{san} keeps things balanced.',
  ],
};

function getJudgementOpeners(role: PerspectiveRole, key: JudgedKey): readonly string[] {
  if (role === 'user') return JUDGEMENT_OPENERS_USER[key];
  if (role === 'opponent') return JUDGEMENT_OPENERS_OPPONENT[key];
  return JUDGEMENT_OPENERS_NEUTRAL[key];
}

function getFactTemplates(role: PerspectiveRole, type: CoachFactType): readonly string[] {
  return FACT_TEMPLATES_BY_ROLE[role]?.[type] ?? FACT_TEMPLATES[type];
}

const ROUTINE_EMPTY_FACT_LINES: readonly string[] = [
  '{played} {san}, keeping the position calm and steady.',
  'A quiet, patient move with {san}.',
  '{san} maintains the balance nicely.',
];

function fillTemplate(
  template: string,
  moveSan: string,
  perspective: PerspectiveTokens,
  fact?: VerifiedFact
): string {
  return template
    .replaceAll('{san}', moveSan)
    .replaceAll('{subj}', perspective.subj)
    .replaceAll('{subjLower}', perspective.subjLower)
    .replaceAll('{poss}', perspective.poss)
    .replaceAll('{played}', perspective.played)
    .replaceAll('{playedLower}', perspective.playedLower)
    .replaceAll('{pronoun}', perspective.pronoun)
    .replaceAll('{pronounCap}', perspective.pronounCap)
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
    playerPerspective = 'neutral',
    playerColor,
  } = input;

  const perspective = resolvePerspective(playerPerspective, playerColor, ply);
  const priority = determinePriority(classification, facts, isTurningPoint);
  const orderedFacts = orderFactsByPriority(facts);
  const factTypesAvailable = new Set<CoachFactType>(facts.map((f) => f.type));

  const sentences: string[] = [];
  const usedFacts = new Set<CoachFactType>();
  let currentLastKey = lastTemplateKey;

  const maxFacts = priority === 'high' ? 2 : 1;

  if (priority === 'high') {
    const openerGroup: JudgedKey | null =
      classification === 'blunder'
        ? 'blunder'
        : classification === 'miss'
          ? 'miss'
          : classification === 'mistake'
            ? 'mistake'
            : null;
    if (openerGroup) {
      const picked = pickNonRepeatingTemplate(
        `opener:${openerGroup}`,
        getJudgementOpeners(perspective.role, openerGroup),
        ply,
        currentLastKey
      );
      currentLastKey = picked.key;
      sentences.push(fillTemplate(picked.text, moveSan, perspective));
    }
  } else if (priority === 'medium') {
    const openerGroup: JudgedKey = classification === 'mistake' ? 'mistake' : 'inaccuracy';
    const picked = pickNonRepeatingTemplate(
      `opener:${openerGroup}`,
      getJudgementOpeners(perspective.role, openerGroup),
      ply,
      currentLastKey
    );
    currentLastKey = picked.key;
    sentences.push(fillTemplate(picked.text, moveSan, perspective));
  } else if (
    classification === 'brilliant' ||
    classification === 'great' ||
    classification === 'best' ||
    classification === 'excellent' ||
    classification === 'good' ||
    classification === 'book'
  ) {
    const picked = pickNonRepeatingTemplate(
      `opener:${classification}`,
      getJudgementOpeners(perspective.role, classification),
      ply,
      currentLastKey
    );
    currentLastKey = picked.key;
    sentences.push(fillTemplate(picked.text, moveSan, perspective));
  }

  for (const fact of orderedFacts.slice(0, maxFacts)) {
    const templates = getFactTemplates(perspective.role, fact.type);
    const picked = pickNonRepeatingTemplate(
      `fact:${fact.type}`,
      templates,
      ply + fact.type.length,
      lastTemplateKey ?? currentLastKey
    );
    currentLastKey = picked.key;
    const rendered = fillTemplate(picked.text, moveSan, perspective, fact).trim();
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
    sentences.push(fillTemplate(picked.text, moveSan, perspective));
  }

  const showBetterLine =
    (priority === 'high' || classification === 'mistake' || classification === 'miss') &&
    Boolean(bestMoveSan) &&
    bestMoveSan !== moveSan;

  if (showBetterLine && bestMoveSan) {
    if (priority === 'high' && engineLine.length > 0) {
      const lead =
        perspective.role === 'opponent'
          ? `They needed ${bestMoveSan} instead`
          : `A steadier option was ${bestMoveSan}`;
      sentences.push(`${lead} — for example, ${engineLine.slice(0, 4).join(', ')}.`);
    } else if (perspective.role === 'opponent') {
      sentences.push(`They needed ${bestMoveSan} to keep things steady.`);
    } else {
      sentences.push(`A steadier option was ${bestMoveSan}.`);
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

function joinNaturalList(items: string[]): string {
  if (items.length <= 1) return items[0] ?? '';
  if (items.length === 2) return `${items[0]} and ${items[1]}`;
  return `${items.slice(0, -1).join(', ')}, and ${items[items.length - 1]}`;
}

function describeMoveHighlights(
  counts: CoachSummaryInput['counts'],
  perspective: PlayerPerspective
): string {
  const isPersonal = perspective === 'w' || perspective === 'b';
  const parts: string[] = [];
  if (counts.blunders > 0) {
    parts.push(`${counts.blunders} blunder${counts.blunders === 1 ? '' : 's'}`);
  }
  if (counts.mistakes > 0) {
    parts.push(`${counts.mistakes} mistake${counts.mistakes === 1 ? '' : 's'}`);
  }
  if (counts.inaccuracies > 0) {
    parts.push(`${counts.inaccuracies} inaccurac${counts.inaccuracies === 1 ? 'y' : 'ies'}`);
  }
  if (parts.length === 0) {
    return isPersonal
      ? 'You played a very steady game without any major slips.'
      : 'Both sides played a very steady game without any major slips.';
  }
  if (counts.blunders === 0 && counts.mistakes === 0) {
    return isPersonal
      ? `Just ${joinNaturalList(parts)} to polish — overall nice control from you.`
      : `Across the game there were just ${joinNaturalList(parts)} — overall strong control.`;
  }
  return isPersonal
    ? `Along the way there were ${joinNaturalList(parts)}, which give us clear moments for you to learn from.`
    : `Across the game there were ${joinNaturalList(parts)}, giving clear turning points to study.`;
}

function buildTurningPointText(
  tp: NonNullable<CoachSummaryInput['biggestTurningPoint']>,
  perspective: PlayerPerspective
): string {
  const moveNum = Math.ceil(tp.ply / 2);
  let sideLabel = '';
  if (perspective === 'w' || perspective === 'b') {
    const tpColor: 'w' | 'b' =
      tp.side === 'white' ? 'w' : tp.side === 'black' ? 'b' : tp.ply % 2 === 1 ? 'w' : 'b';
    sideLabel = tpColor === perspective ? 'you played ' : 'your opponent played ';
  } else if (tp.side === 'white') {
    sideLabel = 'White played ';
  } else if (tp.side === 'black') {
    sideLabel = 'Black played ';
  }
  const swingText =
    typeof tp.swingWc === 'number' && Number.isFinite(tp.swingWc)
      ? ` — about a ${Math.round(Math.abs(tp.swingWc) * 100)}% swing in winning chances`
      : '';
  const betterText = tp.bestMoveSan ? ` (${tp.bestMoveSan} held things together)` : '';
  return `The game really swung on move ${moveNum} — after ${sideLabel}${tp.moveSan}, the balance shifted${swingText}${betterText}.`;
}

type GameOutcome = 'win' | 'loss' | 'draw' | 'white_win' | 'black_win' | null;

function resolveGameOutcome(
  result: string | null | undefined,
  perspective: PlayerPerspective
): GameOutcome {
  const normalized = typeof result === 'string' ? result.trim() : '';
  if (normalized === '1/2-1/2') return 'draw';
  if (normalized === '1-0') {
    if (perspective === 'w') return 'win';
    if (perspective === 'b') return 'loss';
    return 'white_win';
  }
  if (normalized === '0-1') {
    if (perspective === 'b') return 'win';
    if (perspective === 'w') return 'loss';
    return 'black_win';
  }
  return null;
}

function buildSummaryIntro(
  outcome: GameOutcome,
  isPersonal: boolean,
  openingLabel: string | null,
  roundedAcc: number | null,
  resultClause: string
): string {
  const hasAcc = roundedAcc !== null;

  if (outcome === 'win') {
    if (openingLabel && hasAcc) {
      return `Congratulations on the win! You reached the ${openingLabel} and brought it home with about ${roundedAcc}% accuracy.`;
    }
    if (hasAcc) {
      return `Congratulations on the win! You brought it home with about ${roundedAcc}% accuracy.`;
    }
    if (openingLabel) {
      return `Congratulations on the win! You reached the ${openingLabel} and brought it home.`;
    }
    return 'Congratulations on the win! You brought it home — let us review the key moments together.';
  }

  if (outcome === 'loss') {
    if (openingLabel && hasAcc) {
      return `Tough loss, but there's plenty to learn here — you reached the ${openingLabel} and played with about ${roundedAcc}% accuracy.`;
    }
    if (hasAcc) {
      return `Tough loss, but there's plenty to learn here — you played with about ${roundedAcc}% accuracy.`;
    }
    if (openingLabel) {
      return `Tough loss, but there's plenty to learn here — you reached the ${openingLabel}.`;
    }
    return "Tough loss, but there's plenty to learn here — let us walk through the key moments together.";
  }

  if (outcome === 'draw' && isPersonal) {
    if (openingLabel && hasAcc) {
      return `A hard-fought draw! You reached the ${openingLabel} and kept things balanced with about ${roundedAcc}% accuracy.`;
    }
    if (hasAcc) {
      return `A hard-fought draw! You kept things balanced with about ${roundedAcc}% accuracy.`;
    }
    if (openingLabel) {
      return `A hard-fought draw! You reached the ${openingLabel} and kept things balanced.`;
    }
    return 'A hard-fought draw! You kept things balanced — let us look at the key moments.';
  }

  if (outcome === 'white_win' || outcome === 'black_win') {
    const winner = outcome === 'white_win' ? 'White' : 'Black';
    if (openingLabel && hasAcc) {
      return `${winner} took the win in the ${openingLabel} — overall accuracy averaged about ${roundedAcc}%.`;
    }
    if (hasAcc) {
      return `${winner} took the win — overall accuracy averaged about ${roundedAcc}%.`;
    }
    if (openingLabel) {
      return `${winner} took the win in the ${openingLabel} — let us walk through the key moments.`;
    }
    return `${winner} took the win — let us walk through the key moments together.`;
  }

  if (outcome === 'draw') {
    if (openingLabel && hasAcc) {
      return `This game ended in a draw in the ${openingLabel} — overall accuracy averaged about ${roundedAcc}%.`;
    }
    if (hasAcc) {
      return `This game ended in a draw — overall accuracy averaged about ${roundedAcc}%.`;
    }
    if (openingLabel) {
      return `This game ended in a draw in the ${openingLabel} — let us walk through the key moments.`;
    }
    return 'This game ended in a draw — let us walk through the key moments together.';
  }

  if (isPersonal) {
    if (hasAcc && openingLabel) {
      return `Nice game to learn from — you reached the ${openingLabel} and played with about ${roundedAcc}% accuracy overall${resultClause}.`;
    }
    if (hasAcc) {
      return `Nice game to learn from — you played with about ${roundedAcc}% accuracy overall${resultClause}.`;
    }
    if (openingLabel) {
      return `Nice game to learn from — you reached the ${openingLabel}${resultClause}.`;
    }
    return `Nice game to learn from — let us walk through your key moments together${resultClause}.`;
  }

  if (hasAcc && openingLabel) {
    return `Interesting game in the ${openingLabel} — overall accuracy averaged about ${roundedAcc}%${resultClause}.`;
  }
  if (hasAcc) {
    return `Interesting game to review — overall accuracy averaged about ${roundedAcc}%${resultClause}.`;
  }
  if (openingLabel) {
    return `Interesting game in the ${openingLabel} — let us walk through the key moments${resultClause}.`;
  }
  return `Interesting game to review — let us walk through the key moments together${resultClause}.`;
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
    playerPerspective = 'neutral',
  } = input;

  const isPersonal = playerPerspective === 'w' || playerPerspective === 'b';
  const openingLabel = formatOpening(opening);
  const hasNumericAccuracy = typeof accuracy === 'number' && Number.isFinite(accuracy);
  const accuracyLabel = hasNumericAccuracy ? `${accuracy.toFixed(1)}%` : 'incomplete';
  const outcome = resolveGameOutcome(result, playerPerspective);
  const roundedAcc = hasNumericAccuracy ? Math.round(accuracy) : null;
  const resultClause = result && result !== '*' ? ` (final result ${result})` : '';

  const intro = buildSummaryIntro(outcome, isPersonal, openingLabel, roundedAcc, resultClause);

  const turningPointText = biggestTurningPoint
    ? buildTurningPointText(biggestTurningPoint, playerPerspective)
    : null;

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
      derivedThemes.push('Pause for a quick safety check on loose pieces and checks before moving.');
    }
    if (derivedThemes.length < 2 && counts.mistakes > 0) {
      derivedThemes.push('Compare two candidate moves whenever the tension rises.');
    }
  }

  const themes = derivedThemes.slice(0, 2);
  const bodyParts: string[] = [];
  if (!hasNumericAccuracy) {
    bodyParts.push('Once every move finishes analysing, we will have the full score. Accuracy: incomplete.');
  }
  bodyParts.push(describeMoveHighlights(counts, playerPerspective));
  if (turningPointText) bodyParts.push(turningPointText);
  if (themes.length > 0) {
    bodyParts.push(`For next time, keep an eye on this: ${themes.join(' ')}`);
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
