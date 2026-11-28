import { cn } from "@site-secure/ui";

/** Button size="lg" look for router <Link>s; @site-secure/ui Button has no asChild. */
export function authButtonLinkClass(variant: "primary" | "secondary" = "primary") {
  return cn(
    "inline-flex min-h-12 items-center justify-center gap-2 rounded-[var(--radius-control)] px-6 text-body-lg font-semibold no-underline",
    "transition-colors duration-[var(--duration-fast)] ease-standard",
    "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus",
    variant === "primary"
      ? "bg-action text-action-fg hover:bg-action-hover active:bg-action-active"
      : "border border-border bg-bg text-fg hover:bg-bg-subtle active:bg-bg-0",
  );
}
