import { cn } from "@/utils/utils"

interface LogoProps {
  className?: string
  // "dark" for use on the dark surface (hero, dark bands).
  tone?: "light" | "dark"
}

// The VintAI wordmark. Text only, so it scales with font-size.
export function Logo({ className, tone = "light" }: LogoProps) {
  return (
    <span
      className={cn(
        "font-heading font-extrabold tracking-tight",
        tone === "light" ? "text-foreground" : "text-white",
        className
      )}
    >
      Vint<span className={tone === "light" ? "text-gold-ink" : "text-gold"}>AI</span>
    </span>
  )
}
