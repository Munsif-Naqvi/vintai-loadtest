import { fileURLToPath } from 'node:url'
import { configDefaults, defineConfig } from 'vitest/config'

export default defineConfig({
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  test: {
    // live-rooms/ is the Cloudflare Worker: its tests run inside the
    // Workers runtime with its own config (cd live-rooms && npm test).
    exclude: [...configDefaults.exclude, 'live-rooms/**', '.claude/**'],
    setupFiles: ['./src/test/setup.ts'],
  },
})