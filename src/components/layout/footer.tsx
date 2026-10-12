import Link from "next/link"

// Same dark treatment as the header. Deliberately minimal.
export function Footer() {
  return (
    <footer className="bg-sidebar">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-5 content:px-6">
        <span className="text-sidebar-foreground text-sm font-extrabold tracking-tight">
          Vint<span className="text-brand-amber">AI</span>
        </span>
        <Link
          href="/policies"
          className="text-sidebar-foreground/70 hover:text-sidebar-foreground text-sm font-medium"
        >
          Policies
        </Link>
      </div>
    </footer>
  )
}
