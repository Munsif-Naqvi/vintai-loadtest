import type { LiveRoom } from './room'

export interface Env {
  LIVE_ROOM: DurableObjectNamespace<LiveRoom>
  // Shared with the Next.js app (LIVE_ROOMS_PUBLISH_SECRET there). Set with
  // `wrangler secret put ROOM_PUBLISH_SECRET --env <test|production>`.
  ROOM_PUBLISH_SECRET: string
  // Comma-separated origins allowed to open viewer connections, e.g.
  // "https://vintai.com,https://www.vintai.com". Empty: any origin. A
  // request without an Origin header (the mobile app) is always allowed.
  ALLOWED_ORIGINS?: string
  // Cap per room (one session); default 10,000.
  MAX_VIEWERS_PER_ROOM?: string
}
