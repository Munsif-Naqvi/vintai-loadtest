import { AppShell } from "@/components/layout/app-shell"

// Public; readable signed out or in.
export default function PoliciesLayout({ children }: { children: React.ReactNode }) {
  return <AppShell>{children}</AppShell>
}
