import { z } from 'zod'

// Same limits as listing media.
const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024 // 5MB
const ALLOWED_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const

export const uploadAvatarSchema = z.object({
  file: z
    .instanceof(File, { message: 'An image file is required.' })
    .refine((file) => file.size > 0, 'An image file is required.')
    .refine(
      (file) => file.size <= MAX_FILE_SIZE_BYTES,
      'Image must be smaller than 5MB.'
    )
    .refine(
      (file) => ALLOWED_MIME_TYPES.includes(file.type as (typeof ALLOWED_MIME_TYPES)[number]),
      'Only JPEG, PNG, or WEBP images are allowed.'
    ),
})

export type UploadAvatarInput = z.infer<typeof uploadAvatarSchema>
