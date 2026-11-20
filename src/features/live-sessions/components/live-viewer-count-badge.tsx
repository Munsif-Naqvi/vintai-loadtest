import { cn } from '@/utils/utils'

interface LiveViewerCountBadgeProps {
  // From the session's live room (watch page, supplier workspace) or from
  // the server for discovery cards. null: unknown, nothing shown.
  count: number | null
  className?: string
}

export function LiveViewerCountBadge({ count, className }: LiveViewerCountBadgeProps) {
  if (count === null) {
    return null
  }

  return (
    <span
      className={cn(
        'rounded-md bg-black/55 px-2 py-0.5 font-mono text-[11px] font-medium text-white',
        className
      )}
    >
      {count} watching
    </span>
  )
}
