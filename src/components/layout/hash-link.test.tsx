import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import type { MouseEvent } from 'react'
import { scrollToSamePageSection } from './hash-link'

// The click handler behind the "How it works" links. Real-browser
// behaviour (repeated clicks, sticky-header offset, Back, keyboard) was
// checked with Playwright; these pin the decisions with a stubbed window.
function click(patch: Partial<MouseEvent<HTMLAnchorElement>> = {}) {
  const event = {
    button: 0, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false, defaultPrevented: false,
    preventDefault: vi.fn(),
    ...patch,
  }
  return event as unknown as MouseEvent<HTMLAnchorElement> & { preventDefault: ReturnType<typeof vi.fn> }
}

let section: { scrollIntoView: ReturnType<typeof vi.fn>; focus: ReturnType<typeof vi.fn>; tabIndex: number; hasAttribute: () => boolean } | null
const pushState = vi.fn()

function onPage(url: string) {
  const location = new URL(url)
  vi.stubGlobal('window', {
    location,
    history: { pushState },
    matchMedia: () => ({ matches: false }),
  })
  vi.stubGlobal('document', { getElementById: (id: string) => (id === 'how' ? section : null) })
}

beforeEach(() => {
  pushState.mockReset()
  section = { scrollIntoView: vi.fn(), focus: vi.fn(), tabIndex: -1, hasAttribute: () => true }
})
afterEach(() => vi.unstubAllGlobals())

describe('scrollToSamePageSection', () => {
  it('on the page already: scrolls to the section every time, adding the hash to history once', () => {
    onPage('https://vintai.test/')
    const first = click()
    expect(scrollToSamePageSection(first, '/#how')).toBe(true)
    expect(first.preventDefault).toHaveBeenCalled()
    expect(pushState).toHaveBeenCalledWith(null, '', '#how')
    expect(section!.scrollIntoView).toHaveBeenCalledWith({ behavior: 'smooth', block: 'start' })
    expect(section!.focus).toHaveBeenCalledWith({ preventScroll: true })

    // The URL now has the hash: further clicks still scroll, without new history entries.
    onPage('https://vintai.test/#how')
    for (let i = 0; i < 3; i++) expect(scrollToSamePageSection(click(), '/#how')).toBe(true)
    expect(pushState).toHaveBeenCalledTimes(1)
    expect(section!.scrollIntoView).toHaveBeenCalledTimes(4)
  })

  it('respects reduced motion', () => {
    onPage('https://vintai.test/')
    vi.stubGlobal('window', { ...window, matchMedia: () => ({ matches: true }) })
    scrollToSamePageSection(click(), '/#how')
    expect(section!.scrollIntoView).toHaveBeenCalledWith({ behavior: 'auto', block: 'start' })
  })

  it('another page, a missing section, or a modified click is left to normal navigation', () => {
    onPage('https://vintai.test/listings')
    expect(scrollToSamePageSection(click(), '/#how')).toBe(false)

    onPage('https://vintai.test/')
    section = null // e.g. the signed-in homepage has no How it works section
    expect(scrollToSamePageSection(click(), '/#how')).toBe(false)

    section = { scrollIntoView: vi.fn(), focus: vi.fn(), tabIndex: -1, hasAttribute: () => true }
    for (const modifier of [{ metaKey: true }, { ctrlKey: true }, { shiftKey: true }, { altKey: true }, { button: 1 }]) {
      const event = click(modifier)
      expect(scrollToSamePageSection(event, '/#how')).toBe(false)
      expect(event.preventDefault).not.toHaveBeenCalled()
    }
    expect(scrollToSamePageSection(click(), '/listings')).toBe(false) // no hash at all
    expect(section.scrollIntoView).not.toHaveBeenCalled()
  })
})
