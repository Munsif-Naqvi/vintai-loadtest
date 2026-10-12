import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import { Card, CardContent } from '@/components/ui/card'
import { EmptyState } from '@/components/ui/empty-state'
import { buttonVariants } from '@/components/ui/button'
import { ResetPasswordForm } from '@/features/auth/components/reset-password-form'

interface ResetPasswordPageProps {
  searchParams: Promise<{ error?: string }>
}

function AlertIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 22 22" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M11 3l9 16H2L11 3z" />
      <path d="M11 9v4" />
      <path d="M11 16.5h.01" />
    </svg>
  )
}

// Reached from the reset email via /auth/callback. Shows the error that
// route appended, or checks for the recovery session it set.
// auth.getUser() also catches direct visits without a recovery link.
export default async function ResetPasswordPage({ searchParams }: ResetPasswordPageProps) {
  const { error } = await searchParams

  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  const hasValidRecoverySession = !error && user !== null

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
        {hasValidRecoverySession ? (
          <CardContent className="pt-5">
            <ResetPasswordForm />
          </CardContent>
        ) : (
          <CardContent>
            <EmptyState
              icon={<AlertIcon />}
              title="This reset link isn't valid"
              description="It may have expired or already been used. Request a new password reset link to continue."
              action={
                <Link
                  href="/forgot-password"
                  className={buttonVariants({ className: 'w-full' })}
                >
                  Request a new link
                </Link>
              }
            />
          </CardContent>
        )}
      </Card>
    </div>
  )
}
