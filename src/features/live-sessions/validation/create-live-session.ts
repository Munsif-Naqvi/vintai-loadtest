import { z } from 'zod'

// Mirrors the validation conventions established in the listings feature
// (src/features/listings/validation/create-listing.ts). Only the two
// client-supplied fields are validated here — supplier_id, status,
// started_at, ended_at, and cloudflare_stream_id are never part of this
// schema and are never read from client input.
export const createLiveSessionSchema = z.object({
  title: z.string().trim().min(1, 'Title is required.').max(200),

  // datetime-local input submits a string; coerced to a Date so it can be
  // validated as an actual point in time.
  scheduled_start_at: z.coerce
    .date({
      error:  'A valid scheduled start time is required.' ,
    })
    .refine(
      (date) => date.getTime() > Date.now(),
      'Scheduled start time must be in the future.'
    ),
})

export type CreateLiveSessionSchemaInput = z.infer<typeof createLiveSessionSchema>