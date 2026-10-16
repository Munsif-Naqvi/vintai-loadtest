import { AppShell } from "@/components/layout/app-shell"

// Wraps /suppliers and /suppliers/[id]. Public: outside the protected
// /supplier workspace (see src/lib/supabase/middleware.ts).
export default function SuppliersLayout({ children }: { children: React.ReactNode }) {
  return <AppShell>{children}</AppShell>
}
