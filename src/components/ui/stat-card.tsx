import { cn } from "@/utils/utils"
import { Card } from "./card"

interface StatCardProps {
  label: string
  value: React.ReactNode
  // Presentational only — lets a caller apply the wireframe's amber
  // accent to one figure (e.g. GMV) without this component knowing
  // anything about GMV, orders, or any other domain concept. Compare
  // StatusPill's `tone` prop: same boundary, generic vocabulary.
  accent?: boolean
  className?: string
}

// Generic value+label tile — genuinely feature-agnostic, same boundary
// components/ui/* already holds to (Badge/StatusPill take a tone prop
// with no idea what "Paid" means; this takes a value with no idea what
// it's counting).
function StatCard({ label, value, accent, className }: StatCardProps) {
  return (
    <Card className={cn("gap-1 p-4", className)}>
      <p className={cn("text-xl font-extrabold", accent && "text-brand-amber")}>{value}</p>
      <p className="text-muted-foreground text-[11px] font-semibold tracking-wide uppercase">
        {label}
      </p>
    </Card>
  )
}

export { StatCard }
