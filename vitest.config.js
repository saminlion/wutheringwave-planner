import { defineConfig } from 'vitest/config';
import vue from '@vitejs/plugin-vue';
import path from 'path';

// Node 25 has a localStorage of its own that doesn't work without a file and hides happy-dom's: nothing a
// test saves was kept here, while the sheet sync (Node 24) runs the same tests with one that works
const ownStorage = '--experimental-webstorage';
const execArgv = process.allowedNodeEnvironmentFlags.has(ownStorage) ? [ownStorage.replace('--', '--no-')] : [];

export default defineConfig({
  plugins: [vue()],
  test: {
    poolOptions: { forks: { execArgv }, threads: { execArgv } },
    globals: true,
    environment: 'happy-dom',
    include: ['tests/**/*.test.js'],
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
});
