import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/utils/utils"

// Shares the exact same tone vocabulary as Badge (neutral/success/
// warning/info/destructive) for visual consistency, but is a distinct
// component rather than "Badge with a size prop" — the wireframe
// itself draws a real distinction between compact static badges
// (.badge-*, used for things like Draft/Published/Verified) and this
// more prominent pill specifically for displaying a CURRENT state
// (.status-pill-*, used exclusively for the order lifecycle:
// Pending/Paid/Shipped/Completed/Payment Failed). Feature code is
// responsible for mapping its own order status onto one of these
// tones — this component has no idea what "Paid" or "Shipped" means.
const statusPillVariants = cva(
  "inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold whitespace-nowrap [&_svg]:size-3.5 [&_svg]:pointer-events-none",
  {
    variants: {
      tone: {
        neutral: "bg-muted text-muted-foreground border border-border",
        success: "bg-success-muted text-success",
        warning: "bg-warning-muted text-warning",
        info: "bg-info-muted text-info",
        destructive: "bg-destructive-muted text-destructive",
      },
    },
    defaultVariants: {
      tone: "neutral",
    },
  }
)

function StatusPill({
  className,
  tone,
  ...props
}: React.ComponentProps<"span"> & VariantProps<typeof statusPillVariants>) {
  return (
    <span
      data-slot="status-pill"
      className={cn(statusPillVariants({ tone, className }))}
      {...props}
    />
  )
}

export { StatusPill, statusPillVariants }