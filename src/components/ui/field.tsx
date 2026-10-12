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

// Label + control + optional hint or error.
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