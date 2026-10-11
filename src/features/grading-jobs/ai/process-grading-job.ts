import OpenAI from 'openai'
import { createServiceRoleClient } from '@/lib/supabase/service-role'
import { gradingResponseSchema } from '../validation/grading-response'
import {
  getGradingPrompt,
  CURRENT_GRADING_PROMPT_VERSION,
} from '../ai/prompts/prompt-version'

// This is not a Server Action and is not wired to any UI in this
// milestone — it's an internal processing entry point, meant to be
// invoked by trusted backend code (a future worker/route/cron), not
// directly by a client. It therefore uses the service-role client
// throughout: grading_jobs has no client UPDATE/INSERT policy at all
// (see the original RLS migration — "workflow progression is handled by
// the backend using the service role"), and there is no "current user"
// during processing to scope an authenticated client to.

const STORAGE_BUCKET = 'grading-job-media'
const SIGNED_URL_EXPIRY_SECONDS = 300
const GRADING_MODEL = 'gpt-4o'

export type ProcessGradingJobResult =
  | {
      success: true
      gradingJobId: string
      verificationResult: 'Match' | 'Mismatch' | 'Uncertain'
    }
  | { success: false; gradingJobId: string; reason: string }

interface LoadedGradingJob {
  id: string
  status: string
  presentation_id: string
}

export async function processGradingJob(
  gradingJobId: string
): Promise<ProcessGradingJobResult> {
  // Fail fast on missing configuration, before touching the database at
  // all — a missing key means no job can succeed, so there's no reason
  // to spend DB round trips (or, worse, transition the job to Processing)
  // before discovering that. process.env is read once here rather than
  // at module load, so importing this file doesn't itself throw if the
  // env var isn't set yet in some other context (e.g. type-checking).
  const openaiApiKey = process.env.OPENAI_API_KEY

  if (!openaiApiKey || openaiApiKey.trim().length === 0) {
    return {
      success: false,
      gradingJobId,
      reason:
        'OPENAI_API_KEY is not configured. Set it in the environment before processing grading jobs.',
    }
  }

  const supabase = createServiceRoleClient()

  async function markFailed(fromStatus: string, reason: string) {
    // Constrained by fromStatus so this can never overwrite a job that
    // has already moved on to some other state by the time this runs.
    await supabase
      .from('grading_jobs')
      .update({ status: 'Failed', failure_reason: reason })
      .eq('id', gradingJobId)
      .eq('status', fromStatus)

    return { success: false as const, gradingJobId, reason }
  }

  // A supplier can cancel a job while it's Pending or Processing
  // (cancel_grading_job()). Every transition below is conditional on the
  // status this invocation expects, so a cancelled job is never moved
  // back to Processing/Completed/Failed — the update just affects no
  // rows. This only distinguishes that case so the caller gets an
  // accurate reason, rather than a generic "could not be persisted".
  async function wasCancelled() {
    const { data } = await supabase
      .from('grading_jobs')
      .select('status')
      .eq('id', gradingJobId)
      .single<{ status: string }>()
    return data?.status === 'Cancelled'
  }

  const CANCELLED_RESULT = {
    success: false as const,
    gradingJobId,
    reason: 'Grading job was cancelled.',
  }

  // ---------------------------------------------------------------------
  // 1. Load the grading job
  // ---------------------------------------------------------------------
  const { data: job, error: jobError } = await supabase
    .from('grading_jobs')
    .select('id, status, presentation_id')
    .eq('id', gradingJobId)
    .single<LoadedGradingJob>()

  if (jobError || !job) {
    // Nothing to mark Failed — the row doesn't exist.
    return { success: false, gradingJobId, reason: 'Grading job not found.' }
  }

  if (job.status !== 'Pending') {
    // "Fail clearly rather than changing its state unexpectedly" — an
    // already Processing/Completed/Failed job is left exactly as-is.
    return {
      success: false,
      gradingJobId,
      reason: `Grading job is not Pending (current status: ${job.status}).`,
    }
  }

  // ---------------------------------------------------------------------
  // 2. Resolve context: presentation -> listing, for the claimed grade.
  //    This is trusted backend code, not a client-facing action, so
  //    there is no auth.uid()-based ownership check here the way
  //    present_listing()/create_grading_job() needed one — this
  //    function is not reachable by an end user's request at all.
  // ---------------------------------------------------------------------
  const { data: presentation, error: presentationError } = await supabase
    .from('presentations')
    .select('id, listing_id')
    .eq('id', job.presentation_id)
    .single()

  if (presentationError || !presentation) {
    return markFailed('Pending', 'Associated presentation could not be loaded.')
  }

  const { data: listing, error: listingError } = await supabase
    .from('listings')
    .select('id, declared_grade')
    .eq('id', presentation.listing_id)
    .single()

  if (listingError || !listing) {
    return markFailed('Pending', 'Associated listing could not be loaded.')
  }

  // The claimed grade is used only for the verification comparison in
  // step 7, below. It is never included in any prompt/message sent to
  // the model. Explicitly validated (not just type-cast) so an
  // unexpected value here fails the job loudly rather than silently
  // deriving a verification_result against a bad claimed grade — the
  // listings.declared_grade column is NOT NULL + enum-constrained at the
  // database level, so this should be unreachable in practice, but this
  // function does not trust that invariant blindly.
  const rawClaimedGrade = listing.declared_grade

  if (rawClaimedGrade !== 'A' && rawClaimedGrade !== 'B' && rawClaimedGrade !== 'C') {
    return markFailed('Pending', 'Associated listing has no valid declared grade.')
  }

  const claimedGrade = rawClaimedGrade

  // ---------------------------------------------------------------------
  // 3. Resolve the three inspection images, in image_number order, per
  //    the flow diagram (images are loaded BEFORE the job is marked
  //    Processing — a job missing its images fails out of Pending,
  //    never acquiring a started_at).
  // ---------------------------------------------------------------------
  const { data: media, error: mediaError } = await supabase
    .from('grading_job_media')
    .select('image_number, storage_path')
    .eq('grading_job_id', gradingJobId)
    .order('image_number', { ascending: true })

  if (mediaError) {
    return markFailed('Pending', 'Inspection images could not be retrieved.')
  }

  if (!media || media.length !== 3) {
    return markFailed(
      'Pending',
      `Expected 3 inspection images, found ${media?.length ?? 0}.`
    )
  }

  // Signed URLs, not public URLs: the grading-job-media bucket has no
  // public-read policy, and this milestone does not add one. The
  // service-role client can generate a signed URL for any object in the
  // bucket regardless of RLS, which is the minimal mechanism needed here
  // — not a new storage abstraction.
  const imageUrls: string[] = []
  for (const item of media) {
    const { data: signed, error: signError } = await supabase.storage
      .from(STORAGE_BUCKET)
      .createSignedUrl(item.storage_path, SIGNED_URL_EXPIRY_SECONDS)

    if (signError || !signed) {
      return markFailed('Pending', 'One or more inspection images could not be accessed.')
    }

    imageUrls.push(signed.signedUrl)
  }

  // ---------------------------------------------------------------------
  // 4. Mark the job Processing. Still guarded by .eq('status', 'Pending')
  //    as a final atomic check, not just relying on the earlier read —
  //    the same defense-in-depth pattern used by the RPCs in 4.6/4.7.
  // ---------------------------------------------------------------------
  const startedAt = new Date().toISOString()

  const { data: markedProcessing, error: markProcessingError } = await supabase
    .from('grading_jobs')
    .update({ status: 'Processing', started_at: startedAt })
    .eq('id', gradingJobId)
    .eq('status', 'Pending')
    .select('id')

  if (markProcessingError || !markedProcessing || markedProcessing.length === 0) {
    if (await wasCancelled()) {
      return CANCELLED_RESULT
    }
    return {
      success: false,
      gradingJobId,
      reason: 'Grading job could not be transitioned to Processing.',
    }
  }

  // ---------------------------------------------------------------------
  // 5. Call the vision model. Only the prompt + three images are sent —
  //    no claimed grade, no listing id, no supplier/buyer information,
  //    no presentation metadata. Temperature 0 for deterministic output,
  //    per "deterministic generation settings appropriate for this task."
  // ---------------------------------------------------------------------
  let completion
  try {
    const openai = new OpenAI({ apiKey: openaiApiKey })

    completion = await openai.chat.completions.create({
      model: GRADING_MODEL,
      temperature: 0,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: getGradingPrompt() },
        {
          role: 'user',
          content: [
            {
              type: 'text',
              text: 'Assess the three attached images of this garment and return the JSON result.',
            },
            ...imageUrls.map((url) => ({
              type: 'image_url' as const,
              image_url: { url },
            })),
          ],
        },
      ],
    })
  } catch {
    return markFailed('Processing', 'The vision model request failed.')
  }

  const content = completion.choices?.[0]?.message?.content

  if (!content) {
    return markFailed('Processing', 'The vision model returned no content.')
  }

  // ---------------------------------------------------------------------
  // 6. Parse and validate. The model response is untrusted external
  //    data — nothing from it is persisted until it passes
  //    gradingResponseSchema in full.
  // ---------------------------------------------------------------------
  let rawParsed: unknown
  try {
    rawParsed = JSON.parse(content)
  } catch {
    return markFailed('Processing', 'The model response was not valid JSON.')
  }

  const validated = gradingResponseSchema.safeParse(rawParsed)

  if (!validated.success) {
    const firstIssue = validated.error.issues[0]
    return markFailed(
      'Processing',
      `Model response failed contract validation${
        firstIssue ? `: ${firstIssue.path.join('.')}, ${firstIssue.message}` : '.'
      }`
    )
  }

  const result = validated.data

  // ---------------------------------------------------------------------
  // 7. Derive verification_result. The application owns this — the model
  //    is never asked to compare against the claimed grade, and never
  //    sees it.
  // ---------------------------------------------------------------------
  let verificationResult: 'Match' | 'Mismatch' | 'Uncertain'
  let verificationReason: string

  if (result.assessment_status === 'uncertain') {
    verificationResult = 'Uncertain'
    verificationReason = `Assessment was uncertain: ${result.uncertainty_reason}`
  } else if (result.observed_grade === claimedGrade) {
    verificationResult = 'Match'
    verificationReason = `Observed grade ${result.observed_grade} matches the declared grade.`
  } else {
    verificationResult = 'Mismatch'
    verificationReason = `Observed grade ${result.observed_grade} does not match the declared grade ${claimedGrade}.`
  }

  // ---------------------------------------------------------------------
  // 8. Persist the result and complete the job in one update. Guarded by
  //    .eq('status', 'Processing') so this can never mark a job
  //    Completed except from the exact Processing state this same
  //    invocation just set.
  // ---------------------------------------------------------------------
  const { data: completedRows, error: persistError } = await supabase
    .from('grading_jobs')
    .update({
      observed_grade: result.observed_grade,
      assessment_status: result.assessment_status,
      confidence: result.confidence,
      assessment: result.assessment,
      defects_found: result.defects_found,
      uncertainty_reason: result.uncertainty_reason,
      verification_result: verificationResult,
      verification_reason: verificationReason,
      raw_ai_response: rawParsed,
      model: GRADING_MODEL,
      prompt_version: CURRENT_GRADING_PROMPT_VERSION,
      status: 'Completed',
      completed_at: new Date().toISOString(),
    })
    .eq('id', gradingJobId)
    .eq('status', 'Processing')
    .select('id')

  if (persistError || !completedRows || completedRows.length === 0) {
    // Cancelled while the model request was in flight: the AI response
    // can't be interrupted, so it's discarded here — the job stays
    // Cancelled.
    if (await wasCancelled()) {
      return CANCELLED_RESULT
    }
    return markFailed('Processing', 'The grading result could not be persisted.')
  }

  return { success: true, gradingJobId, verificationResult }
}