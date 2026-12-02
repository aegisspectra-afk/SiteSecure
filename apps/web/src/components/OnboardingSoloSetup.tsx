import {
  ApiClientError,
  type ApiClient,
  type OnboardingDraft,
  type WorkspaceOnboardingMetadata,
} from "@site-secure/api-client";
import { Alert, Button, Card, Checkbox } from "@site-secure/ui";
import { useEffect, useState, type FormEvent } from "react";
import { he } from "../i18n/he";
import {
  clearSoloOnboarding,
  previousSoloOnboardingStep,
  resolveInitialSoloOnboardingStep,
  toWireOnboardingStep,
  toWireSkippedSteps,
  type SoloOnboardingStepId,
} from "../lib/onboarding-solo";
import { peekPublicCctvDraft } from "../lib/public-cctv-draft";
import { trackActivationMilestone } from "../lib/marketing-analytics";
import { AuthAlert, AuthField, AuthForm } from "./auth";
import { AuthChoice, AuthChoiceGroup } from "./auth/AuthChoice";
import { LottieAnimation } from "./lottie/LottieAnimation";

const legendClass = "mb-2 text-label text-fg";

const ACCENT_PRESETS = [
  { id: "blue", label: "כחול", hex: "#0b6bcb" },
  { id: "slate", label: "אפור", hex: "#1e293b" },
  { id: "emerald", label: "ירוק", hex: "#047857" },
  { id: "amber", label: "כתום", hex: "#c2410c" },
  { id: "crimson", label: "אדום", hex: "#9f1239" },
  { id: "indigo", label: "סגול", hex: "#4f46e5" },
] as const;

const WORK_FOCUS_OPTIONS = [
  {
    id: "both",
    label: "ניהול מלא — מלקוח ועד שטח",
    hint: "הצעות מחיר, התקנות, תיקי אתר וקריאות שירות במקום אחד",
  },
  {
    id: "quotes_first",
    label: "הצעות מחיר ומכירות",
    hint: "הפקת הצעות מקצועיות, תמחור מערכות ומעקב אישור לקוח",
  },
  {
    id: "field_first",
    label: "ביצוע, התקנות ושירות בשטח",
    hint: "ניהול עבודות, צ׳ק־ליסטים, ציוד ומסמכי אתר",
  },
] as const;

type WorkFocus = (typeof WORK_FOCUS_OPTIONS)[number]["id"];

export function OnboardingSoloSetup({
  api,
  workspaceId,
  workspaceName,
  initialMetadata = null,
  initialDraft = null,
  onStepChange,
  onBackToWorkspace,
  onProgressPersisted,
  onComplete,
}: {
  api: ApiClient;
  workspaceId: string;
  workspaceName?: string | null;
  initialMetadata?: WorkspaceOnboardingMetadata | null;
  initialDraft?: OnboardingDraft | null;
  onStepChange?: (step: SoloOnboardingStepId) => void;
  onBackToWorkspace?: () => void;
  /** Optional session refresh after a successful step persist (for resume-after-refresh). */
  onProgressPersisted?: () => void | Promise<void>;
  onComplete: (nextDest?: string) => void | Promise<void>;
}) {
  const [step, setStep] = useState<SoloOnboardingStepId>(() =>
    resolveInitialSoloOnboardingStep(initialMetadata, initialDraft),
  );

  const initialPrefs = (initialDraft?.preferences ?? initialMetadata?.preferences ?? {}) as Record<
    string,
    unknown
  >;

  const [accentColor, setAccentColor] = useState<string>(() =>
    typeof initialPrefs.accent_color === "string" && initialPrefs.accent_color
      ? initialPrefs.accent_color
      : ACCENT_PRESETS[0].hex,
  );
  const [workFocus, setWorkFocus] = useState<WorkFocus>(() => {
    const raw = initialPrefs.work_focus;
    if (raw === "quotes_first" || raw === "field_first" || raw === "both") return raw;
    return "both";
  });
  const [includeVatDefault, setIncludeVatDefault] = useState<boolean>(() =>
    typeof initialPrefs.show_vat === "boolean" ? initialPrefs.show_vat : true,
  );

  const [showQuickCustomer, setShowQuickCustomer] = useState(false);
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [customerEmail, setCustomerEmail] = useState("");
  const [customerId, setCustomerId] = useState<string | null>(
    () => initialMetadata?.first_customer_id ?? initialDraft?.customer_id ?? null,
  );
  const [createdCustomerName, setCreatedCustomerName] = useState<string | null>(null);

  const [skippedSteps, setSkippedSteps] = useState<string[]>(() => {
    const fromMeta = initialMetadata?.skipped_steps ?? [];
    const fromDraft = initialDraft?.skipped_steps ?? [];
    return Array.from(new Set([...fromMeta, ...fromDraft]));
  });
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const businessTitle = (initialDraft?.workspace_name || workspaceName || "העסק שלך").trim();
  const cctvDraft = peekPublicCctvDraft();

  useEffect(() => {
    onStepChange?.(step);
  }, [onStepChange, step]);

  function buildPreferences(nextStep: SoloOnboardingStepId): Record<string, unknown> {
    return {
      ...initialPrefs,
      ui_step: nextStep,
      accent_color: accentColor,
      work_focus: workFocus,
      show_vat: includeVatDefault,
      ...(cctvDraft ? { cctv_draft: cctvDraft } : {}),
    };
  }

  async function persistServerProgress(
    nextStep: SoloOnboardingStepId,
    extra: {
      vat_percent?: number;
      first_customer_id?: string;
      first_quote_id?: string;
      skipped_steps?: string[];
    } = {},
  ): Promise<{ workspaceOk: boolean; draftOk: boolean }> {
    const wireStep = toWireOnboardingStep(nextStep);
    const prefs = buildPreferences(nextStep);
    const wireSkipped = toWireSkippedSteps(extra.skipped_steps);
    let workspaceOk = false;
    let draftOk = false;
    let lastError: unknown = null;

    try {
      await api.patchWorkspaceOnboarding(workspaceId, {
        step: wireStep,
        name: businessTitle,
        vat_percent: extra.vat_percent,
        first_customer_id: extra.first_customer_id,
        first_quote_id: extra.first_quote_id,
        ...(wireSkipped.length ? { skipped_steps: wireSkipped } : {}),
        preferences: prefs,
      });
      workspaceOk = true;
    } catch (err) {
      lastError = err;
    }

    try {
      await api.patchOnboardingDraft({
        step: wireStep,
        workspace_id: workspaceId,
        workspace_name: businessTitle,
        vat_percent: extra.vat_percent,
        customer_id: extra.first_customer_id ?? customerId ?? undefined,
        ...(wireSkipped.length ? { skipped_steps: wireSkipped } : {}),
        preferences: prefs,
      });
      draftOk = true;
    } catch (err) {
      lastError = err;
    }

    if (!workspaceOk && !draftOk) {
      if (lastError instanceof Error) throw lastError;
      throw new Error(he.onboardingDraftSaveFailed);
    }

    return { workspaceOk, draftOk };
  }

  async function goBack() {
    if (loading) return;
    const prev = previousSoloOnboardingStep(step);
    if (!prev) {
      onBackToWorkspace?.();
      return;
    }
    setError(null);
    // Keep local preferences; only move the UI step back.
    setStep(prev);
    try {
      const result = await persistServerProgress(prev, { skipped_steps: skippedSteps });
      if (!result.workspaceOk || !result.draftOk) {
        setError(he.onboardingDraftSavePartial);
      }
    } catch (err) {
      setError(err instanceof ApiClientError || err instanceof Error ? err.message : he.onboardingDraftSaveFailed);
    }
  }

  async function skipPersonalize() {
    if (loading) return;
    setLoading(true);
    setError(null);
    const updatedSkipped = Array.from(new Set([...skippedSteps, "personalize"]));
    try {
      const result = await persistServerProgress("start_working", {
        vat_percent: includeVatDefault ? 18 : 0,
        skipped_steps: updatedSkipped,
      });
      setSkippedSteps(updatedSkipped);
      setStep("start_working");
      if (!result.workspaceOk || !result.draftOk) {
        setError(he.onboardingDraftSavePartial);
      }
      await onProgressPersisted?.();
    } catch (err) {
      setError(err instanceof ApiClientError || err instanceof Error ? err.message : he.onboardingDraftSaveFailed);
    } finally {
      setLoading(false);
    }
  }

  async function savePersonalization(e: FormEvent) {
    e.preventDefault();
    if (loading) return;
    setLoading(true);
    setError(null);
    const vatPercent = includeVatDefault ? 18 : 0;
    try {
      try {
        await api.patchWorkspace(workspaceId, {
          name: businessTitle,
          vat_percent: vatPercent,
          timezone: "Asia/Jerusalem",
        });
        await api.patchWorkspaceSettings(workspaceId, {
          branding: { accentColor },
          quotes: { show_vat: includeVatDefault },
        });
      } catch {
        // Branding defaults remain valid if settings patch fails transiently.
      }
      const cleanedSkipped = skippedSteps.filter((s) => s !== "personalize");
      const result = await persistServerProgress("start_working", {
        vat_percent: vatPercent,
        skipped_steps: cleanedSkipped,
      });
      setSkippedSteps(cleanedSkipped);
      setStep("start_working");
      if (!result.workspaceOk || !result.draftOk) {
        setError(he.onboardingDraftSavePartial);
      }
      await onProgressPersisted?.();
    } catch (err) {
      setError(err instanceof ApiClientError || err instanceof Error ? err.message : he.onboardingDraftSaveFailed);
    } finally {
      setLoading(false);
    }
  }

  async function finalizeWorkspaceOnboarding(finalSkipped: string[], nextDest?: string) {
    await api.completeWorkspaceOnboarding(workspaceId, {
      name: businessTitle,
      vat_percent: includeVatDefault ? 18 : 0,
      timezone: "Asia/Jerusalem",
      skipped_steps: toWireSkippedSteps(finalSkipped),
      preferences: buildPreferences("start_working"),
    });
    clearSoloOnboarding();
    await onComplete(nextDest);
  }

  async function handleQuickCustomerCreate(e: FormEvent) {
    e.preventDefault();
    if (!customerName.trim()) {
      setError(he.required);
      document.getElementById("solo-customer-name")?.focus();
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const row = await api.createCustomer(workspaceId, {
        display_name: customerName.trim(),
        phone: customerPhone.trim() || undefined,
        email: customerEmail.trim() || undefined,
      });
      trackActivationMilestone(workspaceId, "first_customer_created", { source: "onboarding" });
      setCustomerId(row.id);
      setCreatedCustomerName(row.display_name || customerName.trim());
      setShowQuickCustomer(false);
      await persistServerProgress("start_working", {
        first_customer_id: row.id,
        skipped_steps: skippedSteps,
      });
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : he.sessionError);
    } finally {
      setLoading(false);
    }
  }

  async function handleStartFirstQuote() {
    setLoading(true);
    setError(null);
    try {
      const quoteTitle = cctvDraft
        ? `הצעת מחיר — מערכת מצלמות (${cctvDraft.camera_count} מצלמות)`
        : he.setupFirstQuote;
      const quote = await api.createQuote(workspaceId, {
        customer_id: customerId ?? undefined,
        title: quoteTitle,
      });
      if (quote?.id) {
        trackActivationMilestone(workspaceId, "first_quote_created", { source: "onboarding" });
      }
      await persistServerProgress("start_working", {
        first_quote_id: quote?.id,
        skipped_steps: skippedSteps,
      });
      await finalizeWorkspaceOnboarding(
        skippedSteps,
        quote?.id ? `/app/quotes/${quote.id}` : "/app/quotes",
      );
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : he.sessionError);
      setLoading(false);
    }
  }

  async function handleStartFirstLeadOrJob() {
    setLoading(true);
    setError(null);
    try {
      try {
        sessionStorage.setItem("site-secure-open-new-lead", "1");
      } catch {
        /* ignore */
      }
      await finalizeWorkspaceOnboarding(skippedSteps, "/app/leads");
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : he.sessionError);
      setLoading(false);
    }
  }

  async function handleOpenCustomers() {
    setLoading(true);
    setError(null);
    try {
      try {
        sessionStorage.setItem("ss-open-new-customer", "1");
      } catch {
        /* ignore */
      }
      await finalizeWorkspaceOnboarding(skippedSteps, "/app/customers");
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : he.sessionError);
      setLoading(false);
    }
  }

  async function handleFinishToDashboard() {
    setLoading(true);
    setError(null);
    try {
      const finalSkipped = Array.from(new Set([...skippedSteps, "first_quote"]));
      await finalizeWorkspaceOnboarding(finalSkipped, "/app");
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : he.sessionError);
      setLoading(false);
    }
  }

  const activeFocus = WORK_FOCUS_OPTIONS.find((item) => item.id === workFocus) ?? WORK_FOCUS_OPTIONS[0];

  return (
    <div className="flex flex-col gap-5" data-testid="onboarding-solo-setup">
      {error ? <AuthAlert>{error}</AuthAlert> : null}

      {step === "personalize" ? (
        <AuthForm onSubmit={savePersonalization} className="gap-6">
          <Card className="p-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
              <div className="min-w-0">
                <p className="text-body-sm text-fg-muted">תצוגה מקדימה של המסמכים שלך</p>
                <p className="mt-0.5 truncate text-h4 text-fg">{businessTitle}</p>
              </div>
              <span
                className="inline-flex shrink-0 items-center rounded-[var(--radius-control)] px-2.5 py-1 text-body-sm font-medium text-white"
                style={{ backgroundColor: accentColor }}
              >
                הצעת מחיר לדוגמה
              </span>
            </div>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-body-sm text-fg-muted">
              <span>מיקוד: {activeFocus.label}</span>
              <span>{includeVatDefault ? "כולל מע״מ 18%" : "ללא מע״מ אוטומטי"}</span>
            </div>
          </Card>

          <fieldset className="flex flex-col" disabled={loading}>
            <legend id="onboarding-accent-label" className={legendClass}>
              צבע מותג למסמכים והצעות
            </legend>
            <AuthChoiceGroup className="flex flex-wrap gap-2" aria-labelledby="onboarding-accent-label">
              {ACCENT_PRESETS.map((preset) => (
                <AuthChoice
                  key={preset.id}
                  inline
                  selected={accentColor === preset.hex}
                  onClick={() => setAccentColor(preset.hex)}
                  leading={
                    <span
                      className="size-4 shrink-0 rounded-full border border-border"
                      style={{ backgroundColor: preset.hex }}
                      aria-hidden
                    />
                  }
                >
                  {preset.label}
                </AuthChoice>
              ))}
            </AuthChoiceGroup>
          </fieldset>

          <fieldset className="flex flex-col" disabled={loading}>
            <legend id="onboarding-focus-label" className={legendClass}>
              במה הכי חשוב להתחיל?
            </legend>
            <AuthChoiceGroup className="flex flex-col gap-2" aria-labelledby="onboarding-focus-label">
              {WORK_FOCUS_OPTIONS.map((option) => (
                <AuthChoice
                  key={option.id}
                  selected={workFocus === option.id}
                  hint={option.hint}
                  onClick={() => setWorkFocus(option.id)}
                >
                  {option.label}
                </AuthChoice>
              ))}
            </AuthChoiceGroup>
          </fieldset>

          <div className="flex flex-col gap-1">
            <Checkbox
              id="onboarding-vat-default"
              label="כלול מע״מ 18% כברירת מחדל בהצעות מחיר"
              checked={includeVatDefault}
              disabled={loading}
              onChange={(ev) => setIncludeVatDefault(ev.target.checked)}
            />
            <p className="text-body-sm text-fg-muted">
              שיעור מע״מ מותאם, תנאי תשלום וייבוא קטלוג מקובץ CSV זמינים בכל עת בהגדרות.
            </p>
          </div>

          <div className="flex flex-col gap-2">
            <Button
              type="submit"
              variant="primary"
              size="lg"
              loading={loading}
              className="w-full"
              data-testid="onboarding-personalize-continue"
            >
              {he.onboardingSaveContinue}
            </Button>
            <Button
              type="button"
              variant="secondary"
              className="w-full"
              data-testid="onboarding-personalize-skip"
              disabled={loading}
              onClick={() => void skipPersonalize()}
            >
              {he.onboardingCustomerSkip}
            </Button>
          </div>
        </AuthForm>
      ) : null}

      {step === "start_working" ? (
        <div className="flex flex-col gap-5" data-testid="onboarding-step-start_working">
          <Card className="flex items-center gap-4 p-4">
            <LottieAnimation name="success" size={56} className="shrink-0" />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span
                  className="size-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: accentColor }}
                  aria-hidden
                />
                <p className="truncate text-h4 text-fg">{businessTitle}</p>
              </div>
              <p className="mt-1 text-body text-fg-muted">
                סביבת העבודה מוכנה. בחרו את הפעולה הראשונה שמתאימה לעסק שלכם עכשיו:
              </p>
            </div>
          </Card>

          {cctvDraft ? (
            <div data-testid="onboarding-cctv-draft-notice">
              <Alert
                tone="info"
                title={`שמרנו את תכנון ה־CCTV שלך (${cctvDraft.camera_count} מצלמות · ${cctvDraft.retention_days} ימי הקלטה)`}
              >
                לחיצה על &ldquo;{he.onboardingQuoteCreate}&rdquo; תפתח הצעת מחיר מוכנה להעברת הנתונים.
              </Alert>
            </div>
          ) : null}

          {createdCustomerName ? (
            <Alert tone="success">
              הלקוח <strong className="font-semibold text-fg">{createdCustomerName}</strong> נוסף בהצלחה לסביבת העבודה.
            </Alert>
          ) : null}

          {showQuickCustomer ? (
            <AuthForm onSubmit={handleQuickCustomerCreate}>
              <AuthField
                id="solo-customer-name"
                label={he.onboardingCustomerName}
                value={customerName}
                onChange={(ev) => setCustomerName(ev.target.value)}
                disabled={loading}
              />
              <AuthField
                id="solo-customer-phone"
                label={`${he.phone} (אופציונלי)`}
                value={customerPhone}
                onChange={(ev) => setCustomerPhone(ev.target.value)}
                disabled={loading}
              />
              <AuthField
                id="solo-customer-email"
                label={`${he.email} (אופציונלי)`}
                value={customerEmail}
                onChange={(ev) => setCustomerEmail(ev.target.value)}
                disabled={loading}
              />
              <div className="flex flex-col gap-2 sm:flex-row">
                <Button type="submit" variant="primary" size="lg" loading={loading} className="w-full sm:flex-1">
                  {he.onboardingCustomerCreate}
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="lg"
                  className="w-full sm:w-auto"
                  disabled={loading}
                  onClick={() => setShowQuickCustomer(false)}
                >
                  {he.cancel}
                </Button>
              </div>
            </AuthForm>
          ) : (
            <div className="flex flex-col gap-2.5">
              <Button
                type="button"
                variant="primary"
                size="lg"
                className="w-full"
                data-testid="onboarding-first-quote"
                loading={loading}
                onClick={() => void handleStartFirstQuote()}
              >
                <span className="whitespace-normal text-center">
                  {createdCustomerName
                    ? `יצירת הצעת מחיר עבור ${createdCustomerName}`
                    : he.onboardingQuoteCreate}
                </span>
              </Button>

              {!createdCustomerName ? (
                <div className="grid gap-2 sm:grid-cols-2">
                  <Button
                    type="button"
                    variant="secondary"
                    className="w-full"
                    data-testid="onboarding-quick-customer-btn"
                    disabled={loading}
                    onClick={() => setShowQuickCustomer(true)}
                  >
                    הוספת לקוח ראשון כאן
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    className="w-full"
                    data-testid="onboarding-first-lead-btn"
                    disabled={loading}
                    onClick={() => void handleStartFirstLeadOrJob()}
                  >
                    פתיחת פנייה / עבודה ראשונה
                  </Button>
                </div>
              ) : (
                <Button
                  type="button"
                  variant="secondary"
                  className="w-full"
                  disabled={loading}
                  onClick={() => void handleOpenCustomers()}
                >
                  מעבר לרשימת הלקוחות
                </Button>
              )}

              <Button
                type="button"
                variant="ghost"
                className="w-full"
                data-testid="onboarding-quote-skip-finish"
                disabled={loading}
                onClick={() => void handleFinishToDashboard()}
              >
                {he.onboardingQuoteSkipAndFinish}
              </Button>
            </div>
          )}
        </div>
      ) : null}

      <div className="border-t border-border pt-4">
        <Button
          type="button"
          variant="secondary"
          className="w-full sm:w-auto"
          data-testid="onboarding-setup-back"
          disabled={loading}
          onClick={() => void goBack()}
        >
          {he.onboardingBack}
        </Button>
      </div>
    </div>
  );
}
