'use client'

import { useEffect, useRef, useState } from 'react'
import { normalizeSearchQuery, SUGGEST_QUERY_MIN_LENGTH } from '../validation/search-listings'
import type { ListingSuggestion, SearchInterpretation } from '../types'

export const SUGGEST_DEBOUNCE_MS = 250

export type SuggestState =
  // Query shorter than 2 characters: nothing requested, nothing shown.
  | { status: 'idle' }
  // A request is scheduled or in flight. The previous suggestions are kept
  // (when there were any) so the list doesn't flicker while typing.
  | { status: 'loading'; query: string; suggestions: ListingSuggestion[] }
  // The latest request finished; `suggestions` may be empty. With scope
  // 'alternatives' they are near-misses, to be labelled as such.
  | {
      status: 'ready'
      query: string
      suggestions: ListingSuggestion[]
      scope: 'direct' | 'alternatives'
      interpretation: SearchInterpretation | null
    }
  // The latest request failed. Never shown as "no results".
  | { status: 'error'; query: string }

export interface SuggestionsResult {
  suggestions: ListingSuggestion[]
  scope: 'direct' | 'alternatives'
  interpretation: SearchInterpretation | null
}

export type FetchSuggestions = (query: string, signal: AbortSignal) => Promise<SuggestionsResult>

interface ControllerOptions {
  fetchSuggestions: FetchSuggestions
  onChange: (state: SuggestState) => void
  debounceMs?: number
  setTimer?: (callback: () => void, ms: number) => unknown
  clearTimer?: (handle: unknown) => void
}

// Debounced, abortable suggestion fetching, independent of React so it can
// be unit-tested with fake timers.
//   * Requests start SUGGEST_DEBOUNCE_MS after the last keystroke, and only
//     for queries of 2+ characters (after trimming).
//   * Each new request aborts the previous one, and every response is
//     checked against a sequence number, so a slow, older response can never
//     replace a newer one (even if the fetch ignores the abort).
//   * Re-requesting the query that is already shown is a no-op.
export function createSuggestController({
  fetchSuggestions,
  onChange,
  debounceMs = SUGGEST_DEBOUNCE_MS,
  setTimer = (callback, ms) => setTimeout(callback, ms),
  clearTimer = (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
}: ControllerOptions) {
  let state: SuggestState = { status: 'idle' }
  let timer: unknown = null
  let inFlight: AbortController | null = null
  let sequence = 0

  function emit(next: SuggestState) {
    state = next
    onChange(next)
  }

  function cancelPending() {
    if (timer !== null) {
      clearTimer(timer)
      timer = null
    }
    inFlight?.abort()
    inFlight = null
  }

  function currentSuggestions(): ListingSuggestion[] {
    return state.status === 'ready' || state.status === 'loading' ? state.suggestions : []
  }

  return {
    update(rawQuery: string) {
      const query = normalizeSearchQuery(rawQuery)

      if (Array.from(query).length < SUGGEST_QUERY_MIN_LENGTH) {
        cancelPending()
        sequence += 1
        if (state.status !== 'idle') emit({ status: 'idle' })
        return
      }

      if ((state.status === 'ready' || state.status === 'loading') && state.query === query) {
        return
      }

      cancelPending()
      const requestId = ++sequence
      emit({ status: 'loading', query, suggestions: currentSuggestions() })

      timer = setTimer(() => {
        timer = null
        const controller = new AbortController()
        inFlight = controller
        fetchSuggestions(query, controller.signal).then(
          (result) => {
            if (requestId !== sequence) return
            inFlight = null
            emit({ status: 'ready', query, ...result })
          },
          (error: unknown) => {
            if (requestId !== sequence || controller.signal.aborted) return
            inFlight = null
            void error
            emit({ status: 'error', query })
          }
        )
      }, debounceMs)
    },
    getState: () => state,
    dispose() {
      cancelPending()
      sequence += 1
    },
  }
}

// GET /api/listings/suggest. Any non-2xx response or malformed body is an
// error (shown as such), never an empty list.
export const fetchListingSuggestions: FetchSuggestions = async (query, signal) => {
  const response = await fetch(`/api/listings/suggest?q=${encodeURIComponent(query)}`, {
    signal,
    headers: { Accept: 'application/json' },
  })
  if (!response.ok) {
    throw new Error(`suggest failed: ${response.status}`)
  }
  const body = (await response.json()) as Partial<SuggestionsResult> | null
  if (!body || !Array.isArray(body.suggestions) || (body.scope !== 'direct' && body.scope !== 'alternatives')) {
    throw new Error('suggest returned an unexpected body')
  }
  return { suggestions: body.suggestions, scope: body.scope, interpretation: body.interpretation ?? null }
}

export function useListingSuggestions(fetchSuggestions: FetchSuggestions = fetchListingSuggestions) {
  const [state, setState] = useState<SuggestState>({ status: 'idle' })
  const controllerRef = useRef<ReturnType<typeof createSuggestController> | null>(null)

  useEffect(() => {
    const controller = createSuggestController({ fetchSuggestions, onChange: setState })
    controllerRef.current = controller
    return () => {
      controller.dispose()
      controllerRef.current = null
    }
  }, [fetchSuggestions])

  return {
    state,
    update: (query: string) => controllerRef.current?.update(query),
  }
}

// ---- Keyboard model for the combobox ----
//
// Options are the suggestions followed by one "Search all listings" option.
// activeIndex -1 means focus is in the input with no option highlighted.

export function nextActiveIndex(key: 'ArrowDown' | 'ArrowUp' | 'Home' | 'End', activeIndex: number, optionCount: number): number {
  if (optionCount === 0) return -1
  switch (key) {
    case 'ArrowDown':
      return activeIndex >= optionCount - 1 ? 0 : activeIndex + 1
    case 'ArrowUp':
      return activeIndex <= -1 ? optionCount - 1 : activeIndex - 1
    case 'Home':
      return 0
    case 'End':
      return optionCount - 1
  }
}

export type EnterAction = { type: 'open_listing'; listingId: string } | { type: 'search_all' }

// Enter on a highlighted suggestion opens it; Enter anywhere else (no
// highlight, or the "Search all listings" option) runs the full search.
export function resolveEnter(activeIndex: number, suggestions: ListingSuggestion[]): EnterAction {
  const suggestion = activeIndex >= 0 ? suggestions[activeIndex] : undefined
  return suggestion ? { type: 'open_listing', listingId: suggestion.id } : { type: 'search_all' }
}
