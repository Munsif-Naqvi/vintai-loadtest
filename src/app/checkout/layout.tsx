import { AppShell } from '@/components/layout/app-shell'

// Wraps both checkout routes in AppShell.
export default function CheckoutLayout({ children }: { children: React.ReactNode }) {
  return <AppShell>{children}</AppShell>
}
