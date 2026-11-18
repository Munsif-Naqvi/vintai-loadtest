import { cloudflareTest } from '@cloudflare/vitest-plugin'
import { defineConfig } from 'vitest/config'

// Tests run inside workerd (the Workers runtime) with the real Durable
// Object, WebSockets, storage and alarms; nothing is mocked.
export default defineConfig({
  plugins: [
    cloudflareTest({
      wrangler: { configPath: './wrangler.jsonc' },
      miniflare: {
        bindings: { ROOM_PUBLISH_SECRET: 'test-secret', MAX_VIEWERS_PER_ROOM: '3', ALLOWED_ORIGINS: '' },
      },
    }),
  ],
})
