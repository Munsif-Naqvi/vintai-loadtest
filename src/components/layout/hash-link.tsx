"use client"

import { useEffect, type ComponentProps, type MouseEvent } from "react"
import Link from "next/link"

type HashLinkProps = Omit<ComponentProps<typeof Link>, "href"> & { href: string }

// Scrolls to an in-page section when `href` points at one on the current
// page (e.g. "/#how" while on "/"). Next's router treats a click whose URL
// already matches the current one (same path and hash) as a no-op, so a
// second click on "How it works" after scrolling away did nothing. Here
// every such click scrolls the section into view (honouring its
// scroll-margin, which clears the sticky header), moves focus to it when
// it is focusable, and adds a history entry only when the hash changes,
// as a native anchor would. Returns false when the click should be left
// to normal navigation. Exported for testing.
export function scrollToSamePageSection(event: MouseEvent<HTMLAnchorElement>, href: string): boolean {
  // Modified clicks (new tab/window, download) and non-primary buttons
  // keep their default behaviour.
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

// A Link for routes that may point at an in-page section ("/#how"):
// same-page clicks always scroll to the section; everything else is a
// normal Link.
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

// Rendered inside a section that a link can target from another page
// ("/#how" clicked on /listings). Next scrolls to the hash when the new
// page first commits, but a page behind a loading.tsx boundary commits its
// skeleton first, without the section, so the scroll finds nothing and the
// visitor lands at the top. This scrolls once, when the section itself
// mounts, if the URL still points at it. No timers: mounting is exactly
// when the target starts to exist.
export function ScrollToSectionOnArrival({ id }: { id: string }) {
  useEffect(() => {
    if (decodeURIComponent(window.location.hash.slice(1)) !== id) return
    document.getElementById(id)?.scrollIntoView({ block: "start" })
  }, [id])
  return null
}
