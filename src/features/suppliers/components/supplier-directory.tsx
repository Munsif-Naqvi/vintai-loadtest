import Link from "next/link"
import { cn } from "@/utils/utils"
import { Card } from "@/components/ui/card"
import { EmptyState } from "@/components/ui/empty-state"
import { buttonVariants } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { SEARCH_QUERY_MAX_LENGTH } from "@/features/listings/validation/search-listings"
import { SupplierAvatar, supplierDisplayName } from "./supplier-avatar"
import { SupplierStatusBadge } from "./supplier-status-badge"
import {
  buildSupplierDirectoryHref,
  supplierProfileHref,
  type SupplierDirectoryState,
} from "../validation/supplier-directory"
import type { SupplierDirectoryEntry, SupplierDirectoryView } from "../queries/get-supplier-directory"

interface SupplierDirectoryProps {
  state: SupplierDirectoryState
  view: SupplierDirectoryView
}

function SupplierCard({ entry }: { entry: SupplierDirectoryEntry }) {
  const name = supplierDisplayName(entry.supplier.display_name)
  return (
    <li>
      <Link
        href={supplierProfileHref(entry.supplier.id)}
        className="group focus-visible:ring-ring block rounded-xl outline-none focus-visible:ring-3"
      >
        <Card className="flex-row items-center gap-3 p-3.5 transition-colors group-hover:border-foreground/30">
          <SupplierAvatar displayName={entry.supplier.display_name} avatarUrl={entry.supplier.avatar_url} />
          <div className="flex min-w-0 flex-col items-start gap-1">
            <p className="max-w-full truncate text-sm font-semibold">{name}</p>
            <SupplierStatusBadge live={entry.live} upcoming={entry.upcoming} />
          </div>
        </Card>
      </Link>
    </li>
  )
}

function emptyCopy(state: SupplierDirectoryState): { title: string; description: string } {
  if (state.query) {
    return {
      title: `No suppliers match “${state.query}”`,
      description: state.liveOnly
        ? "No supplier with a matching name is live right now."
        : "Check the spelling, or try part of the supplier's name.",
    }
  }
  if (state.liveOnly) {
    return { title: "No suppliers are live right now", description: "Browse every supplier, or check back soon." }
  }
  return { title: "No suppliers yet", description: "Verified suppliers will appear here." }
}

// The /suppliers page body: name search (a plain GET form, so the state
// lives in the URL), the optional "Live now" filter, and the results.
export function SupplierDirectory({ state, view }: SupplierDirectoryProps) {
  const chipClass = (active: boolean) =>
    cn(
      "inline-flex h-8 shrink-0 items-center gap-1 rounded-full border px-3 text-sm font-medium whitespace-nowrap transition-colors",
      active ? "border-primary bg-primary/10 text-foreground" : "border-border bg-card text-foreground hover:bg-muted"
    )

  return (
    <div className="flex flex-col gap-4">
      <form action="/suppliers" method="get" role="search" className="flex gap-2">
        <label htmlFor="supplier-search" className="sr-only">
          Search suppliers by name
        </label>
        <Input
          id="supplier-search"
          type="search"
          name="q"
          defaultValue={state.query ?? ""}
          maxLength={SEARCH_QUERY_MAX_LENGTH}
          placeholder="Search suppliers by name"
          className="bg-card h-10 flex-1"
        />
        {state.liveOnly && <input type="hidden" name="live" value="1" />}
        <button type="submit" className={cn(buttonVariants(), "h-10 px-4")}>
          Search
        </button>
      </form>

      <div role="group" aria-label="Filters" className="flex flex-wrap items-center gap-2">
        <Link
          href={buildSupplierDirectoryHref({ ...state, liveOnly: !state.liveOnly })}
          aria-pressed={state.liveOnly}
          className={chipClass(state.liveOnly)}
        >
          {state.liveOnly ? "✓ Live now" : "Live now"}
        </Link>
        {state.query && (
          <Link href={buildSupplierDirectoryHref({ ...state, query: null })} className={chipClass(false)}>
            Clear search
          </Link>
        )}
      </div>

      {view.kind === "error" ? (
        <EmptyState
          role="alert"
          title="Suppliers couldn't be loaded"
          description="This is on our end, not yours. Please try again."
          action={
            <Link href={buildSupplierDirectoryHref(state)} className={buttonVariants({ variant: "outline" })}>
              Try again
            </Link>
          }
        />
      ) : (
        <>
          {!view.sessionsAvailable && (
            <p role="status" className="text-muted-foreground text-sm">
              Live and upcoming session status is unavailable right now, so it isn&apos;t shown.
            </p>
          )}
          {view.entries.length === 0 ? (
            <EmptyState
              {...emptyCopy(state)}
              action={
                state.query || state.liveOnly ? (
                  <Link href="/suppliers" className={buttonVariants({ variant: "outline" })}>
                    Show all suppliers
                  </Link>
                ) : undefined
              }
            />
          ) : (
            <>
              <p className="text-muted-foreground text-sm">
                {view.entries.length} {view.entries.length === 1 ? "supplier" : "suppliers"}
              </p>
              <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {view.entries.map((entry) => (
                  <SupplierCard key={entry.supplier.id} entry={entry} />
                ))}
              </ul>
            </>
          )}
        </>
      )}
    </div>
  )
}
