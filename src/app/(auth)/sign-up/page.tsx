import { SignUpForm } from '@/src/features/auth/components/sign-up-form'

export default function SignUpPage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center gap-8 px-4">
      <div className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold">Create your account</h1>
        <p className="text-sm text-muted-foreground">
          Sign up to start buying or selling on the marketplace.
        </p>
      </div>

      <SignUpForm />
    </main>
  )
}