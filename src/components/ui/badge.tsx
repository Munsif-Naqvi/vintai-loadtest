import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/utils/utils"

// Generic tones only; feature components map their states onto these.
const badgeVariants = cva(
  "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap [&_svg]:size-3 [&_svg]:pointer-events-none",
  {
    variants: {
      tone: {
        neutral: "bg-muted text-muted-foreground border border-border",
        success: "bg-success-muted text-success",
        warning: "bg-warning-muted text-warning",
        info: "bg-info-muted text-info",
        destructive: "bg-destructive-muted text-destructive",
        outline: "border border-border text-foreground",
        gold: "bg-gold-muted text-gold-ink border border-gold/50",
      },
    },
    defaultVariants: {
      tone: "neutral",
    },
  }
)

function Badge({
  className,
  tone,
  ...props
}: React.ComponentProps<"span"> & VariantProps<typeof badgeVariants>) {
  return (
    <span data-slot="badge" className={cn(badgeVariants({ tone, className }))} {...props} />
  )
}

export { Badge, badgeVariants }