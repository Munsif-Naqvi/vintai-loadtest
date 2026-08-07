import { z } from 'zod'

// Mirrors sign-up.ts's validation shape. No role field: sign-in
// authenticates an existing identity, it doesn't select one.
export const signInSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
})

export type SignInSchemaInput = z.infer<typeof signInSchema>