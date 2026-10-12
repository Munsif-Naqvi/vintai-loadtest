// The SQL side (live_viewer_presence migration) hardcodes the matching
// '30 seconds' expiry, so change both together.
export const VIEWER_HEARTBEAT_INTERVAL_MS = 10_000
// Three heartbeats, so one late heartbeat doesn't drop a viewer.
export const VIEWER_EXPIRATION_THRESHOLD_SECONDS = 30
// Independent of the heartbeat interval.
export const VIEWER_COUNT_POLL_INTERVAL_MS = 7_000