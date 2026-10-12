import OpenAI from 'openai'
import { createServiceRoleClient } from '@/lib/supabase/service-role'
import { gradingResponseSchema } from '../validation/grading-response'
import {
  getGradingPrompt,
  CURRENT_GRADING_PROMPT_VERSION,
} from '../ai/prompts/prompt-version'

// Internal entry point for trusted backend code, not a Server Action.
// Uses the service role throughout: grading_jobs has no client write
// policies and there's no current user during processing.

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
  // Fail fast before touching the DB. Read here, not at module load, so
  // importing this file never throws.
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
    // Constrained by fromStatus so a job that has moved on is never overwritten.
    await supabase
      .from('grading_jobs')
      .update({ status: 'Failed', failure_reason: reason })
      .eq('id', gradingJobId)
      .eq('status', fromStatus)

    return { success: false as const, gradingJobId, reason }
  }

  // Every transition is conditional on the expected status, so a job
  // cancelled mid-flight just matches no rows. This only reports why.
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

  // 1. Load the grading job
  const { data: job, error: jobError } = await supabase
    .from('grading_jobs')
    .select('id, status, presentation_id')
    .eq('id', gradingJobId)
    .single<LoadedGradingJob>()

  if (jobError || !job) {
    return { success: false, gradingJobId, reason: 'Grading job not found.' }
  }

  if (job.status !== 'Pending') {
    // Only Pending jobs are processed; anything else is left untouched.
    return {
      success: false,
      gradingJobId,
      reason: `Grading job is not Pending (current status: ${job.status}).`,
    }
  }

  // 2. Resolve presentation -> listing for the claimed grade. Trusted
  //    backend code, so no auth.uid() ownership check.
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

  // Used only for the step 7 comparison; never sent to the model.
  // Validated rather than cast so a bad value fails the job loudly.
  const rawClaimedGrade = listing.declared_grade

  if (rawClaimedGrade !== 'A' && rawClaimedGrade !== 'B' && rawClaimedGrade !== 'C') {
    return markFailed('Pending', 'Associated listing has no valid declared grade.')
  }

  const claimedGrade = rawClaimedGrade

  // 3. Load the three images (before marking Processing, so a job missing
  //    images fails out of Pending).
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

  // Signed URLs: the bucket has no public-read policy.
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

  // 4. Mark Processing, guarded by status = 'Pending' as the atomic check.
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

  // 5. Call the vision model with only the prompt and images: no claimed
  //    grade, ids or user data. Temperature 0 for deterministic output.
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

  // 6. Validate. Nothing from the model is persisted unless it passes
  //    gradingResponseSchema.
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

  // 7. Derive verification_result. The app does the comparison; the model
  //    never sees the claimed grade.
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

  // 8. Persist and complete in one update, guarded by status = 'Processing'.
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
    // Cancelled while the model ran: discard the response.
    if (await wasCancelled()) {
      return CANCELLED_RESULT
    }
    return markFailed('Processing', 'The grading result could not be persisted.')
  }

  return { success: true, gradingJobId, verificationResult }
}