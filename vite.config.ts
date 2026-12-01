import { defineConfig } from 'vitest/config';

export default defineConfig({
  base: '/understanding-motor-controls/',
  test: { environment: 'node', include: ['src/**/*.test.ts'] },
});
