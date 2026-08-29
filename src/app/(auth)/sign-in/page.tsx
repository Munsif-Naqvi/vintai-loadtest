import Link from 'next/link'
import { AppShell } from '@/components/layout/app-shell'
import { Card, CardHeader, CardContent } from '@/components/ui/card'
import { SignInForm } from '@/features/auth/components/SignInForm'

// The public shell is intentionally kept on the auth screens so users
// still see the site navigation while signing in or creating an account.
export default function SignInPage() {
  return (
    <AppShell>
      <div className="mx-auto flex min-h-[calc(100vh-3rem)] max-w-sm flex-col justify-center gap-6 px-4 py-12">
        <div className="flex flex-col items-center gap-1.5">
          <p className="text-xl font-extrabold tracking-tight">
            Vint<span className="text-brand-amber">AI</span>
          </p>
          <p className="text-muted-foreground text-center text-xs">
            Live wholesale vintage marketplace — UK & Europe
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
