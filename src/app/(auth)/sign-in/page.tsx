import Link from 'next/link'
import { Card, CardHeader, CardContent } from '@/components/ui/card'
import { SignInForm } from '@/features/auth/components/SignInForm'

// Restyled to match the approved VintAI auth wireframe (centered logo +
// tagline, a single card containing the heading and form, a switch-auth
// link below). No layout.tsx wraps this route group with AppShell (see
// ui-architecture.md — auth pages are intentionally outside the shell),
// so this page owns its own centered container exactly as it did before
// this migration; nothing about that Server/Client boundary changed.
// SignInForm's own action, fields, and validation are entirely
// unchanged — only presentation moved between this file and that one.
export default function SignInPage() {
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
  )
}
