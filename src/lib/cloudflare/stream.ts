// Server-only. CLOUDFLARE_API_TOKEN/CLOUDFLARE_ACCOUNT_ID must never be
// NEXT_PUBLIC_ or stored in the database. Plain fetch against the REST
// API; no SDK.

// CLOUDFLARE_API_BASE_URL exists only so a load-test build can point at
// the local mock in loadtest/mocks/. Leave it unset everywhere else.
const CLOUDFLARE_API_BASE =
  process.env.CLOUDFLARE_API_BASE_URL || 'https://api.cloudflare.com/client/v4'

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

// Cloudflare live input UIDs are 32 lowercase hex characters. Checked
// before a UID is put into an API path, so a stored value like
// '../<video_uid>' can never reach a different Stream endpoint with our
// API token.
const LIVE_INPUT_UID_PATTERN = /^[0-9a-f]{32}$/

function liveInputUrl(accountId: string, uid: string): string {
  if (!LIVE_INPUT_UID_PATTERN.test(uid)) {
    throw new Error('Invalid Cloudflare live input id.')
  }
  return `${CLOUDFLARE_API_BASE}/accounts/${accountId}/stream/live_inputs/${uid}`
}

export interface CloudflareIngest {
  rtmpsUrl: string
  rtmpsStreamKey: string
  rtmpUrl: string
  rtmpStreamKey: string
  // WHIP publish endpoint (browser ingest via RTCPeerConnection).
  webRtcPublishUrl: string
  // Doesn't work for WHIP-ingested inputs (manifest returns 204
  // indefinitely); works for RTMP/OBS inputs. Browser broadcasts use
  // webRtcPlaybackUrl instead.
  hlsManifestUrl: string
  // WHEP playback endpoint; works for WHIP-ingested content.
  webRtcPlaybackUrl: string
}

// Derives https://customer-xxxx.cloudflarestream.com from a URL that
// contains it. Returns null if missing or unparseable.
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

// Throws on any failure; callers decide what that means for the
// surrounding DB transition. preferLowLatency is deliberately left off
// (see setLiveInputPlaybackSettings).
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

  // Applied separately rather than trusting the POST. Non-fatal: the
  // input is usable for ingest either way.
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

// Cloudflare requires PUT here; PATCH returns 10405.
//
// preferLowLatency is intentionally not set: Cloudflare's player SDK
// LL-HLS-beta negotiation fails with a 405
// (POST .../manifest/video.m3u8?...&protocol=llhlsbeta) and playback
// hangs with no fallback. Standard HLS is the verified configuration.
async function setLiveInputPlaybackSettings(uid: string): Promise<void> {
  const { apiToken, accountId } = getCloudflareCredentials()

  const response = await fetch(
    liveInputUrl(accountId, uid),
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

// Cloudflare returns the rtmps/rtmp credentials on every GET, so they can
// be re-fetched at any time.
export async function getLiveInput(uid: string): Promise<CloudflareLiveInput> {
  const { apiToken, accountId } = getCloudflareCredentials()

  const response = await fetch(
    liveInputUrl(accountId, uid),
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

// Deletes (stops) a live input, for session end or rollback. Throws;
// callers treat it as best-effort and must not let it mask their result.
export async function deleteLiveInput(uid: string): Promise<void> {
  const { apiToken, accountId } = getCloudflareCredentials()

  const response = await fetch(
    liveInputUrl(accountId, uid),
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