import { AppShell } from "@/components/layout/app-shell"

// Deliberately trivial — see supplier/layout.tsx's identical comment.
export default function ResellerLayout({ children }: { children: React.ReactNode }) {
  return <AppShell>{children}</AppShell>
}