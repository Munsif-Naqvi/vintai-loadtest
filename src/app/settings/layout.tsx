import { AppShell } from "@/components/layout/app-shell"

// /settings is open to any signed-in user, so it's wrapped here rather
// than under /reseller or /supplier.
export default function SettingsLayout({ children }: { children: React.ReactNode }) {
  return <AppShell>{children}</AppShell>
}
