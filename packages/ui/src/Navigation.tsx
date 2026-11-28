import { ChevronLeft, ChevronRight } from "lucide-react";
import type { ComponentType, ReactNode } from "react";
import { cn } from "./cn";

export type BreadcrumbItem = { label: string; href?: string };

type LinkLike = ComponentType<{ href: string; className?: string; children: ReactNode }>;

const DefaultLink: LinkLike = ({ href, className, children }) => (
  <a href={href} className={className}>
    {children}
  </a>
);

export function Breadcrumbs({
  items,
  label = "נתיב ניווט",
  linkComponent: Link = DefaultLink,
  className,
}: {
  items: BreadcrumbItem[];
  label?: string;
  /** Router link (e.g. a TanStack Link wrapper); defaults to <a>. */
  linkComponent?: LinkLike;
  className?: string;
}) {
  return (
    <nav aria-label={label} className={className}>
      <ol className="flex flex-wrap items-center gap-1 text-body-sm text-fg-muted">
        {items.map((item, i) => {
          const last = i === items.length - 1;
          return (
            <li key={`${item.label}-${i}`} className="inline-flex min-w-0 items-center gap-1">
              {item.href && !last ? (
                <Link
                  href={item.href}
                  className="truncate rounded-[var(--radius-control)] px-1 py-0.5 hover:text-fg hover:underline focus-visible:outline-2 focus-visible:outline-focus"
                >
                  {item.label}
                </Link>
              ) : (
                <span className={cn("truncate px-1", last && "font-medium text-fg")} aria-current={last ? "page" : undefined}>
                  {item.label}
                </span>
              )}
              {last ? null : <ChevronRight className="size-3.5 shrink-0 text-fg-subtle rtl:rotate-180" aria-hidden />}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

export function Pagination({
  page,
  pageCount,
  onPageChange,
  previousLabel = "הקודם",
  nextLabel = "הבא",
  summary = (p, total) => `עמוד ${p} מתוך ${total}`,
  className,
}: {
  /** 1-based. */
  page: number;
  pageCount: number;
  onPageChange: (page: number) => void;
  previousLabel?: string;
  nextLabel?: string;
  summary?: (page: number, pageCount: number) => string;
  className?: string;
}) {
  if (pageCount <= 1) return null;
  const control =
    "inline-flex min-h-[var(--tap-target)] items-center gap-1 rounded-[var(--radius-control)] border border-border bg-bg px-3 text-label text-fg transition-colors duration-[var(--duration-fast)] hover:bg-bg-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:cursor-not-allowed disabled:text-fg-subtle disabled:hover:bg-bg";
  return (
    <nav aria-label="עימוד" className={cn("flex items-center justify-between gap-3", className)}>
      <button type="button" className={control} disabled={page <= 1} onClick={() => onPageChange(page - 1)}>
        <ChevronLeft className="size-4 rtl:rotate-180" aria-hidden />
        {previousLabel}
      </button>
      <span className="text-body-sm tabular-nums text-fg-muted" aria-live="polite">
        {summary(page, pageCount)}
      </span>
      <button type="button" className={control} disabled={page >= pageCount} onClick={() => onPageChange(page + 1)}>
        {nextLabel}
        <ChevronRight className="size-4 rtl:rotate-180" aria-hidden />
      </button>
    </nav>
  );
}
