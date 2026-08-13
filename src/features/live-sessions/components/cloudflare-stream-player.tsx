'use client'

interface CloudflareStreamPlayerProps {
  videoUid: string
}

// Switched from the <stream> custom-element + SDK-script approach to
// Cloudflare's iframe embed. The custom-element approach depends on
// exactly how Cloudflare's SDK registers/upgrades that element, which
// isn't something verifiable without live access to their current SDK
// internals — the iframe embed has no such dependency at all: it's just
// a URL, no script loading, no timing between "script ready" and
// "element inserted." Still only the video UID crosses into client
// code, same as before.
//
// Cloudflare's player itself shows its own native "waiting for
// broadcast" state until the live input actually receives video, and
// switches to playing once it does — that distinction is not
// reimplemented here.
export function CloudflareStreamPlayer({ videoUid }: CloudflareStreamPlayerProps) {
  const src = `https://iframe.cloudflarestream.com/${videoUid}?autoplay=true&muted=true`

  return (
    <div className="flex flex-col gap-2">
      <div className="aspect-video w-full overflow-hidden rounded-md bg-black">
        <iframe
          src={src}
          className="h-full w-full"
          allow="autoplay; encrypted-media; picture-in-picture"
          allowFullScreen
        />
      </div>
      <p className="text-xs text-muted-foreground">
        If nothing appears yet, the broadcaster may not have started streaming.
      </p>
    </div>
  )
}