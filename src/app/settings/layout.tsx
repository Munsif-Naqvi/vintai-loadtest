import { AppShell } from "@/components/layout/app-shell"

// Deliberately trivial — see reseller/layout.tsx and supplier/layout.tsx's
// identical comment. /settings has no role-specific rule (it's reachable
// by any signed-in user via UserMenu's "Account" link — see
// components/layout/user-menu.tsx), so this is the same one-line AppShell
// wrap, just not scoped under /reseller/* or /supplier/*. Fixes a real
// gap: without this, /settings rendered with zero nav chrome, a dead end
// one click from every authenticated page's account menu.
export default function SettingsLayout({ children }: { children: React.ReactNode }) {
  return <AppShell>{children}</AppShell>
}
