import { cn } from "@/utils/utils"
import { Card } from "./card"

interface StatCardProps {
  label: string
  value: React.ReactNode
  // Amber accent for one highlighted figure (e.g. GMV).
  accent?: boolean
  className?: string
}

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
