import { CircleNotch } from "@phosphor-icons/react/dist/ssr";

export default function AiEmployeeLoading() {
  return (
    <div className="flex flex-col gap-6" aria-busy="true" aria-live="polite">
      <div className="space-y-2">
        <div className="h-3 w-28 animate-pulse rounded-full bg-surface-2" />
        <div className="h-10 w-56 animate-pulse rounded-2xl bg-surface-2" />
        <div className="h-4 w-full max-w-2xl animate-pulse rounded-full bg-surface-2" />
      </div>

      <div className="rounded-2xl border border-border bg-surface px-6 py-5 shadow-sm">
        <div className="flex items-center justify-between gap-4">
          <div className="space-y-3">
            <div className="h-6 w-40 animate-pulse rounded-full bg-surface-2" />
            <div className="h-4 w-72 animate-pulse rounded-full bg-surface-2" />
          </div>
          <div className="flex items-center gap-3 text-sm text-text-secondary">
            <CircleNotch className="h-5 w-5 animate-spin text-text-muted" weight="regular" />
            <span>Initializing operator console...</span>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 md:grid-cols-[minmax(0,1fr)_340px] xl:grid-cols-[minmax(0,2fr)_minmax(0,1.5fr)_340px]">
        <div className="space-y-6 md:col-span-2 xl:col-span-1">
          <div className="h-[28rem] animate-pulse rounded-2xl border border-border bg-surface" />
        </div>
        <div className="space-y-6">
          <div className="h-[18rem] animate-pulse rounded-2xl border border-border bg-surface" />
          <div className="h-[16rem] animate-pulse rounded-2xl border border-border bg-surface" />
        </div>
        <div className="space-y-6">
          <div className="h-[14rem] animate-pulse rounded-2xl border border-border bg-surface" />
          <div className="h-[22rem] animate-pulse rounded-2xl border border-border bg-surface" />
        </div>
      </div>
    </div>
  );
}
