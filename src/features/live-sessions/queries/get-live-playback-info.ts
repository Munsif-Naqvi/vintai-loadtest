// 'ready' carries the WHEP URL: HLS doesn't work for WHIP-ingested
// inputs on this account (manifest returns 204 indefinitely).
export type LivePlaybackInfo =
  | { status: 'not_found' }
  | { status: 'ended' }
  | { status: 'no_stream_id' }
  | { status: 'cloudflare_error' }
  | { status: 'ready'; webRtcPlaybackUrl: string }
