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
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }).map((_, index) => (
          <Skeleton key={index} className="h-[72px] w-full rounded-xl" />
        ))}
      </div>
    </div>
  )
}
