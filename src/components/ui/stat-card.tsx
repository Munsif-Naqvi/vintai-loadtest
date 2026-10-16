import { cn } from "@/utils/utils"

interface StatCardProps {
  label: string
  value: React.ReactNode
  // Gold accent for one highlighted figure (e.g. GMV).
  accent?: boolean
  className?: string
}

function StatCard({ label, value, accent, className }: StatCardProps) {
  return (
    <div className={cn("bg-linen flex flex-col gap-1.5 rounded-2xl p-4 content:p-5", className)}>
      <p className="text-muted-foreground text-[13px] font-medium">{label}</p>
      <p className={cn("font-heading text-2xl font-extrabold tracking-tight content:text-3xl", accent && "text-gold-ink")}>
        {value}
      </p>
    </div>
  )
}

export { StatCard }
