import { z } from 'zod'

// Same constraint as signUpSchema.displayName — matches
// public.users.display_name's own CHECK (char_length between 1 and 80).
// Kept as its own small schema (not re-exported from sign-up.ts) since
// this one is used standalone by the profile-update action, not as part
// of a larger form.
export const updateDisplayNameSchema = z.object({
  displayName: z
    .string()
    .trim()
    .min(1, 'Display name is required.')
    .max(80, 'Display name must be 80 characters or fewer.'),
})