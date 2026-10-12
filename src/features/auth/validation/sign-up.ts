import { z } from 'zod'
import type { UserRole } from '../types'

// `satisfies` keeps this in sync with UserRole.
const USER_ROLES = ['supplier', 'reseller'] as const satisfies readonly UserRole[]

export const signUpSchema = z.object({
  email: z.string().email(),
  // Stricter than Supabase's default minimum of 6.
  password: z.string().min(8),
  role: z.enum(USER_ROLES),
  // Matches public.users.display_name's CHECK (1-80 characters).
  displayName: z
    .string()
    .trim()
    .min(1, 'Display name is required.')
    .max(80, 'Display name must be 80 characters or fewer.'),
})

export type SignUpSchemaInput = z.infer<typeof signUpSchema>