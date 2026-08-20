import { z } from 'zod'
import type { UserRole } from '../types'

// Must stay in sync with UserRole in ../types.ts. Kept as a runtime const
// here only because Zod needs actual values to validate against — the
// `satisfies` check ensures this array can't silently drift from the type.
const USER_ROLES = ['supplier', 'reseller'] as const satisfies readonly UserRole[]

export const signUpSchema = z.object({
  email: z.string().email(),
  // 8 characters is the project's minimum; Supabase Auth's own default
  // minimum is 6, so this is intentionally stricter.
  password: z.string().min(8),
  role: z.enum(USER_ROLES),
  // Matches public.users.display_name's own CHECK constraint exactly
  // (char_length between 1 and 80) — not an arbitrary UI rule.
  displayName: z
    .string()
    .trim()
    .min(1, 'Display name is required.')
    .max(80, 'Display name must be 80 characters or fewer.'),
})

export type SignUpSchemaInput = z.infer<typeof signUpSchema>