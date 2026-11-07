'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { goLiveNowCore, parseGoLiveTitle } from '../server/go-live-now-core'
import type { LiveIngestResult } from '../types'

// "Go Live Now". Cookie auth, form handling and cache revalidation only;
// verification, the go-live gate, Cloudflare and the insert live in
// goLiveNowCore(), shared with the mobile route. The web result keeps
// its shape (no sessionId).
export async function goLiveNow(
  _previousState: LiveIngestResult | null,
  formData: FormData
): Promise<LiveIngestResult> {
  const rawTitle = formData.get('title')

  // Title first, as before: an invalid title is reported ahead of sign-in.
  const title = parseGoLiveTitle(rawTitle)

  if (!title.ok) {
    return { success: false, error: title.error }
  }

  const supabase = await createClient()

  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    return { success: false, error: 'You must be signed in to go live.' }
  }

  const result = await goLiveNowCore({ supabase, user }, { title: rawTitle })

  if (!result.success) {
    return result
  }

  revalidatePath('/supplier/live-sessions')

  return { success: true, ingest: result.ingest }
}
