import { AppShell } from "@/components/layout/app-shell"

// Route group: wraps /live in AppShell without wrapping the watch page.
export default function LiveDiscoveryLayout({ children }: { children: React.ReactNode }) {
  return <AppShell>{children}</AppShell>
}
