import { z } from 'zod'

// Same 8-character minimum as sign-up.ts/sign-in.ts — this project's
// existing password convention, not a new rule invented for this flow.
export const resetPasswordSchema = z
  .object({
    password: z.string().min(8, 'Password must be at least 8 characters.'),
    confirmPassword: z.string(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "Passwords don't match.",
    path: ['confirmPassword'],
  })

export type ResetPasswordSchemaInput = z.infer<typeof resetPasswordSchema>
