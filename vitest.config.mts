import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Local cache dir: in swarm worktrees node_modules is a read-only symlink to the main checkout.
  cacheDir: '.vite',
  test: {
    include: ['tests/unit/**/*.test.ts'],
    environment: 'node',
    pool: 'threads',
    testTimeout: 15000,
  },
});
