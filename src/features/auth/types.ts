// Auth feature types. Supabase Auth (auth.users) is identity; Profile
// (public.users) is the business profile. A session doesn't imply a
// profile exists.

export type AuthMode = 'sign-in' | 'sign-up'

export interface SignInInput {
  email: string
  password: string
}

export interface SignUpInput {
  email: string
  password: string
}

// accountExists is set only by signUp() for an existing email; it never
// reveals that account's role.
export type AuthResult =
  | { success: true; requiresEmailVerification: boolean }
  | { success: false; error: string; accountExists?: true }

export type ProfileUpdateResult = { success: true } | { success: false; error: string }

export type ResendConfirmationEmailResult = { success: true } | { success: false; error: string }

// No message: Supabase never reveals whether the email has an account,
// so the client always shows the same copy.
export type ForgotPasswordResult = { success: true } | { success: false; error: string }

// invalidSession: no recovery session (link used, expired or invalid),
// so the form offers a new link instead of blaming the password.
export type ResetPasswordResult =
  | { success: true }
  | { success: false; error: string; invalidSession?: true }

// Literal values mirror the database enums and check constraints.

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

// Mirrors public.users (identity lives in auth.users).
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