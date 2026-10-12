import { z } from 'zod'

// Only client-supplied fields; server-owned columns are never read from input.
export const createLiveSessionSchema = z.object({
  title: z.string().trim().min(1, 'Title is required.').max(200),

  // datetime-local submits a string; coerce to a Date.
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