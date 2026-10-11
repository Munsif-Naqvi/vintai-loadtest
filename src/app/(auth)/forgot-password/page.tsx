import Link from 'next/link'
import { Card, CardContent } from '@/components/ui/card'
import { ForgotPasswordForm } from '@/features/auth/components/forgot-password-form'

// The heading lives inside ForgotPasswordForm, which has two states
// (request and confirmation).
export default function ForgotPasswordPage() {
  return (
    <div className="mx-auto flex min-h-screen max-w-sm flex-col justify-center gap-6 px-4 py-12">
      <div className="flex flex-col items-center gap-1.5">
        <p className="text-xl font-extrabold tracking-tight">
          Vint<span className="text-brand-amber">AI</span>
        </p>
        <p className="text-muted-foreground text-center text-xs">
          Live wholesale vintage marketplace, UK & Europe
        </p>
      </div>

      <Card className="gap-4 pb-6">
        <CardContent className="pt-5">
          <ForgotPasswordForm />
        </CardContent>
      </Card>

      <p className="text-muted-foreground text-center text-xs">
        Remembered your password?{' '}
        <Link href="/sign-in" className="text-primary font-bold hover:underline">
          Sign in
        </Link>
      </p>
    </div>
  )
}
