const PIECE_NAMES: Readonly<Record<string, string>> = {
  K: 'king',
  Q: 'queen',
  R: 'rook',
  B: 'bishop',
  N: 'knight',
};

const CASTLING_RE = /^(?:O-O-O|0-0-0|O-O|0-0)$/;
const PIECE_MOVE_RE = /^([KQRBN])([a-h])?([1-8])?(x)?([a-h][1-8])$/;
const PAWN_MOVE_RE = /^(?:([a-h])x)?([a-h][1-8])(?:=([QRBN]))?$/;

const STANDALONE_SAN_RE =
  /(?<![A-Za-z0-9_-])((?:O-O-O|0-0-0|O-O|0-0|[KQRBN][a-h]?[1-8]?x?[a-h][1-8]|(?:[a-h]x)?[a-h][1-8](?:=[QRBN])?)[+#]?[!?]*)(?![A-Za-z0-9_-])/g;

function extractSuffix(raw: string): { core: string; suffix: string } {
  const withoutAnnotations = raw.replace(/[!?]+$/, '');
  const lastChar = withoutAnnotations.at(-1);

  if (lastChar === '+') {
    return { core: withoutAnnotations.slice(0, -1), suffix: ', check' };
  }
  if (lastChar === '#') {
    return { core: withoutAnnotations.slice(0, -1), suffix: ', checkmate' };
  }
  return { core: withoutAnnotations, suffix: '' };
}

function formatDisambiguation(file?: string, rank?: string): string {
  if (file && rank) return ` on ${file}${rank}`;
  if (file) return ` on ${file}`;
  if (rank) return ` on rank ${rank}`;
  return '';
}

export function sanToSpoken(san: string): string {
  if (typeof san !== 'string') return '';
  const trimmed = san.trim();
  if (!trimmed) return '';

  const { core, suffix } = extractSuffix(trimmed);

  if (CASTLING_RE.test(core)) {
    const side = core.length === 5 ? 'queenside' : 'kingside';
    return `castles ${side}${suffix}`;
  }

  const pieceMatch = PIECE_MOVE_RE.exec(core);
  if (pieceMatch) {
    const [, piece, file, rank, capture, dest] = pieceMatch;
    const pieceName = PIECE_NAMES[piece];
    const disambig = formatDisambiguation(file, rank);
    const verb = capture ? 'takes' : 'to';
    return `${pieceName}${disambig} ${verb} ${dest}${suffix}`;
  }

  const pawnMatch = PAWN_MOVE_RE.exec(core);
  if (pawnMatch) {
    const [, captureFile, dest, promotion] = pawnMatch;
    const base = captureFile ? `${captureFile} takes ${dest}` : dest;
    const promoText = promotion ? `, promoting to a ${PIECE_NAMES[promotion]}` : '';
    return `${base}${promoText}${suffix}`;
  }

  return trimmed;
}

export function toSpokenChessText(text: string): string {
  if (typeof text !== 'string' || !text) return '';
  return text.replace(STANDALONE_SAN_RE, (token) => sanToSpoken(token));
}
