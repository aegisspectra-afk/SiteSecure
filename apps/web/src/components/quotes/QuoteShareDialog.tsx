import { Button } from "@site-secure/ui";
import { useEffect, useId, useRef, useState } from "react";
import { he } from "../../i18n/he";
import { copyTextToClipboard } from "../../lib/clipboard";
import { trackMarketingEvent } from "../../lib/marketing-analytics";
import { BillingUpgradeDialog } from "../billing/BillingUpgradeDialog";

export function QuoteShareDialog({
  open,
  url,
  customerName,
  onClose,
  onWhatsApp,
  whatsappDisabled,
  whatsappUpgradeLocked = false,
  workspaceId,
}: {
  open: boolean;
  url: string;
  customerName?: string;
  onClose: () => void;
  onWhatsApp?: () => void;
  whatsappDisabled?: boolean;
  whatsappUpgradeLocked?: boolean;
  workspaceId?: string;
}) {
  const titleId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [copyState, setCopyState] = useState<"idle" | "copied" | "manual">("idle");
  const [upgradeOpen, setUpgradeOpen] = useState(false);

  useEffect(() => {
    if (!open) {
      setCopyState("idle");
      return;
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open || !url) return null;

  async function onCopy() {
    const result = await copyTextToClipboard(url);
    if (result === "copied") {
      setCopyState("copied");
      window.setTimeout(() => setCopyState("idle"), 2000);
      return;
    }
    setCopyState("manual");
    window.setTimeout(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    }, 0);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-0 sm:items-center sm:p-4" role="presentation">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="ops-card flex w-full max-w-md flex-col gap-4 rounded-t-[20px] p-5 shadow-lg sm:rounded-[var(--radius-card)]"
      >
        <div>
          <p id={titleId} className="text-base font-semibold text-fg">
            {he.quoteShareDialogTitle}
          </p>
          <p className="mt-1 text-sm text-fg-muted">{he.quoteShareDialogLead}</p>
          {customerName ? <p className="mt-1 text-sm text-fg-muted">{customerName}</p> : null}
        </div>
        <div className="flex flex-col gap-2">
          <label className="text-xs font-medium text-fg-muted" htmlFor="quote-share-url">
            {he.quoteShareSecureLink}
          </label>
          <input
            id="quote-share-url"
            ref={inputRef}
            readOnly
            value={url}
            className="ltr-meta min-h-12 w-full rounded-[var(--radius-control)] border border-border bg-bg px-3 py-2 font-mono text-xs text-fg"
            onFocus={(ev) => ev.currentTarget.select()}
          />
          {copyState === "manual" ? (
            <p className="text-sm text-fg-muted">{he.quoteShareClipboardFallback}</p>
          ) : null}
          {copyState === "copied" ? <p className="text-sm text-success">{he.quoteShareCopied}</p> : null}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => void onCopy()}>{he.cpqCopySecureLink}</Button>
          {onWhatsApp ? (
            <Button
              variant="secondary"
              disabled={whatsappDisabled}
              title={whatsappDisabled ? he.quoteWhatsAppDisabledHint : undefined}
              onClick={onWhatsApp}
            >
              {he.quoteWhatsApp}
            </Button>
          ) : null}
          <Button variant="ghost" onClick={onClose}>
            {he.cancel}
          </Button>
        </div>
        {onWhatsApp && whatsappDisabled ? (
          <p className="text-xs text-fg-muted">{he.quoteWhatsAppDisabledHint}</p>
        ) : null}
        {whatsappUpgradeLocked ? (
          <div className="rounded-xl border border-line bg-surface-elevated/60 p-3 text-xs">
            <p className="font-medium text-fg">
              שליחה ישירה בוואטסאפ ללקוח זמינה במסלול Pro
            </p>
            <p className="mt-1 text-fg-muted">
              המסלול מאפשר לשלוח הצעות בלחיצה אחת ולעקוב מתי הלקוח צפה בהצעה. בינתיים תוכלו להעתיק את הקישור המאובטח למעלה.
            </p>
            {workspaceId ? (
              <Button
                type="button"
                variant="secondary"
                className="mt-2 min-h-11"
                onClick={() => {
                  trackMarketingEvent("upgrade_cta_clicked", {
                    source: "quote_share_whatsapp",
                    required_plan: "pro",
                  });
                  setUpgradeOpen(true);
                }}
              >
                פרטים על מסלול Pro
              </Button>
            ) : null}
          </div>
        ) : null}
      </div>
      {upgradeOpen && workspaceId ? (
        <BillingUpgradeDialog
          workspaceId={workspaceId}
          open={upgradeOpen}
          onClose={() => setUpgradeOpen(false)}
          defaultTargetPlan="pro"
          reasonMessage="שיתוף ישיר בוואטסאפ ומעקב צפייה בהצעות זמינים במסלול Pro."
        />
      ) : null}
    </div>
  );
}
