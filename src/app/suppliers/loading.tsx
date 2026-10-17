import { Skeleton } from '@/components/ui/skeleton'

export default function Loading() {
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <h1 className="text-3xl font-extrabold content:text-4xl">Suppliers</h1>
        <p className="text-muted-foreground text-sm">Find a supplier, see who&apos;s live, and browse their stock.</p>
      </div>
      <Skeleton className="h-10 w-full" />
      <Skeleton className="h-8 w-24 rounded-full" />
      {/* One supplier per row, each with room for its listing preview. */}
      <div className="flex flex-col gap-3">
        {Array.from({ length: 3 }).map((_, index) => (
          <Skeleton key={index} className="h-64 w-full rounded-2xl" />
        ))}
      </div>
    </div>
  )
}
