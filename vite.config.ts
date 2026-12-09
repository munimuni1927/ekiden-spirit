/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  base: './',
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
    // 大会を丸ごと何本も走らせるテストがあるので長めに
    testTimeout: 120_000,
    hookTimeout: 120_000,
  },
});
