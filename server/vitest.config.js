import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.js'],
    setupFiles: ['./src/test/setup.js'],
    globals: true,
    hookTimeout: 60000,
    testTimeout: 30000,
  },
});
