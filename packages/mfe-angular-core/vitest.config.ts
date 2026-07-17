import angular from '@analogjs/vite-plugin-angular';
import { defineConfig } from 'vitest/config';
import { angularPartialLinker } from './vite-plugins/angular-partial-linker';

export default defineConfig({
  plugins: [angularPartialLinker(), angular()],
  resolve: {
    mainFields: ['module'],
    dedupe: ['@angular/core', '@angular/common', '@angular/compiler', '@angular/platform-browser', 'rxjs', 'zone.js']
  },
  test: {
    name: 'mfe-angular-core',
    globals: true,
    environment: 'jsdom',
    setupFiles: ['src/test-setup.ts'],
    include: ['src/**/__tests__/**/*.test.ts'],
    server: {
      deps: {
        inline: ['@koba/contract', '@gol-smiles/tangerina-angular', '@gol-smiles/tangerina-web-core']
      }
    }
  }
});
