import test from 'node:test';
import assert from 'node:assert/strict';
import { createGameHandler, createMemoryStore } from './gameService.mjs';

function setup() {
  const handle = createGameHandler(createMemoryStore());
  return async input => {
    const response = await handle(new Request('http://localhost/api/games', {
      method: 'POST', body: JSON.stringify(input),
    }));
    return { status: response.status, ...await response.json() };
  };
}

async function players(call, seconds = 0) {
  const host = await call({ action: 'create', name: 'Alice', color: 'w', initialSeconds: seconds, incrementSeconds: 2 });
  assert.equal(host.status, 200);
  const guest = await call({ action: 'join', id: host.game.id, name: 'Bob' });
  assert.equal(guest.status, 200);
  return { id: host.game.id, white: host.sessionToken, black: guest.sessionToken };
}

test('two players can play checkmate and agree to a color-swapped rematch', async () => {
  const call = setup();
  const { id, white, black } = await players(call, 300);
  const move = (sessionToken, uci) => call({ action: 'move', id, sessionToken, uci });
  assert.equal((await move(black, 'e7e5')).status, 409);
  assert.equal((await move(white, 'e2e5')).status, 400);
  assert.equal((await move(white, 'f2f3')).status, 200);
  assert.equal((await move(black, 'e7e5')).status, 200);
  assert.equal((await move(white, 'g2g4')).status, 200);
  const mate = await move(black, 'd8h4');
  assert.equal(mate.game.reason, 'Checkmate');
  assert.equal(mate.game.result, '0-1');
  const request = sessionToken => call({ action: 'rematch', id, sessionToken });
  assert.equal((await request(white)).game.status, 'finished');
  const rematch = await request(black);
  assert.equal(rematch.game.status, 'active');
  assert.equal(rematch.game.seat, 'w');
  assert.equal(rematch.game.players.w, 'Bob');
  assert.equal(rematch.game.moves.length, 0);
  assert.equal((await call({ action: 'state', id, sessionToken: white })).game.seat, 'b');
});

test('draw agreement and resignation finish games', async () => {
  const call = setup();
  const { id, white, black } = await players(call);
  await call({ action: 'offerDraw', id, sessionToken: white });
  const draw = await call({ action: 'acceptDraw', id, sessionToken: black });
  assert.equal(draw.game.result, '1/2-1/2');
  const next = await players(call);
  const resign = await call({ action: 'resign', id: next.id, sessionToken: next.white });
  assert.equal(resign.game.result, '0-1');
});

test('spectators cannot move and a full game cannot be joined', async () => {
  const call = setup();
  const { id } = await players(call);
  assert.equal((await call({ action: 'move', id, uci: 'e2e4' })).status, 403);
  assert.equal((await call({ action: 'join', id, name: 'Charlie' })).status, 409);
  assert.equal((await call({ action: 'state', id })).game.seat, null);
});
