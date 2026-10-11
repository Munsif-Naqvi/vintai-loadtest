import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/utils/utils"

// Same tones as Badge, but a more prominent pill for a current state
// (the order lifecycle). Features map their statuses onto these tones.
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