import { cn } from "@/utils/utils"

interface EmptyStateProps extends React.ComponentProps<"div"> {
  icon?: React.ReactNode
  title: string
  description?: string
  action?: React.ReactNode
}

// Genuinely content-free — every piece of copy, the icon, and the
// action button are supplied by whichever feature renders this (e.g.
// "No live sessions right now" vs "You haven't placed any orders yet"
// are both just callers passing different props into the same
// component). This file has no knowledge of live sessions, orders, or
// any other domain concept.
function EmptyState({ icon, title, description, action, className, ...props }: EmptyStateProps) {
  return (
    <div
      data-slot="empty-state"
      className={cn("flex flex-col items-center gap-3 py-14 px-6 text-center", className)}
      {...props}
    >
      {icon && (
        <div className="bg-muted text-muted-foreground flex size-12 items-center justify-center rounded-2xl">
          {icon}
        </div>
      )}
      <div className="flex flex-col gap-1.5">
        <p className="text-base font-semibold">{title}</p>
        {description && (
          <p className="text-muted-foreground max-w-sm text-sm leading-relaxed">{description}</p>
        )}
      </div>
      {action}
    </div>
  )
}

export { EmptyState }