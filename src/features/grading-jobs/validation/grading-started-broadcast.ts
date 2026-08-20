import { z } from 'zod'

// Runtime validation for the 'grading_started' Broadcast event — same
// reasoning as sessionEndedBroadcastPayloadSchema and
// gradingResultBroadcastPayloadSchema: never trust a message.payload
// shape via a bare `as` cast.
export const gradingStartedBroadcastPayloadSchema = z.object({
  presentationId: z.string().min(1),
})

export type GradingStartedBroadcastPayload = z.infer<
  typeof gradingStartedBroadcastPayloadSchema
>