import { AppShell } from "@/components/layout/app-shell"

// Wraps /listings and /listings/[id].
export default function ListingsLayout({ children }: { children: React.ReactNode }) {
  return <AppShell>{children}</AppShell>
}
