import { SignInForm } from '@/features/auth/components/SignInForm'

export default function SignInPage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center gap-8 px-4">
      <div className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold">Sign in</h1>
        <p className="text-sm text-muted-foreground">
          Sign in to your account.
        </p>
      </div>

      <SignInForm />
    </main>
  )
}