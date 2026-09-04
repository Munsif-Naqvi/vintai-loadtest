// Feature-level types for auth workflows and actions, plus the
// authenticated business profile model. This file is the single source of
// truth for the auth feature's public TypeScript types.
//
// Supabase Auth manages identity (auth.users) — who is signed in.
// Profile represents the application's business profile (public.users) —
// role, verification status, account status, etc. These are intentionally
// separate concepts: a valid session does not imply a profile exists, and
// a profile carries no information about session/credential state.

export type AuthMode = 'sign-in' | 'sign-up'

export interface SignInInput {
  email: string
  password: string
}

export interface SignUpInput {
  email: string
  password: string
}

// Refinement 8 (2026-08-28): accountExists is optional and only ever set
// by signUp(), true only for the specific "an account already exists for
// this email" case (see that action's own comment) — never which role it
// is. signIn()'s failures never set it; every other existing `{ success:
// false, error }` shape still satisfies this type unchanged.
export type AuthResult =
  | { success: true; requiresEmailVerification: boolean }
  | { success: false; error: string; accountExists?: true }

// For profile-update actions (e.g. updateDisplayName) — deliberately not
// AuthResult: requiresEmailVerification is meaningless for a profile
// update, and forcing it onto this shape would be a type mismatch dressed
// up as reuse, not genuine reuse.
export type ProfileUpdateResult = { success: true } | { success: false; error: string }

// For resendConfirmationEmail() — same reasoning as ProfileUpdateResult:
// requiresEmailVerification describes signUp()'s own outcome, not a
// resend's, so this is its own minimal shape rather than reusing
// AuthResult.
export type ResendConfirmationEmailResult = { success: true } | { success: false; error: string }

// For forgotPassword() — deliberately just `{ success: true }` with no
// message field. Supabase's resetPasswordForEmail() never reveals
// whether the email belongs to an account, so the client always shows
// the same fixed generic copy on success; there's nothing per-request
// for the server to send back.
export type ForgotPasswordResult = { success: true } | { success: false; error: string }

// For resetPassword(). `invalidSession` (mirrors AuthResult's
// `accountExists` convention) is set only when there's no authenticated
// recovery session to update — i.e. the recovery link was already used,
// expired, or never valid — so the form can show a "request a new link"
// CTA instead of implying the entered password itself was rejected.
export type ResetPasswordResult =
  | { success: true }
  | { success: false; error: string; invalidSession?: true }

// Business profile types (public.users). Literal values mirror the
// PostgreSQL enums/check constraints already defined in the project's
// migrations — not redefined independently.

// Matches public.users.role (raw_user_meta_data.role at signup).
export type UserRole = 'supplier' | 'reseller'

// Matches the public.supplier_verification_status enum.
export type SupplierVerificationStatus =
  | 'NotApplied'
  | 'Pending'
  | 'Verified'
  | 'Rejected'

// Matches public.users.status check constraint.
export type AccountStatus = 'active' | 'suspended' | 'deleted'

// Mirrors public.users. Identity (auth.users) is intentionally not part of
// this shape — see note above.
export interface Profile {
  id: string
  role: UserRole
  display_name: string | null
  avatar_url: string | null
  status: AccountStatus
  supplier_verification_status: SupplierVerificationStatus
  created_at: string
  updated_at: string
}