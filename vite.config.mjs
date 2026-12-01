import { createRequire } from 'node:module';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const require = createRequire(import.meta.url);

export default defineConfig(({ mode }) => ({
  publicDir: false,
  server: {
    host: '127.0.0.1',
    port: mode === 'admin' ? 5174 : 5173,
    strictPort: true
  },
  build: {
    outDir: 'app/public',
    emptyOutDir: true
  },
  plugins: [react(), {
    name: 'gronnbank-api',
    async configureServer(viteServer) {
      // I utvikling kjører React og Node-API-et på samme lokale adresse.
      const { clientServer, adminServer, initializeDatabase } = require('./app/server.js');
      await initializeDatabase();
      const isAdmin = mode === 'admin';
      const api = isAdmin ? adminServer : clientServer;

      viteServer.middlewares.use((request, response, next) => {
        const pathname = request.url?.split('?')[0] || '';
        if (!isAdmin && /^\/admin(?:\/|$)/.test(pathname)) {
          response.writeHead(404);
          return response.end('Siden finnes ikke.');
        }
        if (isAdmin && pathname === '/') {
          response.writeHead(302, { Location: '/admin' });
          return response.end();
        }
        if (!pathname.startsWith('/api/') && pathname !== '/healthz') return next();

        const { port } = viteServer.httpServer.address();
        if (request.headers.host !== `127.0.0.1:${port}` && request.headers.host !== `localhost:${port}`) {
          response.writeHead(403);
          return response.end('Bruk den lokale adressen fra terminalen.');
        }
        api.emit('request', request, response);
      });
    }
  }]
}));
