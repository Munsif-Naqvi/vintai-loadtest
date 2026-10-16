import { redirect } from 'next/navigation'
import { getCurrentUserProfile } from '@/features/auth/server/get-current-user-profile'
import { DisplayNameForm } from '@/features/auth/components/display-name-form'
import { AvatarSection } from '@/features/auth/components/avatar-section'
import { ChangePasswordForm } from '@/features/auth/components/change-password-form'

// Any signed-in user: avatar, display name and password are account
// settings, not role-specific.
export default async function SettingsPage() {
  const profile = await getCurrentUserProfile()

  if (!profile) {
    redirect('/sign-in')
  }

  return (
    <div className="mx-auto flex max-w-md flex-col gap-8">
      <h1 className="text-3xl font-extrabold content:text-4xl">Settings</h1>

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