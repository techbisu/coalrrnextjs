import { Skeleton } from '@/shared/components/ui/skeleton'

/**
 * Payrolls route loading state — mirrors PayrollBuilderView's
 * header + card-grid skeleton.
 */
export default function PayrollsLoading() {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-col gap-2">
          <Skeleton className="h-8 w-64" />
          <Skeleton className="h-4 w-96" />
        </div>
        <Skeleton className="h-9 w-48" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="rounded-xl border bg-card p-5">
            <div className="flex items-center justify-between">
              <Skeleton className="h-5 w-28" />
              <Skeleton className="h-6 w-20 rounded-full" />
            </div>
            <Skeleton className="mt-3 h-4 w-36" />
            <Skeleton className="mt-2 h-7 w-40" />
          </div>
        ))}
      </div>
    </div>
  )
}
