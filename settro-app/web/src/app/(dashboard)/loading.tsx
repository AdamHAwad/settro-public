export default function DashboardLoading() {
  return (
    <div className="animate-pageIn">
      <div className="space-y-6">
        {/* Header skeleton */}
        <div className="space-y-2">
          <div className="h-7 w-40 bg-surface-light rounded-lg animate-pulse" />
          <div className="h-4 w-64 bg-surface-light/60 rounded-md animate-pulse" />
        </div>

        {/* Content skeleton */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {[...Array(3)].map((_, i) => (
            <div
              key={i}
              className="h-28 bg-surface rounded-xl border border-border animate-pulse"
              style={{ animationDelay: `${i * 75}ms` }}
            />
          ))}
        </div>

        <div className="h-64 bg-surface rounded-xl border border-border animate-pulse" style={{ animationDelay: "225ms" }} />
      </div>
    </div>
  );
}
