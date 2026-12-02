import { Alert, Button, Card } from "@site-secure/ui";
import { CircleAlert, CircleCheck, Package, PackageOpen } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { he } from "../i18n/he";
import { AuthAlert, AuthField, AuthForm } from "./auth";
import { AuthChoice, AuthChoiceGroup } from "./auth/AuthChoice";

const legendClass = "mb-2 text-label text-fg";

function focusById(id: string) {
  document.getElementById(id)?.focus();
}

export const BUSINESS_TYPES = [
  "security_company",
  "security_installer",
  "low_voltage",
  "integrator",
  "electrician",
  "other",
] as const;

export type BusinessType = (typeof BUSINESS_TYPES)[number];
export type CatalogChoice = "with_catalog" | "without_catalog";

const SPECIALTY_KEYS = [
  "cctv",
  "access_control",
  "alarm",
  "intercom",
  "fire_safety",
  "network",
] as const;

export function OnboardingForm({
  email,
  profileDone,
  created = false,
  workspaceName,
  isBeta = false,
  ownerConfirmed = false,
  initialFullName = "",
  initialWorkspaceName = "",
  initialBusinessType = "",
  initialSpecialties = [],
  initialTeamSize = "",
  initialCatalogChoice = "",
  intendedPlanNotice = null,
  saveLaterFeedback = null,
  onSaveProfile,
  onCreateWorkspace,
  onEnter,
  onBackToProfile,
  onSaveLater,
  error,
  loading,
}: {
  email?: string | null;
  profileDone: boolean;
  created?: boolean;
  workspaceName?: string | null;
  isBeta?: boolean;
  /** True when session membership role is owner after create. */
  ownerConfirmed?: boolean;
  initialFullName?: string;
  initialWorkspaceName?: string;
  initialBusinessType?: BusinessType | "";
  initialSpecialties?: string[];
  initialTeamSize?: string;
  initialCatalogChoice?: CatalogChoice | "";
  intendedPlanNotice?: string | null;
  saveLaterFeedback?: string | null;
  onSaveProfile: (fullName: string) => Promise<void>;
  onCreateWorkspace: (input: {
    name: string;
    businessType: BusinessType;
    specialties?: string[];
    teamSize?: string;
    catalogChoice: CatalogChoice;
  }) => Promise<void>;
  /** Enter Site Secure home (ops dashboard for owners). */
  onEnter: () => void;
  onBackToProfile?: () => void;
  onSaveLater?: (draft: {
    fullName?: string;
    name?: string;
    businessType?: BusinessType | "";
    specialties?: string[];
    teamSize?: string;
    catalogChoice?: CatalogChoice | "";
  }) => Promise<void> | void;
  error?: string | null;
  loading?: boolean;
}) {
  const [name, setName] = useState(initialWorkspaceName);
  const [fullName, setFullName] = useState(initialFullName);
  const [businessType, setBusinessType] = useState<BusinessType | "">(initialBusinessType);
  const [specialties, setSpecialties] = useState<string[]>(initialSpecialties);
  const [teamSize, setTeamSize] = useState(initialTeamSize);
  const [catalogChoice, setCatalogChoice] = useState<CatalogChoice | "">(initialCatalogChoice);
  const [nameError, setNameError] = useState<string>();
  const [typeError, setTypeError] = useState<string>();
  const [catalogError, setCatalogError] = useState<string>();
  const [fullNameError, setFullNameError] = useState<string>();

  useEffect(() => {
    if (initialFullName && !fullName) setFullName(initialFullName);
  }, [initialFullName, fullName]);

  useEffect(() => {
    if (initialWorkspaceName && !name) setName(initialWorkspaceName);
  }, [initialWorkspaceName, name]);

  useEffect(() => {
    if (initialBusinessType && !businessType) setBusinessType(initialBusinessType);
  }, [initialBusinessType, businessType]);

  useEffect(() => {
    if (initialSpecialties.length > 0 && specialties.length === 0) {
      setSpecialties(initialSpecialties);
    }
  }, [initialSpecialties, specialties.length]);

  useEffect(() => {
    if (initialTeamSize && !teamSize) setTeamSize(initialTeamSize);
  }, [initialTeamSize, teamSize]);

  useEffect(() => {
    if (initialCatalogChoice && !catalogChoice) setCatalogChoice(initialCatalogChoice);
  }, [initialCatalogChoice, catalogChoice]);

  function toggleSpecialty(key: string) {
    setSpecialties((prev) =>
      prev.includes(key) ? prev.filter((item) => item !== key) : [...prev, key],
    );
  }

  async function handleProfile(e: FormEvent) {
    e.preventDefault();
    if (fullName.trim().length < 2) {
      setFullNameError(he.nameMin);
      focusById("fullName");
      return;
    }
    setFullNameError(undefined);
    await onSaveProfile(fullName.trim());
  }

  async function handleWorkspace(e: FormEvent) {
    e.preventDefault();
    let ok = true;
    if (name.trim().length < 2) {
      setNameError(he.nameMin);
      ok = false;
    } else setNameError(undefined);
    if (!businessType) {
      setTypeError(he.required);
      ok = false;
    } else setTypeError(undefined);
    if (!catalogChoice) {
      setCatalogError(he.onboardingCatalogChoiceRequired);
      ok = false;
    } else setCatalogError(undefined);
    if (!ok) {
      if (name.trim().length < 2) focusById("workspaceName");
      else if (!businessType) {
        document.querySelector<HTMLElement>('#onboarding-business-type [role="radio"]')?.focus();
      } else {
        document.querySelector<HTMLElement>('#onboarding-catalog-choice [role="radio"]')?.focus();
      }
      return;
    }
    await onCreateWorkspace({
      name: name.trim(),
      businessType: businessType as BusinessType,
      specialties: specialties.length > 0 ? specialties : undefined,
      teamSize: teamSize || undefined,
      catalogChoice: catalogChoice as CatalogChoice,
    });
  }

  return (
    <div className="flex flex-col gap-6">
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

      {created ? (
        <div className="flex flex-col gap-6">
          {workspaceName ? (
            <Card className="flex flex-col gap-3 p-5">
              <div className="flex flex-col gap-1">
                <p className="text-h3 text-fg">{workspaceName}</p>
                <p className="ltr-meta text-caption font-medium tracking-[0.12em] text-fg-muted">{he.brand}</p>
              </div>
              {ownerConfirmed ? (
                <p className="flex items-start gap-2 text-body text-fg-muted">
                  <CircleCheck className="mt-0.5 size-5 shrink-0 text-success" aria-hidden />
                  <span>
                    {he.onboardingOwnerRoleConfirmed} {he.onboardingSoloLead}
                  </span>
                </p>
              ) : (
                <p className="flex items-start gap-2 text-body text-danger">
                  <CircleAlert className="mt-0.5 size-5 shrink-0" aria-hidden />
                  <span>{he.onboardingOwnerRoleMissing}</span>
                </p>
              )}
            </Card>
          ) : null}
          {isBeta && workspaceName ? <Alert tone="info" title={he.onboardingBetaTitle}>{he.onboardingBetaBody}</Alert> : null}
          {error ? <AuthAlert>{error}</AuthAlert> : null}
          <Button
            type="button"
            variant="primary"
            size="lg"
            className="w-full"
            disabled={!ownerConfirmed || loading}
            onClick={onEnter}
          >
            {he.enterWorkspace}
          </Button>
        </div>
      ) : profileDone ? (
        <AuthForm onSubmit={handleWorkspace}>
          <AuthField
            id="workspaceName"
            label={he.businessName}
            value={name}
            onChange={(ev) => setName(ev.target.value)}
            error={nameError}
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
              aria-invalid={typeError ? true : undefined}
              aria-describedby={typeError ? "onboarding-business-type-error" : undefined}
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
              <p id="onboarding-business-type-error" className="mt-2 flex items-start gap-1.5 text-caption text-danger" role="alert">
                <CircleAlert className="mt-px size-3.5 shrink-0" aria-hidden />
                <span>{typeError}</span>
              </p>
            ) : null}
          </fieldset>

          {onSaveLater || onBackToProfile ? (
            <>
              <fieldset className="flex flex-col" disabled={loading}>
                <legend className={legendClass}>{he.onboardingSpecialtiesLabel}</legend>
                <div className="flex flex-wrap gap-2">
                  {SPECIALTY_KEYS.map((key) => (
                    <AuthChoice
                      key={key}
                      kind="toggle"
                      inline
                      selected={specialties.includes(key)}
                      onClick={() => toggleSpecialty(key)}
                    >
                      {he.onboardingSpecialtiesOptions[key]}
                    </AuthChoice>
                  ))}
                </div>
              </fieldset>

              <fieldset className="flex flex-col" disabled={loading}>
                <legend className={legendClass}>{he.onboardingTeamSizeLabel}</legend>
                <div className="grid grid-cols-1 gap-2 min-[400px]:grid-cols-2">
                  {he.onboardingTeamSizeOptions.map((opt) => {
                    const active = teamSize === opt.id;
                    return (
                      <AuthChoice
                        key={opt.id}
                        kind="toggle"
                        selected={active}
                        onClick={() => setTeamSize(active ? "" : opt.id)}
                      >
                        {opt.label}
                      </AuthChoice>
                    );
                  })}
                </div>
                {teamSize === "1" ? (
                  <p className="mt-2 text-body-sm text-fg-muted">
                    מצוין — המערכת תפתח עבורכם זרימה מהירה ללקוחות, הצעות מחיר ועבודה עצמאית בשטח.
                  </p>
                ) : teamSize && teamSize !== "1" ? (
                  <p className="mt-2 text-body-sm text-fg-muted">
                    לאחר פתיחת הסביבה תוכלו לצרף טכנאים ואנשי משרד בהגדרות הצוות.
                  </p>
                ) : null}
              </fieldset>
            </>
          ) : null}

          <fieldset
            className="m-0 flex min-w-0 flex-col border-0 p-0"
            disabled={loading}
            data-testid="onboarding-catalog-choice"
          >
            <legend id="onboarding-catalog-choice-label" className={legendClass}>
              {he.onboardingCatalogChoiceLabel}
            </legend>
            <AuthChoiceGroup
              id="onboarding-catalog-choice"
              className="grid grid-cols-1 gap-3"
              aria-labelledby="onboarding-catalog-choice-label"
              aria-required
              aria-invalid={catalogError ? true : undefined}
              aria-describedby={
                catalogError
                  ? "onboarding-catalog-choice-error"
                  : "onboarding-catalog-choice-note"
              }
            >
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
              <p
                id="onboarding-catalog-choice-error"
                className="mt-2.5 flex items-start gap-1.5 text-caption text-danger"
                role="alert"
              >
                <CircleAlert className="mt-px size-3.5 shrink-0" aria-hidden />
                <span>{catalogError}</span>
              </p>
            ) : (
              <p id="onboarding-catalog-choice-note" className="mt-2.5 text-caption leading-relaxed text-fg-muted">
                {he.onboardingCatalogChoiceLaterNote}
              </p>
            )}
          </fieldset>

          {error ? <AuthAlert>{error}</AuthAlert> : null}
          <Button type="submit" variant="primary" size="lg" loading={loading} className="w-full">
            {he.profileContinue}
          </Button>
          {onBackToProfile || onSaveLater ? (
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              {onBackToProfile ? (
                <Button
                  type="button"
                  variant="secondary"
                  className="w-full sm:w-auto"
                  disabled={loading}
                  data-testid="onboarding-back-profile"
                  onClick={onBackToProfile}
                >
                  {he.onboardingBack}
                </Button>
              ) : null}
              {onSaveLater ? (
                <Button
                  type="button"
                  variant="ghost"
                  className="w-full sm:w-auto"
                  disabled={loading}
                  data-testid="onboarding-save-later"
                  onClick={() =>
                    void onSaveLater({
                      fullName: fullName.trim() || undefined,
                      name: name.trim() || undefined,
                      businessType,
                      specialties,
                      teamSize: teamSize || undefined,
                      catalogChoice: catalogChoice || undefined,
                    })
                  }
                >
                  {he.onboardingSaveLater}
                </Button>
              ) : null}
            </div>
          ) : null}
        </AuthForm>
      ) : (
        <AuthForm onSubmit={handleProfile}>
          <AuthField
            id="fullName"
            label={he.fullName}
            autoComplete="name"
            value={fullName}
            onChange={(ev) => setFullName(ev.target.value)}
            error={fullNameError}
            disabled={loading}
          />
          {error ? <AuthAlert>{error}</AuthAlert> : null}
          <Button type="submit" variant="primary" size="lg" loading={loading} className="w-full">
            {he.profileContinue}
          </Button>
          {onSaveLater ? (
            <Button
              type="button"
              variant="ghost"
              className="w-full"
              disabled={loading}
              data-testid="onboarding-save-later"
              onClick={() =>
                void onSaveLater({
                  fullName: fullName.trim() || undefined,
                })
              }
            >
              {he.onboardingSaveLater}
            </Button>
          ) : null}
        </AuthForm>
      )}
    </div>
  );
}
