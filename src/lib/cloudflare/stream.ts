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
      body: JSON.stringify(name ? { meta: { name } } : {}),
    }
  )

  const body = await response.json()

  if (!response.ok || !body?.success || !body?.result?.uid) {
    throw new Error('Cloudflare live input creation failed.')
  }

  const result = body.result

  return {
    uid: result.uid as string,
    ingest: {
      rtmpsUrl: result.rtmps?.url ?? '',
      rtmpsStreamKey: result.rtmps?.streamKey ?? '',
      rtmpUrl: result.rtmp?.url ?? '',
      rtmpStreamKey: result.rtmp?.streamKey ?? '',
    },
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