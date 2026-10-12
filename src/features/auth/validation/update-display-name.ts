import { z } from 'zod'

// Matches public.users.display_name's CHECK (1-80 characters).
export const updateDisplayNameSchema = z.object({
  displayName: z
    .string()
    .trim()
    .min(1, 'Display name is required.')
    .max(80, 'Display name must be 80 characters or fewer.'),
})