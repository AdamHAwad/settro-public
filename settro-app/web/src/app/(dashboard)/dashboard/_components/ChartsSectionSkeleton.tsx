import { Skeleton } from "@/components/ui/skeleton";

function ChartCardSkeleton({ bodyClassName = "h-64" }: { bodyClassName?: string }) {
  return (
    <div className="card overflow-hidden">
      <Skeleton className="h-4 w-40 bg-surface-light/80" />
      <Skeleton className={`mt-4 w-full rounded-lg bg-surface-light/80 ${bodyClassName}`} />
    </div>
  );
}

function SocialChannelsSkeleton() {
  return (
    <div className="card overflow-hidden">
      <div className="flex items-center justify-between gap-4">
        <Skeleton className="h-6 w-40 bg-surface-light/80" />
        <Skeleton className="h-4 w-36 bg-surface-light/80" />
      </div>
      <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-3">
        {Array.from({ length: 2 }).map((_, index) => (
          <div key={index} className="rounded-lg p-4 bg-surface-light/30">
            <div className="flex items-start gap-3">
              <Skeleton className="h-10 w-10 rounded-lg bg-surface-light/80" />
              <div className="min-w-0 flex-1 space-y-2">
                <Skeleton className="h-4 w-32 bg-surface-light/80" />
                <Skeleton className="h-3 w-48 max-w-full bg-surface-light/80" />
                <Skeleton className="h-3 w-40 max-w-full bg-surface-light/80" />
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function FeedbackSkeleton() {
  return (
    <div className="card overflow-hidden">
      <Skeleton className="h-5 w-44 bg-surface-light/80" />
      <Skeleton className="mt-2 h-4 w-64 max-w-full bg-surface-light/80" />
      <div className="mt-4 grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Skeleton className="h-52 w-full rounded-lg bg-surface-light/80" />
        <Skeleton className="h-52 w-full rounded-lg bg-surface-light/80" />
      </div>
    </div>
  );
}

function BusyHourSkeleton() {
  return (
    <div className="card overflow-hidden">
      <div className="flex items-center justify-between gap-4">
        <Skeleton className="h-5 w-44 bg-surface-light/80" />
        <Skeleton className="h-4 w-52 max-w-full bg-surface-light/80" />
      </div>
      <Skeleton className="mt-6 h-[300px] w-full rounded-lg bg-surface-light/80" />
      <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
        {Array.from({ length: 7 }).map((_, index) => (
          <Skeleton key={index} className="h-16 w-full rounded-lg bg-surface-light/80" />
        ))}
      </div>
    </div>
  );
}

function PopularItemsSkeleton() {
  return (
    <div className="card overflow-hidden">
      <Skeleton className="h-5 w-36 bg-surface-light/80" />
      <div className="mt-4 grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Skeleton className="h-64 w-full rounded-lg bg-surface-light/80" />
        <Skeleton className="h-64 w-full rounded-lg bg-surface-light/80" />
      </div>
      <div className="mt-6 border-t border-border/70 pt-4">
        <Skeleton className="h-4 w-44 bg-surface-light/80" />
        <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-2">
            {Array.from({ length: 4 }).map((_, index) => (
              <Skeleton key={index} className="h-3 w-full bg-surface-light/80" />
            ))}
          </div>
          <div className="space-y-2">
            {Array.from({ length: 4 }).map((_, index) => (
              <Skeleton key={index} className="h-3 w-full bg-surface-light/80" />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export function ChartsSectionSkeleton() {
  return (
    <div className="space-y-5">
      <SocialChannelsSkeleton />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <ChartCardSkeleton bodyClassName="h-64" />
        <ChartCardSkeleton bodyClassName="h-64" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <ChartCardSkeleton bodyClassName="h-64" />
        <ChartCardSkeleton bodyClassName="h-64" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <ChartCardSkeleton bodyClassName="h-64" />
        <ChartCardSkeleton bodyClassName="h-64" />
      </div>

      <FeedbackSkeleton />
      <BusyHourSkeleton />
      <PopularItemsSkeleton />
    </div>
  );
}
