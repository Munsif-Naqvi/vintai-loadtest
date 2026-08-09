import { z } from 'zod'

// Kept independent of listings' listing-media validation on purpose —
// grading is a separate feature and this milestone's instructions call
// for keeping it that way, even though the shape happens to be similar.
const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024 // 5MB
const ALLOWED_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const

export const MIME_TYPE_EXTENSIONS: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
}

export const captureGradingMediaSchema = z.object({
  file: z
    .instanceof(File, { message: 'A captured image is required.' })
    .refine((file) => file.size > 0, 'A captured image is required.')
    .refine(
      (file) => file.size <= MAX_FILE_SIZE_BYTES,
      'Captured image must be smaller than 5MB.'
    )
    .refine(
      (file) => ALLOWED_MIME_TYPES.includes(file.type as (typeof ALLOWED_MIME_TYPES)[number]),
      'Unsupported image format.'
    ),
})

export type CaptureGradingMediaInput = z.infer<typeof captureGradingMediaSchema>