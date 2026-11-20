import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'

interface LiveRoomBusyNoticeProps {
  onShowLatest: () => void
  pending: boolean
}

// Shown when the session's live room is full (close code 4001). The video
// still plays (it comes from Cloudflare Stream, not the room) and the page
// keeps the item it already has, which can still be bought. Only live
// updates are missing: the page retries the room in the background, and
// this offers a one-off reload of the current item meanwhile.
export function LiveRoomBusyNotice({ onShowLatest, pending }: LiveRoomBusyNoticeProps) {
  return (
    <Card role="status" className="gap-2 rounded-2xl px-4 py-3">
      <p className="text-sm font-semibold">This session is very busy</p>
      <p className="text-muted-foreground text-xs">
        The video keeps playing, but the item below may not be the one on screen now. Live updates start as soon as
        there&apos;s room.
      </p>
      <Button variant="outline" size="sm" className="self-start" onClick={onShowLatest} disabled={pending}>
        {pending ? 'Updating…' : 'Show latest item'}
      </Button>
    </Card>
  )
}
