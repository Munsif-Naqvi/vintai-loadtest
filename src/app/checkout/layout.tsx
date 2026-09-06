import { AppShell } from '@/components/layout/app-shell'

// Adds the existing VintAI navbar/footer to both checkout routes
// (/checkout/listing/[listingId] and /checkout/[orderId]) — same
// one-line wrap every other AppShell consumer uses (see
// settings/layout.tsx, reseller/layout.tsx, supplier/layout.tsx).
// AppShell resolves the signed-in profile itself; nothing here passes
// it anything. Checkout's own page/error/loading files were adjusted to
// render a plain <div> instead of their own <main>/min-h-screen wrapper
// (AppShell already provides that), matching the exact convention every
// other AppShell-wrapped page follows.
export default function CheckoutLayout({ children }: { children: React.ReactNode }) {
  return <AppShell>{children}</AppShell>
}
