import { cn } from "@site-secure/ui";
import { Link } from "@tanstack/react-router";
import { Check, Circle, CircleDot } from "lucide-react";
import { he } from "../../i18n/he";
import type { SetupStep } from "../../lib/workspace-setup";
import { NewQuoteButton } from "../quotes/NewQuoteButton";
import { DashPanel, dashLinkClass } from "./dash-ui";

function StepIcon({ done, current }: { done: boolean; current: boolean }) {
  if (done) {
    return (
      <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-success-subtle text-success" aria-hidden>
        <Check className="size-3.5" strokeWidth={2.25} />
      </span>
    );
  }
  const Icon = current ? CircleDot : Circle;
  return (
    <span className={cn("flex size-6 shrink-0 items-center justify-center", current ? "text-action-text" : "text-fg-subtle")} aria-hidden>
      <Icon className="size-4" strokeWidth={1.75} />
    </span>
  );
}

export function WorkspaceSetup({
  steps,
  percent,
  canInvite = false,
  businessConfigured = true,
}: {
  steps: SetupStep[];
  percent: number;
  canInvite?: boolean;
  businessConfigured?: boolean;
}) {
  const current = steps.find((step) => step.current);
  return (
    <DashPanel aria-labelledby="setup-heading" data-testid="dash-setup">
      <div className="flex flex-col gap-1">
        <p className="text-label text-fg-muted">{he.setupKicker}</p>
        <div className="flex items-baseline justify-between gap-4">
          <h2 id="setup-heading" className="text-h4 text-fg">
            {he.setupTitle}
          </h2>
          <p className="text-h2 tabular-nums text-fg">{he.uxPercent(percent)}</p>
        </div>
        <p className="text-body-sm text-fg-muted">{he.setupNonMandatoryHint}</p>
      </div>
      <ol className="flex flex-col" aria-label={he.setupTitle}>
        {steps.map((step) => (
          <li key={step.id} className="flex min-h-[var(--tap-target)] items-center justify-between gap-2 text-body-sm">
            <span className="flex items-center gap-2">
              <StepIcon done={step.done} current={Boolean(step.current)} />
              <span className={step.done || step.current ? "font-medium text-fg" : "text-fg-muted"}>{step.label}</span>
            </span>
            {!step.done && step.href === "/app/customers" ? (
              <Link to="/app/customers" className={dashLinkClass}>
                {he.setupStepGoCustomer}
              </Link>
            ) : !step.done && step.href === "/app/quotes/new" ? (
              <NewQuoteButton variant="link" className="text-action-text!">
                {he.setupStepGoQuote}
              </NewQuoteButton>
            ) : null}
          </li>
        ))}
        {businessConfigured ? (
          <li className="flex min-h-[var(--tap-target)] items-center gap-2 text-body-sm">
            <StepIcon done current={false} />
            <span className="text-fg">{he.setupBusinessReady}</span>
          </li>
        ) : null}
      </ol>
      {current?.href === "/app/settings/users" && canInvite ? (
        <Link to={current.href} className={cn(dashLinkClass, "me-0 self-start")}>
          {he.setupInviteCta}
        </Link>
      ) : null}
    </DashPanel>
  );
}
