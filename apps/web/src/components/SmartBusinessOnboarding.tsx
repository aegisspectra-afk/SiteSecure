import { Alert, Button, Checkbox, cn } from "@site-secure/ui";
import {
  Calendar,
  CircleAlert,
  ClipboardList,
  FileText,
  Package,
  PackageOpen,
  Users,
  Wrench,
} from "lucide-react";
import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react";
import { he } from "../i18n/he";
import {
  emptyIdentity,
  emptyOperations,
  focusIdsToNeedsGoals,
  isPlausibleBusinessId,
  normalizeTeamSizeId,
  REGISTRATION_NUMBER_LABELS,
  REGISTRATION_TYPE_LABELS,
  REGISTRATION_TYPES,
  SPECIALTY_OPTIONS,
  START_FOCUS_OPTIONS,
  TEAM_SIZE_OPTIONS,
  toggleId,
  WIZARD_STEPS,
  WORKFLOW_OPTIONS,
  type OperationsDraft,
  type RegistrationType,
  type SmartOnboardingAnswers,
  type StartFocusId,
  type WizardStepId,
} from "../lib/onboarding-business";
import { recommendPlan } from "../lib/onboarding-recommend";
import { planLabel } from "@site-secure/authz";
import { AuthAlert, AuthField, AuthForm } from "./auth";
import { AuthChoice, AuthChoiceGroup } from "./auth/AuthChoice";
import {
  BUSINESS_TYPES,
  type BusinessType,
  type CatalogChoice,
} from "./OnboardingForm";

const FOCUS_ICONS: Record<StartFocusId, ReactNode> = {
  quotes: <FileText className="size-5" strokeWidth={1.75} aria-hidden />,
  customers: <Users className="size-5" strokeWidth={1.75} aria-hidden />,
  projects: <ClipboardList className="size-5" strokeWidth={1.75} aria-hidden />,
  calendar: <Calendar className="size-5" strokeWidth={1.75} aria-hidden />,
  service: <Wrench className="size-5" strokeWidth={1.75} aria-hidden />,
  inventory: <Package className="size-5" strokeWidth={1.75} aria-hidden />,
};

export type { BusinessType, CatalogChoice };

const legendClass = "mb-2 text-label text-fg";

function focusById(id: string) {
  document.getElementById(id)?.focus();
}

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

export type SmartCreatePayload = {
  name: string;
  businessType: BusinessType;
  specialties?: string[];
  teamSize?: string;
  catalogChoice: CatalogChoice;
  intendedPlanKey: string;
  startFocus?: string[];
  accentColor: string;
  includeVatDefault: boolean;
  workFocus: WorkFocus;
  answers: SmartOnboardingAnswers;
  recommendationReasons: string[];
};

export function SmartBusinessOnboarding({
  email,
  initialWorkspaceName = "",
  initialBusinessType = "",
  initialSpecialties = [],
  initialTeamSize = "",
  initialCatalogChoice = "",
  initialIntendedPlanKey = "",
  initialOperations,
  initialStartFocus = [],
  intendedPlanNotice = null,
  saveLaterFeedback = null,
  onCreateWorkspace,
  onBackToProfile,
  onSaveLater,
  onWizardStepChange,
  error,
  loading,
}: {
  email?: string | null;
  initialWorkspaceName?: string;
  initialBusinessType?: BusinessType | "";
  initialSpecialties?: string[];
  initialTeamSize?: string;
  initialCatalogChoice?: CatalogChoice | "";
  initialIntendedPlanKey?: string;
  /** Resume workflow / optional ops fields from onboarding draft. */
  initialOperations?: Partial<OperationsDraft> | null;
  initialStartFocus?: string[];
  intendedPlanNotice?: string | null;
  saveLaterFeedback?: string | null;
  onCreateWorkspace: (input: SmartCreatePayload) => Promise<void>;
  onBackToProfile?: () => void;
  onSaveLater?: (draft: {
    name?: string;
    businessType?: BusinessType | "";
    specialties?: string[];
    teamSize?: string;
    catalogChoice?: CatalogChoice | "";
    intendedPlanKey?: string;
    startFocus?: string[];
    answers?: SmartOnboardingAnswers;
  }) => Promise<void> | void;
  onWizardStepChange?: (step: WizardStepId) => void;
  error?: string | null;
  loading?: boolean;
}) {
  const [step, setStep] = useState<WizardStepId>("identity");
  const [name, setName] = useState(initialWorkspaceName);
  const [businessType, setBusinessType] = useState<BusinessType | "">(initialBusinessType);
  const [specialties, setSpecialties] = useState<string[]>(initialSpecialties);
  const [specialtyOther, setSpecialtyOther] = useState(
    () => String(initialOperations?.specialtyOther ?? ""),
  );
  const [teamSize, setTeamSize] = useState(normalizeTeamSizeId(initialTeamSize));
  const [identity, setIdentity] = useState(emptyIdentity);
  const [operations, setOperations] = useState<OperationsDraft>(() => ({
    ...emptyOperations(),
    ...(initialOperations ?? {}),
    whoUses: initialOperations?.whoUses ?? [],
    workflow: initialOperations?.workflow ?? [],
    workTypes: initialOperations?.workTypes ?? [],
    jobsPerMonth: initialOperations?.jobsPerMonth ?? "",
    fieldTeams: initialOperations?.fieldTeams ?? "",
    specialtyOther: String(initialOperations?.specialtyOther ?? ""),
  }));
  const [startFocus, setStartFocus] = useState<string[]>(() =>
    initialStartFocus.filter((id) => START_FOCUS_OPTIONS.some((o) => o.id === id)).slice(0, 3),
  );
  const [focusSkipped, setFocusSkipped] = useState(false);
  const [accentColor, setAccentColor] = useState<string>(ACCENT_PRESETS[0].hex);
  const [workFocus, setWorkFocus] = useState<WorkFocus>("both");
  const [includeVatDefault, setIncludeVatDefault] = useState(true);
  const [catalogChoice, setCatalogChoice] = useState<CatalogChoice | "">(initialCatalogChoice);
  const [selectedPlanKey, setSelectedPlanKey] = useState(initialIntendedPlanKey || "");
  const [nameError, setNameError] = useState<string>();
  const [typeError, setTypeError] = useState<string>();
  const [regError, setRegError] = useState<string>();
  const [catalogError, setCatalogError] = useState<string>();
  const [opsError, setOpsError] = useState<string>();

  useEffect(() => {
    if (initialWorkspaceName && !name) setName(initialWorkspaceName);
  }, [initialWorkspaceName, name]);

  useEffect(() => {
    onWizardStepChange?.(step);
  }, [step, onWizardStepChange]);

  const mappedFocus = useMemo(() => focusIdsToNeedsGoals(startFocus), [startFocus]);

  const answers: SmartOnboardingAnswers = useMemo(
    () => ({
      workspaceName: name.trim(),
      businessType,
      specialties,
      identity,
      teamSize,
      operations: { ...operations, specialtyOther },
      needs: mappedFocus.needs,
      goals: mappedFocus.goals,
      catalogChoice,
      selectedPlanKey,
    }),
    [
      name,
      businessType,
      specialties,
      identity,
      teamSize,
      operations,
      specialtyOther,
      mappedFocus,
      catalogChoice,
      selectedPlanKey,
    ],
  );

  const recommendation = useMemo(() => recommendPlan(answers), [answers]);

  useEffect(() => {
    if (step === "start" && !selectedPlanKey) {
      setSelectedPlanKey(recommendation.planKey);
    }
  }, [step, selectedPlanKey, recommendation.planKey]);

  const stepIndex = WIZARD_STEPS.findIndex((s) => s.id === step);

  function buildDraft() {
    return {
      name: name.trim() || undefined,
      businessType: businessType || undefined,
      specialties,
      teamSize: teamSize || undefined,
      catalogChoice: catalogChoice || undefined,
      intendedPlanKey: selectedPlanKey || recommendation.planKey,
      startFocus,
      answers,
    };
  }

  function validateIdentity(): boolean {
    let ok = true;
    if (name.trim().length < 2) {
      setNameError(he.nameMin);
      ok = false;
    } else setNameError(undefined);
    if (!businessType) {
      setTypeError(he.required);
      ok = false;
    } else setTypeError(undefined);
    if (identity.registrationNumber && !isPlausibleBusinessId(identity.registrationNumber)) {
      setRegError("מספר מזהה עסקי לא תקין (8–9 ספרות)");
      ok = false;
    } else setRegError(undefined);
    if (!ok) focusById("workspaceName");
    return ok;
  }

  function validateOperations(): boolean {
    if (!teamSize) {
      setOpsError("בחרו כמה אנשים עובדים בעסק");
      return false;
    }
    setOpsError(undefined);
    return true;
  }

  function selectTeamSize(id: (typeof TEAM_SIZE_OPTIONS)[number]["id"]) {
    setTeamSize(id);
    setOpsError(undefined);
    // Infer role signals for plan recommendation without asking "who uses" in onboarding.
    setOperations((p) => ({
      ...p,
      whoUses: id === "1" ? ["solo"] : p.whoUses.filter((w) => w !== "solo"),
      fieldTeams: id === "1" ? "none" : p.fieldTeams === "none" ? "" : p.fieldTeams,
    }));
  }

  function goNext() {
    if (step === "identity" && !validateIdentity()) return;
    if (step === "operations" && !validateOperations()) return;
    const idx = WIZARD_STEPS.findIndex((s) => s.id === step);
    const next = WIZARD_STEPS[idx + 1];
    if (next) setStep(next.id);
  }

  function goBack() {
    const idx = WIZARD_STEPS.findIndex((s) => s.id === step);
    if (idx <= 0) {
      onBackToProfile?.();
      return;
    }
    setStep(WIZARD_STEPS[idx - 1]!.id);
  }

  function toggleStartFocus(id: string) {
    setFocusSkipped(false);
    setStartFocus((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 3) return prev;
      return [...prev, id];
    });
  }

  function skipFocusAndContinue() {
    setStartFocus([]);
    setFocusSkipped(true);
    document.getElementById("onboarding-catalog-choice")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    if (!validateIdentity()) {
      setStep("identity");
      return;
    }
    if (!validateOperations()) {
      setStep("operations");
      return;
    }
    if (!catalogChoice) {
      setCatalogError(he.onboardingCatalogChoiceRequired);
      setStep("start");
      document.getElementById("onboarding-catalog-choice")?.focus();
      return;
    }
    setCatalogError(undefined);
    const planKey = selectedPlanKey || recommendation.planKey;
    await onCreateWorkspace({
      name: name.trim(),
      businessType: businessType as BusinessType,
      specialties: specialties.length ? specialties : undefined,
      teamSize: teamSize || undefined,
      catalogChoice,
      intendedPlanKey: planKey,
      startFocus,
      accentColor,
      includeVatDefault,
      workFocus,
      answers: {
        ...answers,
        selectedPlanKey: planKey,
        catalogChoice,
        needs: mappedFocus.needs,
        goals: mappedFocus.goals,
      },
      recommendationReasons: recommendation.reasonsHe,
    });
  }

  const showSoloHints = teamSize === "1";

  return (
    <div className="flex flex-col gap-5" data-testid="smart-business-onboarding">
      {email ? (
        <p className="text-body-sm text-fg-muted">
          {he.onboardingAccount}{" "}
          <bdi className="inline-block max-w-full font-medium text-fg [overflow-wrap:anywhere]">{email}</bdi>
        </p>
      ) : null}

      {intendedPlanNotice ? (
        <div data-testid="onboarding-intended-plan">
          <Alert tone="info">{intendedPlanNotice}</Alert>
        </div>
      ) : null}
      {saveLaterFeedback ? (
        <div data-testid="onboarding-saved-later">
          <Alert tone="success">{saveLaterFeedback}</Alert>
        </div>
      ) : null}

      <nav aria-label="התקדמות הגדרת העסק" className="flex flex-col gap-2">
        <p className="text-body-sm font-medium text-fg">
          {WIZARD_STEPS[stepIndex]?.title}
          <span className="ms-2 text-fg-muted">
            ({stepIndex + 1}/{WIZARD_STEPS.length})
          </span>
        </p>
        <ol className="flex flex-wrap gap-1.5" data-testid="smart-onboarding-progress">
          {WIZARD_STEPS.map((s, i) => (
            <li
              key={s.id}
              className={`h-1.5 min-w-[2rem] flex-1 rounded-full ${
                i <= stepIndex ? "bg-action" : "bg-border"
              }`}
              aria-current={s.id === step ? "step" : undefined}
            />
          ))}
        </ol>
      </nav>

      {error ? <AuthAlert>{error}</AuthAlert> : null}

      {step === "identity" ? (
        <AuthForm
          onSubmit={(e) => {
            e.preventDefault();
            goNext();
          }}
        >
          <p className="text-body-sm text-fg-muted">
            נגדיר את פרטי העסק כדי ש-SITE SECURE תוכל להפיק עבורך הצעות מחיר, מסמכים ולנהל את
            הפעילות בצורה מקצועית.
          </p>
          <AuthField
            id="workspaceName"
            label={he.businessName}
            value={name}
            onChange={(ev) => setName(ev.target.value)}
            error={nameError}
            disabled={loading}
            required
          />
          <AuthField
            id="legalName"
            label="שם משפטי / רשום (אופציונלי)"
            value={identity.legalName}
            onChange={(ev) => setIdentity((p) => ({ ...p, legalName: ev.target.value }))}
            disabled={loading}
          />
          <AuthField
            id="ownerName"
            label="שם בעל העסק (אופציונלי)"
            value={identity.ownerName}
            onChange={(ev) => setIdentity((p) => ({ ...p, ownerName: ev.target.value }))}
            disabled={loading}
          />

          <fieldset className="flex flex-col" disabled={loading}>
            <legend id="onboarding-business-type-label" className={legendClass}>
              {he.businessType}
            </legend>
            <AuthChoiceGroup
              id="onboarding-business-type"
              className="grid grid-cols-1 gap-2 sm:grid-cols-2"
              aria-labelledby="onboarding-business-type-label"
              aria-required
            >
              {BUSINESS_TYPES.map((key) => (
                <AuthChoice
                  key={key}
                  selected={businessType === key}
                  onClick={() => {
                    setBusinessType(key);
                    setTypeError(undefined);
                  }}
                >
                  {he.businessTypes[key]}
                </AuthChoice>
              ))}
            </AuthChoiceGroup>
            {typeError ? (
              <p className="mt-2 flex items-start gap-1.5 text-caption text-danger" role="alert">
                <CircleAlert className="mt-px size-3.5 shrink-0" aria-hidden />
                <span>{typeError}</span>
              </p>
            ) : null}
          </fieldset>

          <fieldset className="flex flex-col" disabled={loading}>
            <legend className={legendClass}>סוג רישום עסקי (אופציונלי)</legend>
            <AuthChoiceGroup className="grid grid-cols-1 gap-2 min-[400px]:grid-cols-2">
              {REGISTRATION_TYPES.map((key) => (
                <AuthChoice
                  key={key}
                  selected={identity.registrationType === key}
                  onClick={() =>
                    setIdentity((p) => ({
                      ...p,
                      registrationType: p.registrationType === key ? "" : key,
                    }))
                  }
                >
                  {REGISTRATION_TYPE_LABELS[key]}
                </AuthChoice>
              ))}
            </AuthChoiceGroup>
          </fieldset>

          {identity.registrationType ? (
            <AuthField
              id="registrationNumber"
              label={REGISTRATION_NUMBER_LABELS[identity.registrationType as RegistrationType]}
              value={identity.registrationNumber}
              onChange={(ev) => setIdentity((p) => ({ ...p, registrationNumber: ev.target.value }))}
              error={regError}
              disabled={loading}
              ltr
            />
          ) : null}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <AuthField
              id="bizPhone"
              label="טלפון עסק (אופציונלי)"
              value={identity.phone}
              onChange={(ev) => setIdentity((p) => ({ ...p, phone: ev.target.value }))}
              disabled={loading}
              inputMode="tel"
            />
            <AuthField
              id="bizEmail"
              label="אימייל עסק (אופציונלי)"
              value={identity.email}
              onChange={(ev) => setIdentity((p) => ({ ...p, email: ev.target.value }))}
              disabled={loading}
              type="email"
            />
          </div>
          <AuthField
            id="bizCity"
            label="עיר (אופציונלי)"
            value={identity.city}
            onChange={(ev) => setIdentity((p) => ({ ...p, city: ev.target.value }))}
            disabled={loading}
          />
          <AuthField
            id="bizAddress"
            label="כתובת (אופציונלי)"
            value={identity.address}
            onChange={(ev) => setIdentity((p) => ({ ...p, address: ev.target.value }))}
            disabled={loading}
          />
          <AuthField
            id="bizWebsite"
            label="אתר (אופציונלי)"
            value={identity.website}
            onChange={(ev) => setIdentity((p) => ({ ...p, website: ev.target.value }))}
            disabled={loading}
          />

          <WizardNav
            loading={loading}
            onBack={goBack}
            onContinue={goNext}
            onSaveLater={onSaveLater ? () => void onSaveLater(buildDraft()) : undefined}
            continueLabel="המשך"
          />
        </AuthForm>
      ) : null}

      {step === "operations" ? (
        <div className="flex flex-col gap-6" data-testid="onboarding-workspace-fit">
          <div className="flex flex-col gap-1.5">
            <p className="text-body-sm text-fg-muted">
              בוא נתאים את SITE SECURE לאופן שבו העסק שלך עובד. כמה פרטים קצרים ונוכל להתחיל.
            </p>
            <p className="text-caption text-fg-muted">אפשר לשנות את ההגדרות בכל רגע בהמשך.</p>
          </div>

          <section className="flex flex-col gap-2.5" aria-labelledby="onboarding-team-size-label">
            <div>
              <h3 id="onboarding-team-size-label" className="text-label text-fg">
                כמה אנשים עובדים בעסק?
              </h3>
            </div>
            <AuthChoiceGroup
              id="onboarding-team-size"
              className="grid grid-cols-1 gap-2 min-[380px]:grid-cols-2 sm:grid-cols-3"
              aria-labelledby="onboarding-team-size-label"
              aria-required
            >
              {TEAM_SIZE_OPTIONS.map((opt) => (
                <AuthChoice
                  key={opt.id}
                  selected={teamSize === opt.id}
                  onClick={() => selectTeamSize(opt.id)}
                  disabled={loading}
                  className="min-h-11 py-2 text-body-sm"
                  data-testid={`onboarding-team-size-${opt.id}`}
                >
                  {opt.label}
                </AuthChoice>
              ))}
            </AuthChoiceGroup>
            {opsError ? (
              <p className="text-caption text-danger" role="alert">
                {opsError}
              </p>
            ) : null}
            {showSoloHints ? (
              <p className="text-caption text-fg-muted">אפשר להוסיף עובדים ומשתמשים בהמשך.</p>
            ) : null}
          </section>

          <div className="border-t border-border" role="separator" />

          <section className="flex flex-col gap-2.5" aria-labelledby="onboarding-specialties-label">
            <div className="flex flex-col gap-1">
              <h3 id="onboarding-specialties-label" className="text-label text-fg">
                באילו תחומים העסק שלך עוסק?
              </h3>
              <p className="text-caption text-fg-muted">ניתן לבחור יותר מתחום אחד.</p>
            </div>
            <div className="flex flex-wrap gap-2" role="group" aria-labelledby="onboarding-specialties-label">
              {SPECIALTY_OPTIONS.map((opt) => (
                <AuthChoice
                  key={opt.id}
                  kind="toggle"
                  inline
                  selected={specialties.includes(opt.id)}
                  onClick={() => setSpecialties((prev) => toggleId(prev, opt.id))}
                  disabled={loading}
                  className="min-h-10 py-1.5 text-body-sm"
                  data-testid={`onboarding-specialty-${opt.id}`}
                >
                  {opt.label}
                </AuthChoice>
              ))}
            </div>
          </section>

          <div className="border-t border-border" role="separator" />

          <section className="flex flex-col gap-2.5" aria-labelledby="onboarding-workflow-label">
            <div className="flex flex-col gap-1">
              <h3 id="onboarding-workflow-label" className="text-label text-fg">
                איך אתה מנהל כיום את העבודה?
                <span className="ms-1 font-normal text-fg-muted">(אופציונלי)</span>
              </h3>
            </div>
            <div className="flex flex-wrap gap-2" role="group" aria-labelledby="onboarding-workflow-label">
              {WORKFLOW_OPTIONS.map((opt) => (
                <AuthChoice
                  key={opt.id}
                  kind="toggle"
                  inline
                  selected={operations.workflow.includes(opt.id)}
                  onClick={() =>
                    setOperations((p) => ({ ...p, workflow: toggleId(p.workflow, opt.id) }))
                  }
                  disabled={loading}
                  className="min-h-10 py-1.5 text-body-sm"
                  data-testid={`onboarding-workflow-${opt.id}`}
                >
                  {opt.label}
                </AuthChoice>
              ))}
            </div>
          </section>

          <WizardNav
            loading={loading}
            onBack={goBack}
            onContinue={goNext}
            onSaveLater={onSaveLater ? () => void onSaveLater(buildDraft()) : undefined}
          />
        </div>
      ) : null}

      {step === "start" ? (
        <AuthForm onSubmit={handleCreate} data-testid="onboarding-start-working">
          <div className="flex flex-col gap-6">
            <section className="flex flex-col gap-3" aria-labelledby="onboarding-start-focus-label">
              <div className="flex flex-col gap-1.5">
                <h3 id="onboarding-start-focus-label" className="text-label text-fg">
                  מה תרצה לשפר קודם?
                </h3>
                <p className="text-body-sm text-fg-muted">
                  בחר עד 3 דברים שהכי חשוב לך להתחיל איתם. נתאים לך את סביבת העבודה בהתאם.
                </p>
              </div>
              <div
                className="grid grid-cols-1 gap-2.5 min-[420px]:grid-cols-2"
                role="group"
                aria-labelledby="onboarding-start-focus-label"
              >
                {START_FOCUS_OPTIONS.map((opt) => {
                  const selected = startFocus.includes(opt.id);
                  const blocked = !selected && startFocus.length >= 3;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={loading || blocked}
                      aria-pressed={selected}
                      data-testid={`onboarding-focus-${opt.id}`}
                      onClick={() => toggleStartFocus(opt.id)}
                      className={cn(
                        "flex min-h-[4.75rem] gap-3 rounded-[var(--radius-control)] border px-3.5 py-3 text-start transition-[border-color,background-color,box-shadow] duration-[var(--duration-fast)] ease-standard motion-reduce:transition-none",
                        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus",
                        "disabled:cursor-not-allowed disabled:opacity-50",
                        selected
                          ? "border-action bg-action-subtle shadow-[inset_0_0_0_1px_var(--color-action)]"
                          : "border-border bg-bg hover:border-fg-subtle hover:bg-bg-subtle",
                      )}
                    >
                      <span
                        className={cn(
                          "flex size-9 shrink-0 items-center justify-center rounded-[calc(var(--radius-control)-2px)]",
                          selected ? "bg-action/10 text-action" : "bg-bg-subtle text-fg-muted",
                        )}
                      >
                        {FOCUS_ICONS[opt.id]}
                      </span>
                      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                        <span className="text-body-sm font-semibold text-fg">{opt.label}</span>
                        <span className="text-caption leading-snug text-fg-muted">{opt.description}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  disabled={loading}
                  onClick={skipFocusAndContinue}
                  data-testid="onboarding-focus-skip"
                >
                  דלג, אני רוצה להתחיל לעבוד
                </Button>
                {focusSkipped ? (
                  <span className="text-caption text-fg-muted">דולג — אפשר לבחור קטלוג ולהמשיך.</span>
                ) : startFocus.length > 0 ? (
                  <span className="text-caption text-fg-muted">{startFocus.length}/3 נבחרו</span>
                ) : null}
              </div>
            </section>

            <div className="border-t border-border" role="separator" />

            <fieldset
              className="m-0 flex min-w-0 flex-col border-0 p-0"
              disabled={loading}
              data-testid="onboarding-catalog-choice"
              id="onboarding-catalog-choice"
            >
              <legend className={legendClass}>{he.onboardingCatalogChoiceLabel}</legend>
              <p className="mb-2 text-caption text-fg-muted">{he.onboardingCatalogChoiceLaterNote}</p>
              <AuthChoiceGroup className="grid grid-cols-1 gap-2.5">
                <AuthChoice
                  selected={catalogChoice === "with_catalog"}
                  leading={<Package className="size-4" strokeWidth={1.75} />}
                  hint={he.onboardingCatalogChoiceWithHint}
                  data-testid="onboarding-catalog-with"
                  onClick={() => {
                    setCatalogChoice("with_catalog");
                    setCatalogError(undefined);
                  }}
                >
                  {he.onboardingCatalogChoiceWith}
                </AuthChoice>
                <AuthChoice
                  selected={catalogChoice === "without_catalog"}
                  leading={<PackageOpen className="size-4" strokeWidth={1.75} />}
                  hint={he.onboardingCatalogChoiceWithoutHint}
                  data-testid="onboarding-catalog-without"
                  onClick={() => {
                    setCatalogChoice("without_catalog");
                    setCatalogError(undefined);
                  }}
                >
                  {he.onboardingCatalogChoiceWithout}
                </AuthChoice>
              </AuthChoiceGroup>
              {catalogError ? (
                <p className="mt-2 text-caption text-danger" role="alert">
                  {catalogError}
                </p>
              ) : null}
            </fieldset>

            <div className="border-t border-border" role="separator" />

            <section className="flex flex-col gap-3" aria-labelledby="onboarding-prefs-heading">
              <div>
                <h2 id="onboarding-prefs-heading" className="text-label text-fg">
                  העדפות מסמכים ומע״מ
                </h2>
                <p className="mt-1 text-caption text-fg-muted">
                  אפשר לשנות הכל אחר כך בהגדרות — כאן רק ברירות מחדל להתחלה.
                </p>
              </div>

              <div className="rounded-[var(--radius-card)] border border-border bg-bg-subtle/40 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="truncate text-body-sm font-semibold text-fg">{name || "העסק שלי"}</p>
                  <span
                    className="inline-flex shrink-0 items-center rounded-[var(--radius-control)] px-2 py-0.5 text-caption font-medium text-white"
                    style={{ backgroundColor: accentColor }}
                  >
                    הצעת מחיר לדוגמה
                  </span>
                </div>
                <p className="mt-1 text-caption text-fg-muted">
                  {WORK_FOCUS_OPTIONS.find((o) => o.id === workFocus)?.label} ·{" "}
                  {includeVatDefault ? "כולל מע״מ 18%" : "ללא מע״מ אוטומטי"}
                </p>
              </div>

              <fieldset className="m-0 flex min-w-0 flex-col border-0 p-0" disabled={loading}>
                <legend className={legendClass}>צבע מותג למסמכים</legend>
                <AuthChoiceGroup className="flex flex-wrap gap-2">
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

              <fieldset className="m-0 flex min-w-0 flex-col border-0 p-0" disabled={loading}>
                <legend className={legendClass}>אופן העבודה המועדף</legend>
                <AuthChoiceGroup className="flex flex-col gap-2">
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

              <Checkbox
                id="onboarding-vat-default"
                label="כלול מע״מ 18% כברירת מחדל בהצעות מחיר"
                checked={includeVatDefault}
                disabled={loading}
                onChange={(ev) => setIncludeVatDefault(ev.target.checked)}
              />
            </section>

            <p className="text-caption text-fg-muted">
              {name || "—"} · {TEAM_SIZE_OPTIONS.find((t) => t.id === teamSize)?.label || "—"} · מסלול
              מיועד: {planLabel(selectedPlanKey || recommendation.planKey)}
            </p>

            <WizardNav
              loading={loading}
              onBack={goBack}
              submit
              continueLabel="התחל לעבוד"
              onSaveLater={onSaveLater ? () => void onSaveLater(buildDraft()) : undefined}
            />
          </div>
        </AuthForm>
      ) : null}
    </div>
  );
}

function WizardNav({
  loading,
  onBack,
  onContinue,
  onSaveLater,
  continueLabel = "המשך",
  submit = false,
}: {
  loading?: boolean;
  onBack: () => void;
  onContinue?: () => void;
  onSaveLater?: () => void;
  continueLabel?: string;
  submit?: boolean;
}) {
  return (
    <div className="flex flex-col gap-2 pt-2">
      {submit ? (
        <Button type="submit" variant="primary" size="lg" className="w-full" loading={loading}>
          {continueLabel}
        </Button>
      ) : (
        <Button
          type="button"
          variant="primary"
          size="lg"
          className="w-full"
          disabled={loading}
          onClick={onContinue}
        >
          {continueLabel}
        </Button>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="ghost" disabled={loading} onClick={onBack} data-testid="onboarding-back-profile">
          חזרה
        </Button>
        {onSaveLater ? (
          <Button
            type="button"
            variant="secondary"
            disabled={loading}
            onClick={onSaveLater}
            data-testid="onboarding-save-later"
          >
            שמירה להמשך
          </Button>
        ) : null}
      </div>
    </div>
  );
}
