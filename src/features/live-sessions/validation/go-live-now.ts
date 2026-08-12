import { z } from 'zod'

// Mirrors create-live-session.ts's title rule. No scheduled_start_at
// here — going live now has no future time to validate.
export const goLiveNowSchema = z.object({
  title: z.string().trim().min(1, 'Title is required.').max(200),
})

export type GoLiveNowSchemaInput = z.infer<typeof goLiveNowSchema>