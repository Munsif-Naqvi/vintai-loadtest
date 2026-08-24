// Single source of truth on the TypeScript side for viewer-presence
// timing. The SQL side (register/heartbeat/get_count in
// 20260829000000_live_viewer_presence.sql) has the matching expiration
// window inlined as a literal ('30 seconds') — Postgres and TypeScript
// can't share one literal value across the network boundary without
// introducing a config-table (real complexity for no real benefit at
// this scale), so if these are ever adjusted, both places need updating
// together. Kept here, cross-referenced, rather than scattered as
// magic numbers through multiple files.
export const VIEWER_HEARTBEAT_INTERVAL_MS = 10_000
// Must stay larger than VIEWER_HEARTBEAT_INTERVAL_MS with real margin —
// a single missed/delayed heartbeat should not cause a still-present
// viewer to flicker out of the count. 30s (three heartbeat intervals)
// matches the SQL side's literal exactly.
export const VIEWER_EXPIRATION_THRESHOLD_SECONDS = 30
// How often the displayed count itself refreshes — independent of the
// heartbeat interval above. Per the spec: "5-10 seconds is sufficient,"
// deliberately not tied to millisecond/per-event accuracy.
export const VIEWER_COUNT_POLL_INTERVAL_MS = 7_000