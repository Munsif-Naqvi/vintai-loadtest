"use client"

import { useState } from "react"
import { cn } from "@/utils/utils"

interface RatingInputProps {
  name: string
  legend: string
  error?: string
  disabled?: boolean
}

const LABELS = ["1 star", "2 stars", "3 stars", "4 stars", "5 stars"]

// A required 1-5 star choice: five native radio buttons (keyboard and
// screen-reader friendly, and required without JavaScript), drawn as stars.
export function RatingInput({ name, legend, error, disabled }: RatingInputProps) {
  const [value, setValue] = useState(0)
  const [hovered, setHovered] = useState(0)
  const shown = hovered || value
  const errorId = `${name}-error`

  return (
    <fieldset className="flex flex-col gap-1.5" disabled={disabled} aria-describedby={error ? errorId : undefined}>
      <legend className="mb-1.5 text-sm font-medium">
        {legend}
        <span className="text-gold-ink ml-0.5">*</span>
      </legend>
      <div className="flex items-center gap-1" onMouseLeave={() => setHovered(0)}>
        {LABELS.map((label, index) => {
          const star = index + 1
          return (
            <label
              key={star}
              onMouseEnter={() => setHovered(star)}
              className="focus-within:ring-ring/50 cursor-pointer rounded-md p-0.5 text-2xl leading-none focus-within:ring-3"
            >
              <input
                type="radio"
                name={name}
                value={star}
                required
                checked={value === star}
                onChange={() => setValue(star)}
                className="sr-only"
              />
              <span aria-hidden="true" className={cn(star <= shown ? "text-gold" : "text-border")}>
                ★
              </span>
              <span className="sr-only">{label}</span>
            </label>
          )
        })}
        <span className="text-muted-foreground ml-2 text-xs" aria-live="polite">
          {value ? LABELS[value - 1] : "Not rated"}
        </span>
      </div>
      {error && (
        <p id={errorId} role="alert" className="text-destructive text-xs">
          {error}
        </p>
      )}
    </fieldset>
  )
}
