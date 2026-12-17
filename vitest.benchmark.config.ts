import { defineConfig } from 'vitest/config';

/** The slow AI benchmark, kept out of the normal test run. */
export default defineConfig({
  test: {
    include: ['src/**/*.benchmark.ts'],
    environment: 'node',
    testTimeout: 30 * 60 * 1000,
  },
});
