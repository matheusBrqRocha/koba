import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    name: 'contracts',
    environment: 'jsdom',
    include: ['contracts/**/*.test.ts']
  }
});
