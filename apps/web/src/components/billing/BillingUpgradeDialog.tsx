import { ApiClientError } from "@site-secure/api-client";
import {
  catalogPlansOrdered,
  formatIls,
  monthlyTotalIls,
  planAllowsExtraSeats,
} from "../../lib/public-pricing";
import { Button, Input, Textarea } from "@site-secure/ui";
import { useMutation } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { he } from "../../i18n/he";
import { activeMembership } from "../../lib/active-membership";
import { useSession } from "../../lib/session";

type Props = {
  workspaceId: string;
  open: boolean;
  onClose: () => void;
  defaultTargetPlan?: string | null;
  defaultExtraSeats?: number | null;
  reasonMessage?: string | null;
};

const UPGRADE_PLANS = catalogPlansOrdered().filter((p) => p.key !== "free");

function pickDefaultUpgradePlan(
  explicitPlan?: string | null,
  intendedPlan?: string | null,
  currentPlan?: string | null,
): string {
  const candidates = [explicitPlan, intendedPlan]
    .map((v) => (typeof v === "string" ? v.trim().toLowerCase() : ""))
    .filter(Boolean);
  for (const cand of candidates) {
    if (UPGRADE_PLANS.some((p) => p.key === cand)) return cand;
  }
  const current = (currentPlan ?? "").trim().toLowerCase();
  if (current === "pro") return "business";
  if (current === "business") return "enterprise";
  return "pro";
}

export function BillingUpgradeDialog({
  workspaceId,
  open,
  onClose,
  defaultTargetPlan,
  defaultExtraSeats,
  reasonMessage,
}: Props) {
  const { api, session } = useSession();
  const membership = activeMembership(session);
  const resolvedDefaultPlan = pickDefaultUpgradePlan(
    defaultTargetPlan,
    membership?.onboarding_metadata?.intended_plan_key,
    membership?.plan_key,
  );
  const resolvedDefaultSeats = Math.max(
    0,
    Number(
      defaultExtraSeats ?? membership?.onboarding_metadata?.intended_extra_seats ?? 0,
    ) || 0,
  );

  const [targetPlan, setTargetPlan] = useState(resolvedDefaultPlan);
  const [extraSeats, setExtraSeats] = useState(resolvedDefaultSeats);
  const [contactName, setContactName] = useState("");
  const [contactPhone, setContactPhone] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [message, setMessage] = useState("");
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (!open) return;
    setDone(false);
    setTargetPlan(resolvedDefaultPlan);
    setExtraSeats(resolvedDefaultSeats);
    setContactName((prev) => prev || session?.profile?.full_name || "");
    setContactPhone((prev) => prev || session?.profile?.phone || "");
    setContactEmail((prev) => prev || session?.email || "");
  }, [
    open,
    resolvedDefaultPlan,
    resolvedDefaultSeats,
    session?.email,
    session?.profile?.full_name,
    session?.profile?.phone,
  ]);

  const plan = useMemo(
    () => UPGRADE_PLANS.find((p) => p.key === targetPlan) ?? UPGRADE_PLANS[0],
    [targetPlan],
  );
  const allowsExtras = plan ? planAllowsExtraSeats(plan) : false;
  const estimated = plan
    ? monthlyTotalIls({ plan, extraSeats: allowsExtras ? extraSeats : 0 })
    : null;

  const submit = useMutation({
    mutationFn: () =>
      api.createBillingUpgradeRequest(workspaceId, {
        target_plan_key: plan?.key,
        requested_extra_seats: allowsExtras ? extraSeats : 0,
        estimated_monthly_ils_before_vat: estimated ?? undefined,
        contact_name: contactName.trim() || undefined,
        contact_phone: contactPhone.trim() || undefined,
        contact_email: contactEmail.trim() || undefined,
        message: message.trim() || (reasonMessage ? `הקשר הבקשה: ${reasonMessage}` : undefined),
      }),
    onSuccess: () => {
      setDone(true);
      setMessage("");
    },
  });

  if (!open) return null;

  const error =
    submit.error instanceof ApiClientError ? submit.error.message : submit.isError ? he.sessionError : null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-fg/35 p-0 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="billing-upgrade-title"
    >
      <div className="flex max-h-[90dvh] w-full max-w-md flex-col gap-4 overflow-y-auto rounded-t-[20px] rounded-b-none border border-border bg-bg p-5 shadow-lg sm:rounded-[var(--radius-card)] sm:p-5">
        <div>
          <h2 id="billing-upgrade-title" className="text-base font-semibold text-fg">
            {he.settingsBillingUpgradeTitle}
          </h2>
          <p className="mt-1 text-sm text-fg-muted">{he.settingsBillingUpgradeHint}</p>
          {reasonMessage ? (
            <p className="mt-2 rounded-[var(--radius-control)] border border-border bg-bg-subtle px-3 py-2 text-sm text-fg">
              {reasonMessage}
            </p>
          ) : null}
        </div>
        {done ? (
          <p className="text-sm text-fg" role="status">
            {he.settingsBillingUpgradeDone}
          </p>
        ) : (
          <>
            <label className="flex flex-col gap-1 text-sm">
              <span className="text-fg-muted">{he.settingsBillingUpgradePlan}</span>
              <select
                className="h-12 min-h-12 rounded-[var(--radius-control)] border border-border bg-bg px-3 text-[17px] text-fg"
                value={targetPlan}
                onChange={(ev) => {
                  const nextPlan = ev.target.value;
                  setTargetPlan(nextPlan);
                  if (nextPlan !== resolvedDefaultPlan) {
                    setExtraSeats(0);
                  }
                }}
              >
                {UPGRADE_PLANS.map((p) => (
                  <option key={p.key} value={p.key}>
                    {p.label_he}
                  </option>
                ))}
              </select>
            </label>

            {allowsExtras ? (
              <Input
                id="billing-upgrade-extras"
                type="number"
                min={0}
                max={500}
                label={he.settingsBillingUpgradeExtras}
                value={String(extraSeats)}
                onChange={(ev) => setExtraSeats(Math.max(0, Number(ev.target.value) || 0))}
              />
            ) : null}

            <p className="text-sm text-fg">
              {he.settingsBillingUpgradeEstimate}:{" "}
              <strong>{estimated == null ? he.settingsBillingUpgradeCustom : formatIls(estimated)}</strong>
              <span className="text-fg-muted"> {he.settingsBillingUpgradeBeforeVat}</span>
            </p>

            <Input
              id="billing-upgrade-name"
              label={he.settingsBillingUpgradeContactName}
              value={contactName}
              onChange={(ev) => setContactName(ev.target.value)}
            />
            <Input
              id="billing-upgrade-phone"
              label={he.settingsBillingUpgradeContactPhone}
              value={contactPhone}
              onChange={(ev) => setContactPhone(ev.target.value)}
            />
            <Input
              id="billing-upgrade-email"
              type="email"
              label={he.settingsBillingUpgradeContactEmail}
              value={contactEmail}
              onChange={(ev) => setContactEmail(ev.target.value)}
            />
            <Textarea
              id="billing-upgrade-message"
              label={he.settingsBillingUpgradeMessage}
              value={message}
              onChange={(ev) => setMessage(ev.target.value)}
              rows={3}
            />
          </>
        )}
        {error ? (
          <p className="text-sm text-danger" role="alert">
            {error}
          </p>
        ) : null}
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="ghost" className="min-h-12" onClick={onClose}>
            {he.cancel}
          </Button>
          {done ? (
            <Button type="button" variant="primary" className="min-h-12" onClick={onClose}>
              {he.adminWorkspaceProductsClose}
            </Button>
          ) : (
            <Button
              type="button"
              variant="primary"
              className="min-h-12"
              loading={submit.isPending}
              onClick={() => submit.mutate()}
            >
              {he.settingsBillingUpgradeSubmit}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
