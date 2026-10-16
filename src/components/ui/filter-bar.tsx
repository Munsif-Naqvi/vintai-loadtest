"use client"

import { useEffect, useId, useRef, type FormEvent } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { cn } from "@/utils/utils"

export interface FilterBarOption {
  label: string
  href: string
  active: boolean
}

interface FilterBarProps {
  // Names the chip group for assistive tech, e.g. "Filter by status".
  optionsLabel: string
  options: FilterBarOption[]
  // Path the search form submits to (GET).
  action: string
  // Current values the form must carry along (e.g. the selected status).
  hiddenFields?: Record<string, string | null>
  search: { name: string; label: string; placeholder: string; defaultValue: string | null; maxLength?: number }
  // Optional dropdown, applied as soon as it changes.
  select?: { name: string; label: string; allLabel: string; options: readonly string[]; value: string | null }
  // Link that clears every filter; shown only when something is active.
  resetHref: string | null
}

// A page-level filter bar: a row of option chips (links), plus a GET form
// with a search box and an optional dropdown. Generic: callers build every
// href and value, so all filter state stays in the URL. Without JavaScript
// it is a normal GET form; with it, empty fields are left out of the URL.
export function FilterBar({ optionsLabel, options, action, hiddenFields = {}, search, select, resetHref }: FilterBarProps) {
  const router = useRouter()
  const formRef = useRef<HTMLFormElement>(null)
  const optionsRef = useRef<HTMLElement>(null)
  const id = useId()

  // On phones the chip row scrolls sideways; bring the active chip into
  // view (e.g. "Payment Failed" at the far end). Scrolls the row only.
  useEffect(() => {
    const row = optionsRef.current
    const active = row?.querySelector<HTMLElement>('[aria-current="true"]')
    if (!row || !active || row.scrollWidth <= row.clientWidth) return
    row.scrollLeft = active.offsetLeft - (row.clientWidth - active.offsetWidth) / 2
  }, [])

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const params = new URLSearchParams()
    for (const [name, value] of new FormData(event.currentTarget)) {
      const text = String(value).trim()
      if (text !== "") params.set(name, text)
    }
    const query = params.toString()
    router.push(query ? `${action}?${query}` : action)
  }

  return (
    <div className="flex flex-col gap-3">
      <nav
        ref={optionsRef}
        aria-label={optionsLabel}
        className="scrollbar-none relative -mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:pb-0"
      >
        {options.map((option) => (
          <Link
            key={option.label}
            href={option.href}
            aria-current={option.active ? "true" : undefined}
            className={cn(
              "inline-flex h-11 shrink-0 items-center rounded-full border px-4 text-sm font-medium whitespace-nowrap transition-colors sm:h-10",
              option.active
                ? "border-foreground bg-foreground text-background"
                : "border-input bg-background text-foreground hover:border-foreground"
            )}
          >
            {option.label}
          </Link>
        ))}
      </nav>

      <form
        ref={formRef}
        action={action}
        method="get"
        role="search"
        onSubmit={onSubmit}
        className="flex flex-col gap-2 sm:flex-row sm:items-center"
      >
        {Object.entries(hiddenFields).map(([name, value]) =>
          value ? <input key={name} type="hidden" name={name} value={value} /> : null
        )}

        <div className="border-input focus-within:border-foreground focus-within:ring-ring/50 flex min-w-0 flex-1 items-center gap-2 rounded-full border bg-background p-1 pl-4 focus-within:ring-3">
          <label htmlFor={`${id}-search`} className="sr-only">
            {search.label}
          </label>
          <input
            id={`${id}-search`}
            name={search.name}
            type="search"
            enterKeyHint="search"
            maxLength={search.maxLength}
            defaultValue={search.defaultValue ?? ""}
            placeholder={search.placeholder}
            className="placeholder:text-muted-foreground h-10 min-w-0 flex-1 bg-transparent text-base outline-none sm:h-9 md:text-sm"
          />
          <button
            type="submit"
            className="bg-primary text-primary-foreground hover:bg-primary/88 h-10 shrink-0 rounded-full px-5 text-sm font-semibold sm:h-9"
          >
            Search
          </button>
        </div>

        {select && (
          <div className="flex items-center gap-2">
            <label htmlFor={`${id}-select`} className="sr-only">
              {select.label}
            </label>
            <select
              id={`${id}-select`}
              name={select.name}
              defaultValue={select.value ?? ""}
              onChange={() => formRef.current?.requestSubmit()}
              className={cn(
                "border-input focus-visible:ring-ring/50 h-12 w-full min-w-0 rounded-full border bg-background px-4 text-base outline-none focus-visible:ring-3 sm:h-11 sm:w-auto md:text-sm",
                select.value && "border-foreground font-semibold"
              )}
            >
              <option value="">{select.allLabel}</option>
              {select.options.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          </div>
        )}

        {resetHref && (
          <Link
            href={resetHref}
            className="text-muted-foreground hover:text-foreground flex h-11 shrink-0 items-center justify-center px-2 text-sm font-semibold underline-offset-4 hover:underline"
          >
            Clear filters
          </Link>
        )}
      </form>
    </div>
  )
}
