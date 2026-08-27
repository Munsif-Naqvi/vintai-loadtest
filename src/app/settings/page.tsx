import { redirect } from 'next/navigation'
import { getCurrentUserProfile } from '@/features/auth/server/get-current-user-profile'
import { DisplayNameForm } from '@/features/auth/components/display-name-form'

// Deliberately minimal — just display name, per this milestone's
// explicit "do not add avatar functionality yet." Available to any
// signed-in user (supplier or reseller) — display_name is a shared
// profile field, not role-specific.
//
// Rendered inside AppShell (see the new settings/layout.tsx), which
// already provides the page's outer <main>/max-width/padding — this
// page returns a plain container rather than a second nested <main>,
// matching the convention every other AppShell-wrapped page follows
// (e.g. app/supplier/page.tsx, app/reseller/orders/page.tsx). Heading
// scale matched to those same pages (text-xl font-bold) for the same
// reason. No data-fetching or business logic changed — profile
// resolution and the not-signed-in redirect are exactly as before.
export default async function SettingsPage() {
  const profile = await getCurrentUserProfile()

  if (!profile) {
    redirect('/sign-in')
  }

  return (
    <div className="mx-auto flex max-w-md flex-col gap-6">
      <h1 className="text-xl font-bold">Settings</h1>
      <DisplayNameForm currentDisplayName={profile.display_name} />
    </div>
  )
}