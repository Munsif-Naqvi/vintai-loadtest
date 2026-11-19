import { z } from 'zod'
import type { RoomState } from '../../../live-rooms/src/protocol'
import type { PublicListing } from '@/features/listings/types'
import type { GradingJobResult } from '@/features/grading-jobs/types'
import type { UpcomingListing } from './queries/get-upcoming-listings-for-live-session'
import { gradingResultBroadcastPayloadSchema } from './validation/grading-result-broadcast'
import { gradingStartedBroadcastPayloadSchema } from '@/features/grading-jobs/validation/grading-started-broadcast'

// What the app puts in a live room's state (realtime/live-room.ts) and the
// watch page reads back (hooks/use-live-room.ts). The room relays these as
// plain JSON, so the page checks them before using them: anything that
// doesn't match is treated as absent, never shown half-formed.
// Shared by server and browser: no server-only imports here.

export interface RoomPresentation {
  presentationId: string
  listingId: string
  // null if the listing is no longer publicly viewable.
  listing: PublicListing | null
}

export type RoomGrading =
  | { status: 'started'; presentationId: string }
  | { status: 'result'; presentationId: string; gradingJobId: string; result: GradingJobResult }

const publicListingSchema = z
  .object({
    id: z.string().min(1),
    title: z.string(),
    brand: z.string(),
    category: z.string(),
    price: z.number(),
    available_quantity: z.number(),
    declared_grade: z.enum(['A', 'B', 'C']),
    status: z.enum(['Published', 'OutOfStock']),
  })
  .passthrough()

const presentationSchema = z.object({
  presentationId: z.string().min(1),
  listingId: z.string().min(1),
  listing: publicListingSchema.nullable(),
})

const upcomingSchema = z.array(
  z
    .object({
      id: z.string().min(1),
      title: z.string(),
      brand: z.string(),
      category: z.string(),
      price: z.number(),
      declared_grade: z.enum(['A', 'B', 'C']),
    })
    .passthrough()
)

const gradingSchema = z.discriminatedUnion('status', [
  gradingStartedBroadcastPayloadSchema.extend({ status: z.literal('started') }),
  gradingResultBroadcastPayloadSchema.extend({ status: z.literal('result') }),
])

export function readRoomPresentation(state: RoomState | null): RoomPresentation | null {
  const parsed = presentationSchema.safeParse(state?.presentation)
  return parsed.success ? (parsed.data as RoomPresentation) : null
}

export function readRoomUpcoming(state: RoomState | null): UpcomingListing[] | null {
  const parsed = upcomingSchema.safeParse(state?.upcoming)
  return parsed.success ? (parsed.data as UpcomingListing[]) : null
}

export function readRoomGrading(state: RoomState | null): RoomGrading | null {
  const parsed = gradingSchema.safeParse(state?.grading)
  return parsed.success ? (parsed.data as RoomGrading) : null
}
