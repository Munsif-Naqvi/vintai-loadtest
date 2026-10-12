import { z } from 'zod'

// Validates 'session_ended' payloads rather than trusting an `as` cast.
export const sessionEndedBroadcastPayloadSchema = z.object({
  liveSessionId: z.string().min(1),
})

export type SessionEndedBroadcastPayload = z.infer<
  typeof sessionEndedBroadcastPayloadSchema
>