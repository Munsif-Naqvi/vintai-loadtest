import { z } from 'zod'

// Mirrors sign-in.ts's email validation exactly. No password field —
// this schema only validates what forgotPassword() actually needs.
export const forgotPasswordSchema = z.object({
  email: z.string().email(),
})

export type ForgotPasswordSchemaInput = z.infer<typeof forgotPasswordSchema>
