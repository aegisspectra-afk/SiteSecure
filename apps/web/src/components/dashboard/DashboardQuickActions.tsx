import { Link } from "@tanstack/react-router";
import { cn } from "@site-secure/ui";
import { ChevronDown } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { he } from "../../i18n/he";
import { NewQuoteButton } from "../quotes/NewQuoteButton";
import { buildCreateActions } from "./DashboardCreateMenu";
import { dashSecondaryActionClass } from "./dash-ui";

/** Visible secondary tools before "More" overflow. */
const VISIBLE_TOOL_COUNT = 4;

/**
 * One primary Quote CTA + quiet secondary tools + More overflow.
 */
export function DashboardQuickActions({
  roleKey,
  features,
  showCreate,
}: {
  roleKey?: string;
  features: string[];
  showCreate: boolean;
}) {
  const actions = showCreate ? buildCreateActions(roleKey, features) : [];
  const quote = actions.find((a) => a.quote);
  const tools = actions.filter((a) => !a.quote && a.href);
  const visible = tools.slice(0, VISIBLE_TOOL_COUNT);
  const overflow = tools.slice(VISIBLE_TOOL_COUNT);
  const [moreOpen, setMoreOpen] = useState(false);
  const moreId = useId();
  const moreRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!moreOpen) return;
    const onDoc = (event: MouseEvent) => {
      if (!moreRef.current?.contains(event.target as Node)) setMoreOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMoreOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, [moreOpen]);

  if (!quote && visible.length === 0 && overflow.length === 0) {
    return null;
  }

  return (
    <nav
      className="flex min-w-0 flex-col gap-2 @3xl:flex-row @3xl:flex-wrap @3xl:items-center"
      aria-label={he.dashQuickActionsAria}
      data-testid="dash-quick-actions"
    >
      {quote ? (
        <NewQuoteButton className="w-full justify-center @3xl:w-auto">{he.newQuoteAction}</NewQuoteButton>
      ) : null}

      {visible.length > 0 || overflow.length > 0 ? (
        <div
          className="grid min-w-0 grid-cols-2 gap-2 @3xl:flex @3xl:flex-wrap @3xl:items-center"
          aria-label={he.dashQuickToolsAria}
          data-testid="dash-quick-tools"
        >
          {visible.map((action) => (
            <Link
              key={action.key}
              to={action.href!}
              className={dashSecondaryActionClass}
              data-qa-key={action.key}
              data-testid={`dash-qa-${action.key}`}
            >
              {action.label}
            </Link>
          ))}

          {overflow.length > 0 ? (
            <div className="relative col-span-2 @3xl:col-span-1" ref={moreRef}>
              <button
                type="button"
                className={cn(dashSecondaryActionClass, "w-full @3xl:w-auto")}
                aria-label={he.dashQuickMoreAria}
                aria-expanded={moreOpen}
                aria-controls={moreId}
                onClick={() => setMoreOpen((v) => !v)}
              >
                <span>{he.navMore}</span>
                <ChevronDown
                  className={cn("size-4 text-fg-muted transition-transform duration-[var(--duration-fast)]", moreOpen && "rotate-180")}
                  strokeWidth={1.75}
                  aria-hidden
                />
              </button>
              {moreOpen ? (
                <ul
                  id={moreId}
                  className="absolute start-0 top-full z-30 mt-2 flex min-w-56 flex-col rounded-[var(--radius-panel)] border border-border bg-bg-1 p-1 shadow-popover"
                  role="menu"
                >
                  <li className="px-3 pb-1 pt-2 text-caption font-medium text-fg-muted" role="presentation">
                    {he.dashQuickMoreHeading}
                  </li>
                  {overflow.map((action) => (
                    <li key={action.key} role="none">
                      <Link
                        to={action.href!}
                        role="menuitem"
                        className="flex min-h-[var(--tap-target)] items-center rounded-[var(--radius-control)] px-3 text-body text-fg no-underline hover:bg-[color-mix(in_srgb,var(--color-fg)_6%,transparent)] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-focus"
                        data-qa-key={action.key}
                        data-testid={`dash-qa-${action.key}`}
                        onClick={() => setMoreOpen(false)}
                      >
                        {action.label}
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}
    </nav>
  );
}
