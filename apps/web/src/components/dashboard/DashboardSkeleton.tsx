import { Skeleton, Spinner } from "@site-secure/ui";
import { he } from "../../i18n/he";

const block = "bg-[color-mix(in_srgb,var(--color-fg)_9%,transparent)]";
const panel = "flex flex-col gap-3 rounded-[var(--radius-panel)] border border-border bg-bg-1 p-4 sm:p-5";

export function DashboardSkeleton() {
  return (
    <div
      className="@container mx-auto flex w-full max-w-[90rem] flex-col gap-6"
      role="status"
      aria-label={he.loadingOperations}
      aria-busy="true"
      data-testid="dashboard-skeleton"
    >
      <div className="flex flex-col gap-2">
        <p className="flex items-center gap-2 text-body-sm text-fg-muted">
          <Spinner size="sm" />
          <span>{he.loadingOperations}</span>
        </p>
        <Skeleton className={`h-8 w-56 max-w-full ${block}`} />
      </div>
      <div className="grid grid-cols-3 gap-3" aria-hidden>
        {[0, 1, 2].map((key) => (
          <div key={key} className={`${panel} min-h-[5.5rem] justify-between`}>
            <Skeleton className={`h-4 w-20 max-w-full ${block}`} />
            <Skeleton className={`h-7 w-10 ${block}`} />
          </div>
        ))}
      </div>
      <div className="grid gap-4 @4xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]" aria-hidden>
        {[4, 2].map((rows, index) => (
          <div key={index} className={panel}>
            <Skeleton className={`h-5 w-32 ${block}`} />
            {Array.from({ length: rows }, (_, row) => (
              <div key={row} className="flex items-center gap-3 py-2">
                <Skeleton className={`size-2.5 shrink-0 rounded-full ${block}`} />
                <div className="flex flex-1 flex-col gap-2">
                  <Skeleton className={`h-4 w-3/5 ${block}`} />
                  <Skeleton className={`h-3.5 w-2/5 ${block}`} />
                </div>
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
