import { Label } from "@/components/ui/label"
import { cn } from "@/utils/utils"

interface FieldProps extends React.ComponentProps<"div"> {
  label: string
  htmlFor: string
  required?: boolean
  hint?: string
  error?: string
  children: React.ReactNode
}

// Composes the EXISTING Label component (reused as-is, not
// reimplemented) with a slot for whatever input/select/textarea the
// caller passes as children, plus an optional hint or error line. This
// does not replace direct Label+Input usage anywhere in the existing
// codebase — those forms are untouched per Stage 1A's explicit "no
// page migration yet" instruction. This exists purely to reduce
// repetition in forms built during future page migration.
function Field({ label, htmlFor, required, hint, error, children, className, ...props }: FieldProps) {
  return (
    <div data-slot="field" className={cn("flex flex-col gap-1.5", className)} {...props}>
      <Label htmlFor={htmlFor}>
        {label}
        {required && <span className="text-brand-amber ml-0.5">*</span>}
      </Label>
      {children}
      {error ? (
        <p role="alert" className="text-destructive text-xs">
          {error}
        </p>
      ) : hint ? (
        <p className="text-muted-foreground text-xs">{hint}</p>
      ) : null}
    </div>
  )
}

export { Field }