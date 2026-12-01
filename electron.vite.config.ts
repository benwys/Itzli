import { resolve } from 'node:path';
import { defineConfig } from 'electron-vite';

export default defineConfig({
  main: {
    build: {
      externalizeDeps: false,
      rollupOptions: { input: { index: resolve('src/main/index.ts') } },
    },
  },
  preload: {
    build: {
      externalizeDeps: false,
      rollupOptions: { input: { index: resolve('src/preload/index.ts') } },
    },
  },
  renderer: {
    root: 'src/renderer',
    plugins: [
      {
        // The Vite dev server needs a websocket for HMR; production builds keep the strict CSP (SPEC §4.3).
        name: 'itzli-dev-csp',
        transformIndexHtml(html, ctx) {
          return ctx.server ? html.replace("connect-src 'self' itzli-asset:", "connect-src 'self' itzli-asset: ws://localhost:*") : html;
        },
      },
    ],
    build: {
      rollupOptions: { input: { index: resolve('src/renderer/index.html') } },
    },
  },
});
