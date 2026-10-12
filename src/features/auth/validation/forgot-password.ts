import { z } from 'zod'

export const forgotPasswordSchema = z.object({
  email: z.string().email(),
})

export type ForgotPasswordSchemaInput = z.infer<typeof forgotPasswordSchema>
