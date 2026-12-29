import fs from 'node:fs';
import path from 'node:path';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';
import { createGameHandler, createMemoryStore } from './server/gameService.mjs';

function stampServiceWorkerVersion() {
  const version =
    process.env.VITE_BUILD_VERSION ||
    new Date().toISOString().replace(/[-:.TZ]/g, '').slice(0, 14);
  return {
    name: 'forkwise-sw-version',
    apply: 'build' as const,
    closeBundle() {
      const distDir = path.resolve(process.cwd(), 'dist');
      const swPath = path.join(distDir, 'sw.js');
      if (!fs.existsSync(swPath)) return;

      const htmlPath = path.join(distDir, 'index.html');
      const precacheAssets: string[] = [];
      if (fs.existsSync(htmlPath)) {
        const html = fs.readFileSync(htmlPath, 'utf8');
        const assetRegex = /(?:src|href)="(\/assets\/[^"]+)"/g;
        let match: RegExpExecArray | null;
        while ((match = assetRegex.exec(html)) !== null) {
          const assetUrl = match[1];
          if (
            assetUrl.includes('vendor-onnx') ||
            assetUrl.includes('vendor-supabase') ||
            assetUrl.endsWith('.wasm') ||
            assetUrl.endsWith('.onnx')
          ) {
            continue;
          }
          if (!precacheAssets.includes(assetUrl)) {
            precacheAssets.push(assetUrl);
          }
        }
      }

      let source = fs.readFileSync(swPath, 'utf8');
      if (source.includes('__SW_VERSION__')) {
        source = source.replaceAll('__SW_VERSION__', version);
      }
      if (source.includes('/* __SW_PRECACHE_ASSETS__ */ []')) {
        source = source.replace(
          '/* __SW_PRECACHE_ASSETS__ */ []',
          JSON.stringify(precacheAssets)
        );
      }
      fs.writeFileSync(swPath, source, 'utf8');
    },
  };
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    stampServiceWorkerVersion(),
    {
      name: 'forkwise-local-games',
      configureServer(server) {
        const handle = createGameHandler(createMemoryStore());
        server.middlewares.use(async (req, res, next) => {
          if (req.url?.split('?')[0] !== '/api/games') return next();
          try {
            const chunks: Buffer[] = [];
            let totalBytes = 0;
            const MAX_DEV_BODY_BYTES = 32 * 1024;
            for await (const chunk of req) {
              const buf = Buffer.from(chunk);
              totalBytes += buf.length;
              if (totalBytes > MAX_DEV_BODY_BYTES) {
                res.statusCode = 413;
                res.end(JSON.stringify({ error: 'Request too large.' }));
                return;
              }
              chunks.push(buf);
            }
            const headers = new Headers();
            if (typeof req.headers['content-type'] === 'string') {
              headers.set('content-type', req.headers['content-type']);
            }
            if (typeof req.headers['content-length'] === 'string') {
              headers.set('content-length', req.headers['content-length']);
            }
            const response = await handle(new Request('http://localhost/api/games', {
              method: req.method,
              headers,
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
  build: {
    modulePreload: {
      resolveDependencies(_url, deps) {
        return deps.filter(
          (dep) => !dep.includes('vendor-onnx') && !dep.includes('vendor-supabase')
        );
      },
    },
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('\0vite/') || id.includes('vite/preload-helper')) {
            return 'vendor-react';
          }
          if (!id.includes('node_modules')) return;
          if (id.includes('/onnxruntime-web/') || id.includes('\\onnxruntime-web\\') || id.includes('/@scoriiu/fenshot/') || id.includes('\\@scoriiu\\fenshot\\')) {
            return 'vendor-onnx';
          }
          if (id.includes('/chess.js/') || id.includes('\\chess.js\\')) {
            return 'vendor-chess';
          }
          if (id.includes('/lucide-react/') || id.includes('\\lucide-react\\')) {
            return 'vendor-icons';
          }
          if (id.includes('/@supabase/') || id.includes('\\@supabase\\')) {
            return 'vendor-supabase';
          }
          if (id.includes('/react/') || id.includes('\\react\\') || id.includes('/react-dom/') || id.includes('\\react-dom\\') || id.includes('/scheduler/') || id.includes('\\scheduler\\')) {
            return 'vendor-react';
          }
        },
      },
    },
  },
});
