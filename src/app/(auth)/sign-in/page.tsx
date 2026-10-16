import Link from 'next/link'
import { Logo } from '@/components/layout/logo'
import { AppShell } from '@/components/layout/app-shell'
import { Card, CardHeader, CardContent } from '@/components/ui/card'
import { SignInForm } from '@/features/auth/components/SignInForm'

// The public shell is intentionally kept on the auth screens so users
// still see the site navigation while signing in or creating an account.
export default function SignInPage() {
  return (
    <AppShell>
      <div className="mx-auto flex min-h-[calc(100svh-56px)] lg:min-h-[calc(100svh-64px)] max-w-sm flex-col justify-center gap-6 px-4 py-12">
        <div className="flex flex-col items-center gap-1.5">
          <Logo className="text-2xl" />
          <p className="text-muted-foreground text-center text-xs">
            Live wholesale vintage marketplace, UK & Europe
          </p>
        </div>

        <Card className="gap-4 pb-6">
          <CardHeader className="gap-1">
            <h1 className="text-lg font-extrabold">Sign in</h1>
            <p className="text-muted-foreground text-xs">Welcome back.</p>
          </CardHeader>
          <CardContent>
            <SignInForm />
          </CardContent>
        </Card>

        <p className="text-muted-foreground text-center text-xs">
          New to VintAI?{' '}
          <Link href="/sign-up" className="text-primary font-bold hover:underline">
            Create an account
          </Link>
        </p>
      </div>
    </AppShell>
  )
}
