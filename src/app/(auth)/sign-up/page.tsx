import Link from 'next/link'
import { AppShell } from '@/components/layout/app-shell'
import { Card, CardContent } from '@/components/ui/card'
import { SignUpForm } from '@/features/auth/components/SignUpForm'

// Keep the public shell on auth pages so visitors retain the main site
// navigation while they sign up or log in.
export default function SignUpPage() {
  return (
    <AppShell>
      <div className="mx-auto flex min-h-[calc(100vh-3rem)] max-w-sm flex-col justify-center gap-6 px-4 py-12">
        <div className="flex flex-col items-center gap-1.5">
          <p className="text-xl font-extrabold tracking-tight">
            Vint<span className="text-brand-amber">AI</span>
          </p>
          <p className="text-muted-foreground text-center text-xs">
            Live wholesale vintage marketplace for UK & Europe
          </p>
        </div>

        <Card className="gap-4 pb-6">
          <CardContent className="pt-5">
            <SignUpForm />
          </CardContent>
        </Card>

        <p className="text-muted-foreground text-center text-xs">
          Already have an account?{' '}
          <Link href="/sign-in" className="text-primary font-bold hover:underline">
            Sign in
          </Link>
        </p>
      </div>
    </AppShell>
  )
}
