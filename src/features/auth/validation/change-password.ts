import { z } from 'zod'

// Same 8-character minimum as sign-up.ts/sign-in.ts/reset-password.ts —
// this project's existing password convention, not a new rule invented
// for this flow. currentPassword only needs to be non-empty here; its
// correctness is verified server-side against Supabase Auth itself
// (changePassword() re-authenticates with it), not by this schema.
export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Enter your current password.'),
    newPassword: z.string().min(8, 'New password must be at least 8 characters.'),
    confirmNewPassword: z.string(),
  })
  .refine((data) => data.newPassword === data.confirmNewPassword, {
    message: "New passwords don't match.",
    path: ['confirmNewPassword'],
  })

export type ChangePasswordSchemaInput = z.infer<typeof changePasswordSchema>
