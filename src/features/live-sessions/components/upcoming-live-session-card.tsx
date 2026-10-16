import { Card } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { LocalDateTime } from "@/components/ui/local-date-time"

interface UpcomingLiveSessionCardProps {
  title: string
  scheduledStartAt: string
}

// Not a link: a Scheduled session has nothing to watch yet.
export function UpcomingLiveSessionCard({ title, scheduledStartAt }: UpcomingLiveSessionCardProps) {
  return (
    <Card className="gap-0 overflow-hidden rounded-2xl py-0">
      <div className="bg-linen relative flex aspect-video items-center justify-center overflow-hidden">
        <div className="absolute top-2.5 left-2.5">
          <Badge tone="gold">
            <LocalDateTime
              value={scheduledStartAt}
              options={{
                weekday: "short",
                hour: "numeric",
                minute: "2-digit",
              }}
            />
          </Badge>
        </div>
      </div>

      <div className="flex flex-col gap-1 p-4">
        <p className="truncate text-[15px] font-semibold">{title}</p>
        <p className="text-muted-foreground truncate text-sm">
          Scheduled for <LocalDateTime value={scheduledStartAt} />
        </p>
      </div>
    </Card>
  )
}
