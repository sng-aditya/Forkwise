import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';
import { createGameHandler, createMemoryStore } from './server/gameService.mjs';

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(), tailwindcss(),
    {
      name: 'forkwise-local-games',
      configureServer(server) {
        const handle = createGameHandler(createMemoryStore());
        server.middlewares.use(async (req, res, next) => {
          if (req.url?.split('?')[0] !== '/api/games') return next();
          try {
            const chunks: Buffer[] = [];
            for await (const chunk of req) chunks.push(Buffer.from(chunk));
            const response = await handle(new Request('http://localhost/api/games', {
              method: req.method,
              body: req.method === 'POST' ? Buffer.concat(chunks).toString() : undefined,
            }));
            res.statusCode = response.status;
            response.headers.forEach((value, key) => res.setHeader(key, value));
            res.end(await response.text());
          } catch {
            res.statusCode = 500;
            res.end('Game service unavailable.');
          }
        });
      },
    },
  ],
});
