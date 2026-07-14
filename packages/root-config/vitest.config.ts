import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    name: 'root-config',
    environment: 'jsdom',
    include: ['src/**/__tests__/**/*.test.ts']
  }
});
