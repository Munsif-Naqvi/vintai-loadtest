// Server-only. CLOUDFLARE_API_TOKEN/CLOUDFLARE_ACCOUNT_ID must never be
// prefixed NEXT_PUBLIC_, never reach the browser bundle, and are never
// persisted to the database — only the resulting live input's uid
// (persisted as live_sessions.cloudflare_stream_id) and, once, its
// ingest credentials (returned to the caller, not stored) leave this
// module. No SDK dependency: Cloudflare's Stream API is a plain REST
// API, and a fetch-based wrapper is the minimal integration this
// milestone calls for — not a generic Cloudflare service layer.

const CLOUDFLARE_API_BASE = 'https://api.cloudflare.com/client/v4'

function getCloudflareCredentials() {
  const apiToken = process.env.CLOUDFLARE_API_TOKEN
  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID

  if (!apiToken || apiToken.trim().length === 0) {
    throw new Error('CLOUDFLARE_API_TOKEN is not configured.')
  }

  if (!accountId || accountId.trim().length === 0) {
    throw new Error('CLOUDFLARE_ACCOUNT_ID is not configured.')
  }

  return { apiToken, accountId }
}

export interface CloudflareIngest {
  rtmpsUrl: string
  rtmpsStreamKey: string
  rtmpUrl: string
  rtmpStreamKey: string
  // WHIP (WebRTC-HTTP Ingestion Protocol) publish endpoint — confirmed
  // present on every live input's create/get response throughout
  // Milestones A and B (result.webRTC.url). This is the browser-native
  // ingest mechanism: unlike rtmps/rtmp, browsers can establish this
  // connection directly via RTCPeerConnection, with no server relay.
  webRtcPublishUrl: string
  // Direct HLS manifest URL for playback via our own player (hls.js),
  // replacing the Cloudflare-hosted iframe/SDK player entirely (Live
  // Milestone C follow-up). No response from this account has included
  // a "playback.hls" field directly — this is constructed from the
  // customer subdomain embedded in webRTCPlayback.url, which every
  // response has consistently included, plus the documented Cloudflare
  // Stream manifest path convention.
  // Direct HLS manifest URL. Confirmed via live testing (2026-08-13)
  // that this does NOT work for WHIP/WebRTC-ingested live inputs — the
  // manifest endpoint returns an empty 204 indefinitely even when the
  // input is actively, healthily receiving a broadcast. It DOES work for
  // RTMP-ingested (OBS) inputs. Kept for that path / potential future
  // use; the browser broadcaster path uses webRtcPlaybackUrl instead.
  hlsManifestUrl: string
  // WHEP (the playback/subscribing counterpart to WHIP) endpoint.
  // Confirmed working for WebRTC/WHIP-ingested content where HLS is not.
  webRtcPlaybackUrl: string
}

// Derives https://customer-xxxx.cloudflarestream.com from a URL that
// already contains it (e.g. webRTCPlayback.url), rather than requiring a
// separate, unconfirmed field. Returns null if the URL is missing or
// unparseable, in which case hlsManifestUrl falls back to ''.
function extractCloudflareOrigin(url: string | undefined): string | null {
  if (!url) {
    return null
  }
  try {
    return new URL(url).origin
  } catch {
    return null
  }
}

function buildHlsManifestUrl(uid: string, webRtcPlaybackUrl: string | undefined): string {
  const origin = extractCloudflareOrigin(webRtcPlaybackUrl)
  return origin ? `${origin}/${uid}/manifest/video.m3u8` : ''
}

export interface CloudflareLiveInput {
  uid: string
  ingest: CloudflareIngest
}

// Creates a new Cloudflare Stream Live Input. Throws on any failure
// (missing config, network error, or a non-success Cloudflare response)
// — callers are responsible for catching this and deciding what it means
// for the surrounding database transition (see startLiveSession.ts /
// goLiveNow.ts), matching the same throw-and-catch convention already
// used for the OpenAI SDK call in process-grading-job.ts.
//
// The creation POST includes recording.mode in its body. preferLowLatency
// is deliberately NOT forced true (see setLiveInputPlaybackSettings below
// for the full explanation) — confirmed via live testing (2026-08-13)
// that Cloudflare's own player SDK's LL-HLS-beta negotiation request
// fails with a 405, leaving playback stuck loading indefinitely. Standard
// HLS (preferLowLatency left at Cloudflare's default, false) is what was
// actually verified working end-to-end throughout this project.
export async function createLiveInput(name?: string): Promise<CloudflareLiveInput> {
  const { apiToken, accountId } = getCloudflareCredentials()

  const response = await fetch(
    `${CLOUDFLARE_API_BASE}/accounts/${accountId}/stream/live_inputs`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        ...(name ? { meta: { name } } : {}),
        recording: { mode: 'automatic' },
      }),
    }
  )

  const body = await response.json()

  if (!response.ok || !body?.success || !body?.result?.uid) {
    throw new Error('Cloudflare live input creation failed.')
  }

  const result = body.result

  // Guaranteed follow-up, not trusting the POST above to have applied
  // it. If this fails, the live input still exists and is usable for
  // ingest — this failure is intentionally not fatal to creation as a
  // whole.
  try {
    await setLiveInputPlaybackSettings(result.uid as string)
  } catch {
    console.error(
      `Failed to confirm recording settings for Cloudflare live input ${result.uid}.`
    )
  }

  return {
    uid: result.uid as string,
    ingest: {
      rtmpsUrl: result.rtmps?.url ?? '',
      rtmpsStreamKey: result.rtmps?.streamKey ?? '',
      rtmpUrl: result.rtmp?.url ?? '',
      rtmpStreamKey: result.rtmp?.streamKey ?? '',
      webRtcPublishUrl: result.webRTC?.url ?? '',
      hlsManifestUrl: buildHlsManifestUrl(result.uid as string, result.webRTCPlayback?.url),
      webRtcPlaybackUrl: result.webRTCPlayback?.url ?? '',
    },
  }
}

// Guaranteed-to-apply update of recording.mode on an existing live
// input. Cloudflare's live input update endpoint requires PUT here, not
// PATCH — confirmed via live testing (2026-08-13): PATCH with this exact
// body returned error 10405 "Method not allowed for this authentication
// scheme", while PUT with the same body succeeded and the change was
// verifiable on a subsequent GET.
//
// preferLowLatency is intentionally NOT set here. It was enabled
// (via this same PUT mechanism) earlier in this project and appeared to
// work (a [low-latency] badge showed, ~8s measured latency) — but was
// then confirmed, via a reproducible browser console error, to break
// playback entirely in a later session:
//   POST .../manifest/video.m3u8?...&protocol=llhlsbeta  405 (Method Not Allowed)
// This happens inside Cloudflare's own player SDK's LL-HLS-beta
// negotiation, before it ever requests a manifest — the player never
// falls back to standard HLS, so playback hangs indefinitely with no
// visible error to the parent page. Given "beta" in the protocol name
// and this reproducible failure, this looks like an unstable/incomplete
// Cloudflare feature, not something fixable from our side. Reverted to
// Cloudflare's default (preferLowLatency = false / standard HLS), which
// is what was actually verified working end-to-end (video + audio,
// laptop + application playback) earlier in this project. Re-enabling
// this is a candidate for a future milestone, ideally after confirming
// with Cloudflare support/community that the LL-HLS-beta 405 is resolved.
async function setLiveInputPlaybackSettings(uid: string): Promise<void> {
  const { apiToken, accountId } = getCloudflareCredentials()

  const response = await fetch(
    `${CLOUDFLARE_API_BASE}/accounts/${accountId}/stream/live_inputs/${uid}`,
    {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${apiToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        recording: { mode: 'automatic' },
      }),
    }
  )

  const body = await response.json()

  if (!response.ok || !body?.success) {
    throw new Error('Cloudflare live input playback settings update failed.')
  }
}

// Fetches an existing Cloudflare Stream Live Input's connection details.
// Cloudflare returns the same rtmps/rtmp object (including the stream
// key) on every GET, not just at creation time — this is what lets a
// supplier retrieve their broadcast credentials again later, e.g. after
// navigating away from the page that first showed them.
export async function getLiveInput(uid: string): Promise<CloudflareLiveInput> {
  const { apiToken, accountId } = getCloudflareCredentials()

  const response = await fetch(
    `${CLOUDFLARE_API_BASE}/accounts/${accountId}/stream/live_inputs/${uid}`,
    {
      headers: {
        Authorization: `Bearer ${apiToken}`,
      },
    }
  )

  const body = await response.json()

  if (!response.ok || !body?.success || !body?.result?.uid) {
    throw new Error('Cloudflare live input lookup failed.')
  }

  const result = body.result

  return {
    uid: result.uid as string,
    ingest: {
      rtmpsUrl: result.rtmps?.url ?? '',
      rtmpsStreamKey: result.rtmps?.streamKey ?? '',
      rtmpUrl: result.rtmp?.url ?? '',
      rtmpStreamKey: result.rtmp?.streamKey ?? '',
      webRtcPublishUrl: result.webRTC?.url ?? '',
      hlsManifestUrl: buildHlsManifestUrl(result.uid as string, result.webRTCPlayback?.url),
      webRtcPlaybackUrl: result.webRTCPlayback?.url ?? '',
    },
  }
}

// Deletes (stops) a Cloudflare Stream Live Input. Used both for
// deliberate end-of-session cleanup and for best-effort rollback when a
// live input was created but could not be persisted to the database.
// Throws on failure — callers treat this as a best-effort operation and
// are responsible for not letting a throw here mask the outcome of the
// operation that triggered the cleanup.
export async function deleteLiveInput(uid: string): Promise<void> {
  const { apiToken, accountId } = getCloudflareCredentials()

  const response = await fetch(
    `${CLOUDFLARE_API_BASE}/accounts/${accountId}/stream/live_inputs/${uid}`,
    {
      method: 'DELETE',
      headers: {
        Authorization: `Bearer ${apiToken}`,
      },
    }
  )

  const body = await response.json().catch(() => null)

  if (!response.ok || (body && body.success === false)) {
    throw new Error('Cloudflare live input deletion failed.')
  }
}