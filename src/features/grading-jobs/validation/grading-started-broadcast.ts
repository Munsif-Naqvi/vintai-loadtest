import { z } from 'zod'

// Validates 'grading_started' payloads rather than trusting an `as` cast.
export const gradingStartedBroadcastPayloadSchema = z.object({
  presentationId: z.string().min(1),
})

export type GradingStartedBroadcastPayload = z.infer<
  typeof gradingStartedBroadcastPayloadSchema
>