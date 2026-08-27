import Link from 'next/link'
import { Card, CardContent } from '@/components/ui/card'
import { SignUpForm } from '@/features/auth/components/SignUpForm'

// Restyled to match the approved VintAI auth wireframe. Unlike
// /sign-in, the heading and back-navigation here are dynamic per
// step (see SignUpForm) — this page owns only the outer centered
// container and the Card boundary, not the heading itself. No
// layout.tsx wraps this route group with AppShell (see
// ui-architecture.md — auth pages are intentionally outside the
// shell), same as before this migration.
export default function SignUpPage() {
  return (
    <div className="mx-auto flex min-h-screen max-w-sm flex-col justify-center gap-6 px-4 py-12">
      <div className="flex flex-col items-center gap-1.5">
        <p className="text-xl font-extrabold tracking-tight">
          Vint<span className="text-brand-amber">AI</span>
        </p>
        <p className="text-muted-foreground text-center text-xs">
          Live wholesale vintage marketplace — UK & Europe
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
  )
}
