import { HashLink } from "./hash-link"
import { Logo } from "./logo"

// Static links to real public routes only, same for every role.
const FOOTER_LINKS = [
  { href: "/live", label: "Live" },
  { href: "/listings", label: "Listings" },
  { href: "/suppliers", label: "Suppliers" },
  { href: "/#how", label: "How it works" },
  { href: "/sign-up", label: "Apply as Supplier" },
  { href: "/policies", label: "Policies" },
] as const

export function Footer() {
  return (
    <footer className="border-t border-border">
      <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-8 content:px-6 content:py-10">
        <div className="flex flex-col gap-6 content:flex-row content:items-start content:justify-between">
          <div className="flex flex-col gap-1.5">
            <Logo className="text-xl" />
            <p className="text-muted-foreground text-sm">Live wholesale vintage marketplace, UK &amp; Europe.</p>
          </div>
          <nav aria-label="Footer" className="grid grid-cols-2 gap-x-6 content:flex content:flex-wrap content:gap-x-7">
            {FOOTER_LINKS.map((link) => (
              <HashLink
                key={link.href}
                href={link.href}
                className="text-muted-foreground hover:text-foreground flex h-10 items-center text-sm font-medium"
              >
                {link.label}
              </HashLink>
            ))}
          </nav>
        </div>
        <p className="text-muted-foreground border-t border-border pt-4 text-xs">All prices in GBP.</p>
      </div>
    </footer>
  )
}
