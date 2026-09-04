import { redirect } from 'next/navigation'
import { getCurrentUserProfile } from '@/features/auth/server/get-current-user-profile'
import { DisplayNameForm } from '@/features/auth/components/display-name-form'
import { AvatarSection } from '@/features/auth/components/avatar-section'
import { ChangePasswordForm } from '@/features/auth/components/change-password-form'

// Available to any signed-in user (supplier or reseller) — avatar and
// password are shared account concerns, not role-specific, same as
// display_name already was.
//
// Rendered inside AppShell (see settings/layout.tsx), which already
// provides the page's outer <main>/max-width/padding — this page
// returns a plain container rather than a second nested <main>,
// matching the convention every other AppShell-wrapped page follows
// (e.g. app/supplier/page.tsx, app/reseller/orders/page.tsx). Heading
// scale matched to those same pages (text-xl font-bold) for the same
// reason. No data-fetching or business logic changed for the existing
// Account section — profile resolution and the not-signed-in redirect
// are exactly as before.
//
// Sections kept as plain headed groups (matching this page's existing
// minimal, Card-free style) rather than wrapped in Card — this page
// never used Card before this refinement, and the task's own "keep
// both sections visually simple" instruction is a reason not to start
// now, not a reason to add one.
export default async function SettingsPage() {
  const profile = await getCurrentUserProfile()

  if (!profile) {
    redirect('/sign-in')
  }

  return (
    <div className="mx-auto flex max-w-md flex-col gap-8">
      <h1 className="text-xl font-bold">Settings</h1>

      <section className="flex flex-col gap-3">
        <h2 className="text-sm font-semibold">Account</h2>
        <DisplayNameForm currentDisplayName={profile.display_name} />
      </section>

      <section className="border-border flex flex-col gap-3 border-t pt-6">
        <h2 className="text-sm font-semibold">Avatar</h2>
        <AvatarSection avatarUrl={profile.avatar_url} displayName={profile.display_name} />
      </section>

      <section className="border-border flex flex-col gap-3 border-t pt-6">
        <h2 className="text-sm font-semibold">Change Password</h2>
        <ChangePasswordForm />
      </section>
    </div>
  )
}