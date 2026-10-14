import { z } from 'zod'
import { isValidTimeZone, zonedWallTimeToUtc } from '@/lib/datetime'

// Only client-supplied fields; server-owned columns are never read from input.
//
// scheduled_start_at is the raw datetime-local value: a wall-clock time
// with no zone. It is only an instant together with scheduled_time_zone,
// the supplier's browser IANA zone. Parsing it on its own (new Date(...))
// would read it in the *server's* zone, which is how sessions used to be
// stored at the wrong instant.
export const createLiveSessionSchema = z
  .object({
    title: z.string().trim().min(1, 'Title is required.').max(200),

    scheduled_start_at: z.string({ error: 'A valid scheduled start time is required.' }),

    scheduled_time_zone: z
      .string({ error: 'Your time zone could not be detected. Refresh the page and try again.' })
      .refine(isValidTimeZone, 'Your time zone could not be detected. Refresh the page and try again.'),
  })
  .transform((input, ctx) => {
    const result = zonedWallTimeToUtc(input.scheduled_start_at, input.scheduled_time_zone)

    if (!result.ok) {
      ctx.addIssue({
        code: 'custom',
        path: ['scheduled_start_at'],
        message:
          result.reason === 'nonexistent'
            ? 'That time is skipped by a daylight-saving clock change in your time zone. Choose a different time.'
            : 'A valid scheduled start time is required.',
      })
      return z.NEVER
    }

    if (result.date.getTime() <= Date.now()) {
      ctx.addIssue({
        code: 'custom',
        path: ['scheduled_start_at'],
        message: 'Scheduled start time must be in the future.',
      })
      return z.NEVER
    }

    return {
      title: input.title,
      scheduled_start_at: result.date,
      scheduled_time_zone: input.scheduled_time_zone,
    }
  })

export type CreateLiveSessionSchemaInput = z.infer<typeof createLiveSessionSchema>
