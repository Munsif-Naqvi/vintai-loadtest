import { cn } from "@/utils/utils"

// Uses Tailwind's built-in animate-pulse rather than reproducing the
// wireframe's custom shimmer-gradient keyframe — the wireframe's
// version is a nicer visual detail, but a plain opacity pulse achieves
// the same "this is loading" communication with zero new CSS, matching
// the instruction not to blindly reproduce every wireframe detail if
// it isn't actually load-bearing. Easy to swap for a custom shimmer
// later if the plainer version reads as insufficient once seen in the
// real app.
function Skeleton({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="skeleton"
      className={cn("bg-muted animate-pulse rounded-md", className)}
      {...props}
    />
  )
}

export { Skeleton }