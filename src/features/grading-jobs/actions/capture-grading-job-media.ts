'use server'

import { createClient } from '@/lib/supabase/server'
import { captureGradingMediaCore, parseGradingImage } from '../server/capture-media-core'
import type { CaptureGradingMediaResult } from '../types'

// Bound with gradingJobId via .bind(null, gradingJobId) at the call site.
// image_number is computed server-side, never supplied by the client.
//
// Cookie auth and form handling only; validation, ownership, ordering,
// the upload, recording and grading live in captureGradingMediaCore(),
// shared with the mobile route. The web sends no expectedImageNumber.
export async function captureGradingJobMedia(
  gradingJobId: string,
  _previousState: CaptureGradingMediaResult | null,
  formData: FormData
): Promise<CaptureGradingMediaResult> {
  const rawFile = formData.get('file')

  // Image first, as before: a bad image is reported ahead of sign-in.
  const image = parseGradingImage(rawFile)

  if (!image.ok) {
    return { success: false, error: image.error }
  }

  const supabase = await createClient()

  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    return { success: false, error: 'You must be signed in to capture grading images.' }
  }

  return captureGradingMediaCore({ supabase, user }, gradingJobId, { file: rawFile })
}
