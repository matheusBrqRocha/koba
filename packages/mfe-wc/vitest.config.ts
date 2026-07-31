import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    name: 'mfe-wc',
    environment: 'jsdom',
    include: ['src/**/__tests__/**/*.test.ts']
  }
});
