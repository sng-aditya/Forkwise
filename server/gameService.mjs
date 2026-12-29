import { randomBytes, randomInt, randomUUID, timingSafeEqual } from 'node:crypto';
import { Chess } from 'chess.js';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const MAX_REQUEST_BYTES = 16 * 1024;

const token = () => randomBytes(24).toString('hex');
function safeTokenEquals(expected, provided) {
  if (typeof expected !== 'string' || typeof provided !== 'string') return false;
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(provided, 'utf8');
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}
const reply = (body, status = 200) => Response.json(body, {
  status,
  headers: {
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  },
});
const nameOf = value => typeof value === 'string' ? value.trim().slice(0, 32) : '';
const other = color => color === 'w' ? 'b' : 'w';
const replay = game => {
  const chess = new Chess();
  for (const move of game.moves) chess.move(move);
  return chess;
};
function hasInsufficientMaterialForColor(chess, color) {
  const pieces = [];
  for (const row of chess.board()) {
    for (const sq of row) {
      if (sq && sq.color === color && sq.type !== 'k') pieces.push(sq);
    }
  }
  if (pieces.length === 0) return true;
  if (pieces.length === 1 && (pieces[0].type === 'n' || pieces[0].type === 'b')) return true;
  if (pieces.length === 2 && pieces.every(p => p.type === 'n')) return true;
  return false;
}
function settleClock(game, now, chessInstance) {
  if (game.status !== 'active' || !game.initialSeconds || !game.runningSince) return;
  const chess = chessInstance || replay(game);
  const turn = chess.turn();
  const elapsed = Math.max(0, now - game.runningSince);
  game.clocks[turn] = Math.max(0, game.clocks[turn] - elapsed);
  game.runningSince = now;
  if (game.clocks[turn] === 0) {
    const opp = other(turn);
    if (hasInsufficientMaterialForColor(chess, opp)) {
      finish(game, null, 'Draw — Timeout vs Insufficient Material');
    } else {
      finish(game, opp, 'Time expired');
    }
  }
}
function finish(game, winner, reason) {
  game.status = 'finished';
  game.result = winner === 'w' ? '1-0' : winner === 'b' ? '0-1' : '1/2-1/2';
  game.reason = reason;
  game.runningSince = null;
  game.drawOffer = null;
}
function publicGame(game, sessionToken, chessInstance) {
  const chess = chessInstance || replay(game);
  const seat = typeof sessionToken === 'string'
    ? ['w', 'b'].find(c => safeTokenEquals(game.players[c]?.token, sessionToken)) || null : null;
  return {
    id: game.id, number: game.number, status: game.status, seat,
    players: { w: game.players.w?.name || null, b: game.players.b?.name || null },
    moves: game.moves, fen: chess.fen(), turn: chess.turn(),
    initialSeconds: game.initialSeconds, incrementSeconds: game.incrementSeconds,
    clocks: game.clocks, runningSince: game.runningSince, serverNow: Date.now(),
    result: game.result, reason: game.reason, drawOffer: game.drawOffer,
    rematchRequests: game.rematchRequests,
  };
}

// Store adapters provide get(id), returning { value, version }, and put(id, value, version).
export function createGameHandler(store) {
  return async function handle(request) {
    if (request.method !== 'POST') return reply({ error: 'Use POST.' }, 405);
    const contentLength = Number(request.headers.get('content-length') || 0);
    if (Number.isFinite(contentLength) && contentLength > MAX_REQUEST_BYTES) {
      return reply({ error: 'Request too large.' }, 413);
    }
    let rawBody;
    try {
      rawBody = await request.text();
    } catch {
      return reply({ error: 'Invalid request.' }, 400);
    }
    if (Buffer.byteLength(rawBody, 'utf8') > MAX_REQUEST_BYTES) return reply({ error: 'Request too large.' }, 413);
    let input;
    try { input = JSON.parse(rawBody); } catch { return reply({ error: 'Invalid request.' }, 400); }
    if (!input || typeof input !== 'object' || Array.isArray(input)) return reply({ error: 'Invalid request.' }, 400);
    try {
      if (input.action === 'create') {
        const name = nameOf(input.name);
        const initialSeconds = Number(input.initialSeconds);
        const incrementSeconds = Number(input.incrementSeconds);
        if (!name || !Number.isInteger(initialSeconds) || initialSeconds < 0 || initialSeconds > 10800 ||
            !Number.isInteger(incrementSeconds) || incrementSeconds < 0 || incrementSeconds > 60 ||
            !['w', 'b', 'random'].includes(input.color)) {
          return reply({ error: 'Enter a name and valid game settings.' }, 400);
        }
        const color = input.color === 'random' ? (randomInt(2) ? 'w' : 'b') : input.color;
        const sessionToken = token();
        const game = {
          id: randomUUID(), number: 1, status: 'waiting',
          players: { w: null, b: null }, moves: [], initialSeconds, incrementSeconds,
          clocks: { w: initialSeconds * 1000, b: initialSeconds * 1000 },
          runningSince: null, result: '*', reason: null, drawOffer: null, rematchRequests: [],
        };
        game.players[color] = { name, token: sessionToken };
        if (!await store.put(game.id, game, null)) return reply({ error: 'Please try creating the game again.' }, 409);
        return reply({ game: publicGame(game, sessionToken), sessionToken });
      }
      if (typeof input.id !== 'string' || !UUID_PATTERN.test(input.id)) return reply({ error: 'Game not found.' }, 404);
      for (let attempt = 0; attempt < 4; attempt++) {
        const entry = await store.get(input.id);
        if (!entry) return reply({ error: 'Game not found.' }, 404);
        const game = entry.value;
        const now = Date.now();
        const previousStatus = game.status;
        const seat = typeof input.sessionToken === 'string'
          ? ['w', 'b'].find(c => safeTokenEquals(game.players[c]?.token, input.sessionToken)) || null : null;
        const chess = replay(game);
        settleClock(game, now, chess);
        if (input.action === 'state') {
          if (previousStatus !== game.status && !await store.put(game.id, game, entry.version)) continue;
          // Return the projected clock without writing on every poll.
          return reply({ game: publicGame(game, input.sessionToken, chess) });
        }
        if (input.action === 'join') {
          if (seat) return reply({ game: publicGame(game, input.sessionToken, chess), sessionToken: input.sessionToken });
          if (game.status !== 'waiting') return reply({ error: 'Both seats are already taken.' }, 409);
          const name = nameOf(input.name);
          if (!name) return reply({ error: 'Enter your name to join.' }, 400);
          const color = game.players.w ? 'b' : 'w';
          const sessionToken = token();
          game.players[color] = { name, token: sessionToken };
          game.status = 'active';
          game.runningSince = now;
          if (!await store.put(game.id, game, entry.version)) continue;
          return reply({ game: publicGame(game, sessionToken, chess), sessionToken });
        }
        if (!seat) return reply({ error: 'Join this game first.' }, 403);
        if (input.action === 'rematch' && game.status === 'finished') {
          if (!game.rematchRequests.includes(seat)) game.rematchRequests.push(seat);
          if (game.rematchRequests.length === 2) {
            [game.players.w, game.players.b] = [game.players.b, game.players.w];
            game.number++;
            game.moves = [];
            game.clocks = { w: game.initialSeconds * 1000, b: game.initialSeconds * 1000 };
            game.status = 'active'; game.result = '*'; game.reason = null;
            game.runningSince = now; game.drawOffer = null; game.rematchRequests = [];
            if (!await store.put(game.id, game, entry.version)) continue;
            return reply({ game: publicGame(game, input.sessionToken, new Chess()) });
          }
        } else {
          if (game.status !== 'active') {
            if (previousStatus !== game.status && !await store.put(game.id, game, entry.version)) continue;
            return reply({ error: 'This game has ended.', game: publicGame(game, input.sessionToken, chess) }, 409);
          }
          if (input.action === 'move') {
            if (chess.turn() !== seat) return reply({ error: 'Wait for your turn.' }, 409);
            let move;
            try {
              if (typeof input.uci !== 'string' || !/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(input.uci)) throw new Error();
              move = chess.move({ from: input.uci.slice(0, 2), to: input.uci.slice(2, 4), promotion: input.uci[4] || 'q' });
            } catch { return reply({ error: 'That move is not legal.' }, 400); }
            game.moves.push(move.san);
            if (game.initialSeconds) game.clocks[seat] += game.incrementSeconds * 1000;
            game.runningSince = now;
            game.drawOffer = null;
            if (chess.isCheckmate()) finish(game, seat, 'Checkmate');
            else if (chess.isStalemate()) finish(game, null, 'Stalemate');
            else if (chess.isThreefoldRepetition()) finish(game, null, 'Threefold repetition');
            else if (chess.isInsufficientMaterial()) finish(game, null, 'Insufficient material');
            else if (chess.isDraw()) finish(game, null, 'Draw by the 50-move rule');
          } else if (input.action === 'resign') finish(game, other(seat), 'Resignation');
          else if (input.action === 'offerDraw') game.drawOffer = seat;
          else if (input.action === 'declineDraw' && game.drawOffer === other(seat)) game.drawOffer = null;
          else if (input.action === 'acceptDraw' && game.drawOffer === other(seat)) finish(game, null, 'Draw by agreement');
          else return reply({ error: 'That action is unavailable.' }, 400);
        }
        if (!await store.put(game.id, game, entry.version)) continue;
        return reply({ game: publicGame(game, input.sessionToken, chess) });
      }
      return reply({ error: 'Game changed. Please try again.' }, 409);
    } catch {
      return reply({ error: 'The game service is temporarily unavailable.' }, 503);
    }
  };
}

export function createMemoryStore() {
  const games = new Map();
  let version = 0;
  return {
    async get(id) { return games.has(id) ? structuredClone(games.get(id)) : null; },
    async put(id, value, expected) {
      const current = games.get(id);
      if (expected === null ? !!current : current?.version !== expected) return false;
      games.set(id, { value: structuredClone(value), version: String(++version) });
      return true;
    },
  };
}
