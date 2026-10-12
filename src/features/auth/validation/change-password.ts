import { z } from 'zod'

// Same 8-character minimum as elsewhere. currentPassword is verified
// server-side by re-authenticating.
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
