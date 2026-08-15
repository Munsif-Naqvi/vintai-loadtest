import { z } from 'zod'

// Runtime validation for the 'session_ended' Broadcast event, same
// reasoning as gradingResultBroadcastPayloadSchema: never trust a
// message.payload shape via a bare `as` cast.
export const sessionEndedBroadcastPayloadSchema = z.object({
  liveSessionId: z.string().min(1),
})

export type SessionEndedBroadcastPayload = z.infer<
  typeof sessionEndedBroadcastPayloadSchema
>