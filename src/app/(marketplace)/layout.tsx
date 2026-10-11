import { AppShell } from "@/components/layout/app-shell"
import { getCurrentUserProfile } from "@/features/auth/server/get-current-user-profile"

// Route group so only / gets this layout. fullBleedMain lets the
// signed-out hero render full-bleed (see hero-section.tsx).
export default async function MarketplaceLayout({ children }: { children: React.ReactNode }) {
  const profile = await getCurrentUserProfile()

  return <AppShell fullBleedMain={!profile}>{children}</AppShell>
}