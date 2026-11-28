import type { HTMLAttributes, ReactNode, TableHTMLAttributes, TdHTMLAttributes, ThHTMLAttributes } from "react";
import { cn } from "./cn";

export function Table({
  className,
  stickyHeader = false,
  ...props
}: TableHTMLAttributes<HTMLTableElement> & {
  /** Keeps column labels visible while the wrapper scrolls (give the wrapper a max-height). */
  stickyHeader?: boolean;
}) {
  return (
    <div
      className={cn(
        "overflow-x-auto overscroll-x-contain rounded-[var(--radius-panel)] border border-border [-webkit-overflow-scrolling:touch]",
        stickyHeader && "overflow-y-auto [&_thead_th]:sticky [&_thead_th]:top-0 [&_thead_th]:z-[1] [&_thead_th]:bg-bg-subtle",
      )}
    >
      <table className={cn("w-full border-collapse text-body-sm", className)} {...props} />
    </div>
  );
}

export function THead({ children }: { children: ReactNode }) {
  return <thead className="bg-bg-subtle text-start text-fg-muted">{children}</thead>;
}

export function TBody({ children }: { children: ReactNode }) {
  return <tbody className="bg-bg">{children}</tbody>;
}

export function TR({
  children,
  className,
  interactive = false,
  ...props
}: HTMLAttributes<HTMLTableRowElement> & { interactive?: boolean }) {
  return (
    <tr
      className={cn(
        "h-10 border-t border-border",
        interactive &&
          "cursor-pointer transition-colors duration-[var(--duration-fast)] hover:bg-bg-subtle focus-within:bg-bg-subtle",
        className,
      )}
      {...props}
    >
      {children}
    </tr>
  );
}

export function TH({ children, className, ...props }: ThHTMLAttributes<HTMLTableCellElement>) {
  return (
    <th className={cn("whitespace-nowrap px-3 py-2 text-start text-label", className)} {...props}>
      {children}
    </th>
  );
}

export function TD({ children, className, ...props }: TdHTMLAttributes<HTMLTableCellElement>) {
  return (
    <td className={cn("px-3 py-2 text-fg", className)} {...props}>
      {children}
    </td>
  );
}
