import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';

test('development server serves the app and shared games endpoint', async () => {
  const server = await createServer({ server: { host: '127.0.0.1', port: 0 }, logLevel: 'silent' });
  try {
    await server.listen();
    const address = server.httpServer.address();
    const base = `http://127.0.0.1:${address.port}`;
    const page = await fetch(base);
    assert.equal(page.status, 200);
    assert.match(await page.text(), /root/);
    const request = async body => {
      const response = await fetch(base + '/api/games', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
      });
      assert.equal(response.status, 200);
      return response.json();
    };
    const host = await request({ action: 'create', name: 'Alice', color: 'w', initialSeconds: 300, incrementSeconds: 0 });
    const guest = await request({ action: 'join', id: host.game.id, name: 'Bob' });
    const move = await request({ action: 'move', id: host.game.id, sessionToken: host.sessionToken, uci: 'e2e4' });
    const state = await request({ action: 'state', id: host.game.id, sessionToken: guest.sessionToken });
    assert.equal(move.game.moves[0], 'e4');
    assert.equal(state.game.seat, 'b');
    assert.deepEqual(state.game.moves, ['e4']);
  } finally { await server.close(); }
});
