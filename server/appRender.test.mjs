import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';

test('the application renders its home and invite entry points', async () => {
  const previousWindow = globalThis.window;
  const previousStorage = globalThis.localStorage;
  const values = new Map();
  globalThis.localStorage = {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  };
  globalThis.window = { location: { href: 'http://localhost:5173/' } };
  const server = await createServer({
    server: { middlewareMode: true }, logLevel: 'silent',
    ssr: { noExternal: ['@scoriiu/fenshot'] },
  });
  try {
    const { App } = await server.ssrLoadModule('/src/RecoveredApp.jsx');
    const home = renderToString(createElement(App));
    assert.match(home, /Get stronger/);
    globalThis.window.location.href = 'http://localhost:5173/?game=12345678-1234-1234-1234-123456789abc';
    const invite = renderToString(createElement(App));
    assert.match(invite, /Shared game/);
  } finally {
    await server.close();
    globalThis.window = previousWindow;
    globalThis.localStorage = previousStorage;
  }
});
