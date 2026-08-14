'use client'

import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'

interface CloudflareStreamPlayerProps {
  videoUid: string
}

// There is a real, ordinary gap between "supplier clicks Start
// Broadcasting" and "Cloudflare actually has a live, playable stream"
// (WHIP/ICE negotiation, ingest recognition, transcode warm-up). This
// component has no way to know when that gap has closed — the iframe is
// cross-origin, so its internal state isn't observable — so it reloads
// on an interval (cache-busted, so each attempt is a genuinely fresh
// request) for a bounded window after mount, then stops. Retrying
// forever would otherwise keep interrupting an already-successfully-
// playing stream every interval, indefinitely — worse than the original
// problem. A manual "Reload Player" button remains available at any time
// after auto-retry stops, e.g. if the broadcaster starts later than the
// window covers.
const AUTO_RETRY_INTERVAL_MS = 5000
const MAX_AUTO_RETRIES = 18 // ~90 seconds total

export function CloudflareStreamPlayer({ videoUid }: CloudflareStreamPlayerProps) {
  const [nonce, setNonce] = useState(() => Date.now())
  const [autoRetriesUsed, setAutoRetriesUsed] = useState(0)

  useEffect(() => {
    if (autoRetriesUsed >= MAX_AUTO_RETRIES) {
      return
    }

    const timer = setTimeout(() => {
      setNonce(Date.now())
      setAutoRetriesUsed((count) => count + 1)
    }, AUTO_RETRY_INTERVAL_MS)

    return () => clearTimeout(timer)
  }, [nonce, autoRetriesUsed])

  const src = `https://iframe.cloudflarestream.com/${videoUid}?autoplay=true&muted=true&_r=${nonce}`

  return (
    <div className="flex flex-col gap-2">
      <div className="aspect-video w-full overflow-hidden rounded-md bg-black">
        <iframe
          key={nonce}
          src={src}
          className="h-full w-full"
          allow="autoplay; encrypted-media; picture-in-picture"
          allowFullScreen
        />
      </div>

      <div className="flex items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">
          If nothing appears yet, the broadcaster may not have started streaming.
          This will pick it up automatically once it does.
        </p>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => setNonce(Date.now())}
        >
          Reload Player
        </Button>
      </div>
    </div>
  )
}