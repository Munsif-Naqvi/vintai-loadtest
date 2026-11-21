"use client"

import { useEffect, type ComponentProps, type MouseEvent } from "react"
import Link from "next/link"

type HashLinkProps = Omit<ComponentProps<typeof Link>, "href"> & { href: string }

// Next treats a click to the current URL (same path and hash) as a no-op,
// so a second "How it works" click did nothing. This scrolls the section
// into view every time (respecting scroll-margin), focuses it if
// focusable, and pushes history only when the hash changes, like a native
// anchor. Returns false to leave the click to normal navigation.
export function scrollToSamePageSection(event: MouseEvent<HTMLAnchorElement>, href: string): boolean {
  // Modified clicks and non-primary buttons keep default behaviour.
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
    return false
  }

  const url = new URL(href, window.location.href)
  if (!url.hash || url.origin !== window.location.origin || url.pathname !== window.location.pathname || url.search !== window.location.search) {
    return false
  }

  const target = document.getElementById(decodeURIComponent(url.hash.slice(1)))
  // No such section on this page (e.g. signed-in homepage): normal navigation.
  if (!target) return false

  event.preventDefault()
  if (window.location.hash !== url.hash) {
    // Integrates with the Next router (see Next's "Native History API").
    window.history.pushState(null, "", url.hash)
  }
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches
  target.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" })
  if (target.tabIndex >= 0 || target.hasAttribute("tabindex")) {
    target.focus({ preventScroll: true })
  }
  return true
}

export function HashLink({ href, onClick, ...props }: HashLinkProps) {
  return (
    <Link
      href={href}
      onClick={(event) => {
        onClick?.(event)
        scrollToSamePageSection(event, href)
      }}
      {...props}
    />
  )
}

// For arriving from another page ("/#how" from /listings): a page behind a
// loading.tsx commits its skeleton first, so Next's hash scroll finds
// nothing. This scrolls once when the section mounts, if the URL still
// points at it.
export function ScrollToSectionOnArrival({ id }: { id: string }) {
  useEffect(() => {
    if (decodeURIComponent(window.location.hash.slice(1)) !== id) return
    document.getElementById(id)?.scrollIntoView({ block: "start" })
  }, [id])
  return null
}
