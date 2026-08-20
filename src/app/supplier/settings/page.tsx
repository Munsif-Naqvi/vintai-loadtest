import { redirect } from 'next/navigation'
import { getCurrentUserProfile } from '@/features/auth/server/get-current-user-profile'
import { DisplayNameForm } from '@/features/auth/components/display-name-form'

// Deliberately minimal — just display name, per this milestone's
// explicit "do not add avatar functionality yet." Available to any
// signed-in user (supplier or reseller) — display_name is a shared
// profile field, not role-specific.
export default async function SettingsPage() {
  const profile = await getCurrentUserProfile()

  if (!profile) {
    redirect('/sign-in')
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col gap-6 px-4 py-12">
      <h1 className="text-2xl font-semibold">Settings</h1>
      <DisplayNameForm currentDisplayName={profile.display_name} />
    </main>
  )
}