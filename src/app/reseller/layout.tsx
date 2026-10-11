import { AppShell } from "@/components/layout/app-shell"

// AppShell resolves the profile itself, so no props are needed.
export default function SupplierLayout({ children }: { children: React.ReactNode }) {
  return <AppShell>{children}</AppShell>
}