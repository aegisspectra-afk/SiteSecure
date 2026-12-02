import { ApiClientError } from "@site-secure/api-client";
import { planLabel } from "@site-secure/authz";
import { Navigate, createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { AuthLayout } from "../components/AuthLayout";
import { AuthFooter, AuthHydrateError, AuthLaunchScreen, onboardingSteps } from "../components/auth";
import { OnboardingForm, type BusinessType, type CatalogChoice } from "../components/OnboardingForm";
import { OnboardingSoloSetup } from "../components/OnboardingSoloSetup";
import { SmartBusinessOnboarding } from "../components/SmartBusinessOnboarding";
import { toBrandingNumberType } from "../lib/onboarding-business";
import { he } from "../i18n/he";
import {
  afterAuthPath,
  guestEntryPath,
  isIncompleteOwnerWorkspace,
  onboardingEnterPath,
} from "../lib/auth-routes";
import { clearSoloOnboarding, readSoloOnboarding } from "../lib/onboarding-solo";
import { peekPublicCctvDraft, restorePublicCctvDraftIfEmpty } from "../lib/public-cctv-draft";
import {
  clearSignupIntent,
  normalizePlanIntentKey,
  resolveSignupIntent,
} from "../lib/signup-intent";
import { markOnboardingFlowStarted, trackActivationMilestone } from "../lib/marketing-analytics";
import { useSession } from "../lib/session";

export const Route = createFileRoute("/onboarding")({
  component: OnboardingPage,
});

function createWorkspaceAttemptKey(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `ws-onboard-${crypto.randomUUID()}`;
  }
  return `ws-onboard-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function OnboardingPage() {
  const { loading, user, session, api, error: sessionError, refresh, signOut } = useSession();
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);
  const [saveLaterFeedback, setSaveLaterFeedback] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [created, setCreated] = useState(false);
  const [createdName, setCreatedName] = useState<string | null>(null);
  const [createdIsBeta, setCreatedIsBeta] = useState(false);
  const [ownerConfirmed, setOwnerConfirmed] = useState(false);
  const [editingProfile, setEditingProfile] = useState(false);
  const [editingWorkspaceDetails, setEditingWorkspaceDetails] = useState(false);
  const [entering, setEntering] = useState(false);
  const [setupStep, setSetupStep] = useState<"personalize" | "start_working">("personalize");
  const [wizardStep, setWizardStep] = useState<"identity" | "operations" | "start">("identity");
  const [createdWorkspaceId, setCreatedWorkspaceId] = useState<string | null>(null);
  const email = user?.email ?? session?.email ?? null;
  const syncedIntentRef = useRef<string | null>(null);
  const syncedMetaNameRef = useRef(false);
  const restoredCctvRef = useRef(false);
  const idempotencyKeyRef = useRef<string | null>(null);

  const activeMembership = session?.memberships[0] ?? null;
  const draft = session?.profile?.onboarding_draft ?? null;
  const incompleteOwnerWs = isIncompleteOwnerWorkspace(activeMembership ?? undefined);

  const metaFullName =
    typeof user?.user_metadata?.full_name === "string" ? user.user_metadata.full_name.trim() : "";

  const resolvedIntent = useMemo(
    () =>
      resolveSignupIntent({
        userMetadata: (user?.user_metadata as Record<string, unknown> | undefined) ?? null,
        allowEnterprise: false,
      }),
    [user?.user_metadata],
  );

  const intendedPlanKey =
    normalizePlanIntentKey(
      draft?.intended_plan_key ??
        activeMembership?.onboarding_metadata?.intended_plan_key ??
        resolvedIntent?.plan_key,
    ) ?? null;
  const intendedExtraSeats =
    draft?.intended_extra_seats ??
    activeMembership?.onboarding_metadata?.intended_extra_seats ??
    resolvedIntent?.extra_seats ??
    0;

  if (!idempotencyKeyRef.current) {
    idempotencyKeyRef.current = draft?.idempotency_key || createWorkspaceAttemptKey();
  }

  // Restore CCTV draft across email-verification tabs or mobile-desktop handoffs.
  useEffect(() => {
    if (restoredCctvRef.current) return;
    const candidate =
      user?.user_metadata?.cctv_draft ??
      draft?.preferences?.cctv_draft ??
      activeMembership?.onboarding_metadata?.preferences?.cctv_draft;
    if (candidate) {
      restorePublicCctvDraftIfEmpty(candidate);
      restoredCctvRef.current = true;
    }
  }, [activeMembership?.onboarding_metadata, draft?.preferences, user?.user_metadata]);

  // If the user already supplied full_name during /register (saved in Supabase user_metadata),
  // auto-sync it onto /me so onboarding never asks for their name twice after verification.
  useEffect(() => {
    if (!user || !session || syncedMetaNameRef.current) return;
    if (session.profile?.full_name || metaFullName.length < 2) return;
    syncedMetaNameRef.current = true;
    void api
      .patchMe({ full_name: metaFullName, locale: "he" })
      .then(() => refresh())
      .catch(() => {
        // Soft sync only: profile step remains editable if offline.
        syncedMetaNameRef.current = false;
      });
  }, [api, metaFullName, refresh, session, user]);

  useEffect(() => {
    const workspaceId = activeMembership?.workspace_id;
    if (!workspaceId || created) return;
    const shouldResume =
      incompleteOwnerWs || Boolean(readSoloOnboarding(workspaceId));
    if (!shouldResume) return;
    setCreatedWorkspaceId(workspaceId);
    setCreatedName(activeMembership?.workspace_name ?? null);
    setCreatedIsBeta(Boolean(activeMembership?.is_beta));
    setOwnerConfirmed(activeMembership?.role_key === "owner");
    setCreated(true);
  }, [activeMembership, created, incompleteOwnerWs]);

  useEffect(() => {
    if (!user) return;
    markOnboardingFlowStarted();
    trackActivationMilestone(activeMembership?.workspace_id ?? null, "onboarding_started", {
      plan_key: intendedPlanKey ?? "free",
    });
  }, [activeMembership?.workspace_id, intendedPlanKey, user]);

  useEffect(() => {
    if (!user || !session) return;
    const liveCctv = peekPublicCctvDraft();
    const needsPlanSync =
      Boolean(intendedPlanKey) &&
      (draft?.intended_plan_key !== intendedPlanKey ||
        (draft?.intended_extra_seats ?? 0) !== intendedExtraSeats);
    const needsCctvSync = Boolean(liveCctv) && !draft?.preferences?.cctv_draft;
    if (!needsPlanSync && !needsCctvSync) return;
    const sig = `${intendedPlanKey ?? ""}:${intendedExtraSeats}:${needsCctvSync ? "cctv" : ""}`;
    if (syncedIntentRef.current === sig) return;
    syncedIntentRef.current = sig;
    void api
      .patchOnboardingDraft({
        ...(intendedPlanKey ? { intended_plan_key: intendedPlanKey, intended_extra_seats: intendedExtraSeats } : {}),
        ...(needsCctvSync ? { preferences: { ...(draft?.preferences ?? {}), cctv_draft: liveCctv } } : {}),
        idempotency_key: idempotencyKeyRef.current ?? undefined,
      })
      .catch(() => {
        // Allow retry on next effect cycle; never claim this background sync succeeded.
        syncedIntentRef.current = null;
      });
  }, [
    api,
    draft?.intended_extra_seats,
    draft?.intended_plan_key,
    draft?.preferences,
    intendedExtraSeats,
    intendedPlanKey,
    session,
    user,
  ]);

  const accountFooter = (
    <AuthFooter
      prompt={he.onboardingWrongAccount}
      action={
        <button type="button" className="auth-link auth-link-tap" onClick={() => void signOut()}>
          {he.signOut}
        </button>
      }
    />
  );

  if (loading) {
    return (
      <AuthLaunchScreen
        phase={session?.has_workspace ? "workspace" : "session"}
        workspaceName={activeMembership?.workspace_name}
      />
    );
  }
  if (!user) return <Navigate to={guestEntryPath()} />;
  if (sessionError && !session) {
    return (
      <AuthLayout
        title={he.onboardingTitle}
        kicker={he.onboardingKicker}
        heading={he.onboardingTitle}
        footer={accountFooter}
        showTrust={false}
        steps={onboardingSteps("profile")}
      >
        {email ? (
          <p className="text-body-sm text-fg-muted">
            {he.onboardingAccount}{" "}
            <bdi className="inline-block max-w-full font-medium text-fg [overflow-wrap:anywhere]">{email}</bdi>
          </p>
        ) : null}
        <AuthHydrateError error={sessionError} onRetry={() => void refresh()} />
      </AuthLayout>
    );
  }

  // Existing / legacy completed workspace or invited non-owner: Site Secure home — never trap in onboarding.
  if (
    session?.has_workspace &&
    !created &&
    !entering &&
    !incompleteOwnerWs &&
    !readSoloOnboarding(activeMembership?.workspace_id)
  ) {
    return <Navigate to={afterAuthPath(true)} />;
  }

  if (entering) {
    return (
      <AuthLaunchScreen
        phase="workspace"
        workspaceName={createdName ?? activeMembership?.workspace_name}
      />
    );
  }

  const effectiveFullName = session?.profile?.full_name || draft?.full_name || metaFullName;
  const profileDone = Boolean(effectiveFullName.trim().length >= 2) && !editingProfile && draft?.step !== "profile";
  const setupWorkspaceId = createdWorkspaceId ?? (incompleteOwnerWs ? activeMembership?.workspace_id : null) ?? null;
  const inSetupPhase =
    Boolean(setupWorkspaceId && ownerConfirmed && created) &&
    !editingWorkspaceDetails &&
    !editingProfile;

  const stepKey = inSetupPhase
    ? setupStep
    : profileDone
      ? wizardStep
      : "profile";
  const heading = inSetupPhase
    ? setupStep === "start_working"
      ? he.onboardingStepStartWorking
      : he.onboardingStepPersonalize
    : created
      ? he.onboardingReadyTitle
      : !profileDone
        ? he.onboardingProfileHeading
        : wizardStep === "start"
          ? "מתחילים לעבוד"
          : wizardStep === "operations"
            ? "התאמת סביבת העבודה"
            : he.onboardingWorkspaceHeading;

  const intendedPlanNotice =
    intendedPlanKey && intendedPlanKey !== "free"
      ? he.onboardingIntendedPlanBadge(planLabel(intendedPlanKey), intendedExtraSeats)
      : null;

  async function enterSiteSecure(nextDest?: string) {
    setEntering(true);
    if (nextDest && nextDest.startsWith("/app/quotes/")) {
      const quoteId = nextDest.slice("/app/quotes/".length);
      if (quoteId) {
        await navigate({ to: "/app/quotes/$quoteId", params: { quoteId } });
        return;
      }
    }
    await navigate({
      to: (nextDest || onboardingEnterPath()) as "/app" | "/app/leads" | "/app/customers" | "/app/quotes",
    });
  }

  return (
    <AuthLayout
      title={he.onboardingTitle}
      kicker={he.onboardingKicker}
      heading={heading}
      description={
        inSetupPhase
          ? he.onboardingSetupLead
          : created
            ? he.onboardingReadyBody
            : profileDone
              ? he.onboardingWorkspaceLead
              : undefined
      }
      steps={onboardingSteps(stepKey)}
      footer={accountFooter}
      showTrust={false}
    >
      {inSetupPhase && setupWorkspaceId ? (
        <OnboardingSoloSetup
          api={api}
          workspaceId={setupWorkspaceId}
          workspaceName={createdName ?? activeMembership?.workspace_name}
          initialMetadata={activeMembership?.onboarding_metadata ?? null}
          initialDraft={draft}
          onStepChange={setSetupStep}
          onProgressPersisted={() => void refresh()}
          onBackToWorkspace={() => {
            setEditingWorkspaceDetails(true);
            void api
              .patchOnboardingDraft({ step: "workspace" })
              .catch((err) => {
                setError(err instanceof Error ? err.message : he.onboardingDraftSaveFailed);
              });
          }}
          onComplete={async (nextDest) => {
            trackActivationMilestone(setupWorkspaceId ?? createdWorkspaceId ?? null, "onboarding_completed", {
              plan_key: intendedPlanKey ?? activeMembership?.plan_key ?? "free",
            });
            clearSignupIntent();
            clearSoloOnboarding();
            await refresh();
            await enterSiteSecure(nextDest);
          }}
        />
      ) : profileDone && !(created && !editingWorkspaceDetails) ? (
        <SmartBusinessOnboarding
          email={email}
          initialWorkspaceName={createdName || draft?.workspace_name || ""}
          initialBusinessType={(draft?.business_type as BusinessType | undefined) || ""}
          initialSpecialties={
            activeMembership?.onboarding_metadata?.specialties ?? draft?.specialties ?? []
          }
          initialTeamSize={String(
            activeMembership?.onboarding_metadata?.team_size ?? draft?.team_size ?? "",
          )}
          initialCatalogChoice={
            (activeMembership?.onboarding_metadata?.catalog_choice as CatalogChoice | undefined) ||
            (draft?.catalog_choice as CatalogChoice | undefined) ||
            ""
          }
          initialIntendedPlanKey={intendedPlanKey ?? ""}
          initialOperations={
            (
              draft?.preferences?.smart_onboarding as
                | { operations?: Record<string, unknown> }
                | undefined
            )?.operations ??
            (
              activeMembership?.onboarding_metadata?.preferences?.smart_onboarding as
                | { operations?: Record<string, unknown> }
                | undefined
            )?.operations ??
            null
          }
          initialStartFocus={
            (
              (
                draft?.preferences?.smart_onboarding as
                  | { start_focus?: string[] }
                  | undefined
              )?.start_focus ??
              (
                activeMembership?.onboarding_metadata?.preferences?.smart_onboarding as
                  | { start_focus?: string[] }
                  | undefined
              )?.start_focus ??
              []
            ).filter((id): id is string => typeof id === "string")
          }
          intendedPlanNotice={intendedPlanNotice}
          saveLaterFeedback={saveLaterFeedback}
          loading={submitting}
          error={error}
          onWizardStepChange={setWizardStep}
          onBackToProfile={() => {
            setEditingProfile(true);
            setSaveLaterFeedback(null);
            void api.patchOnboardingDraft({ step: "profile" }).catch((err) => {
              setError(err instanceof Error ? err.message : he.onboardingDraftSaveFailed);
            });
          }}
          onSaveLater={async (draftInput) => {
            setSubmitting(true);
            setError(null);
            setSaveLaterFeedback(null);
            try {
              await api.patchOnboardingDraft({
                step: "workspace",
                workspace_name: draftInput.name,
                business_type: draftInput.businessType || undefined,
                specialties: draftInput.specialties,
                team_size: draftInput.teamSize,
                catalog_choice: draftInput.catalogChoice || undefined,
                intended_plan_key: draftInput.intendedPlanKey || intendedPlanKey || undefined,
                intended_extra_seats: intendedExtraSeats,
                idempotency_key: idempotencyKeyRef.current ?? undefined,
                preferences: draftInput.answers
                  ? {
                      smart_onboarding: {
                        ...draftInput.answers,
                        start_focus: draftInput.startFocus ?? [],
                      },
                    }
                  : undefined,
              });
              setSaveLaterFeedback(he.onboardingSaveLaterSaved);
            } catch (err) {
              setSaveLaterFeedback(null);
              setError(err instanceof Error ? err.message : he.onboardingDraftSaveFailed);
            } finally {
              setSubmitting(false);
            }
          }}
          onCreateWorkspace={async (payload) => {
            if (submitting) return;
            const {
              name,
              businessType,
              specialties,
              teamSize,
              catalogChoice,
              intendedPlanKey: chosenPlan,
              startFocus,
              accentColor,
              includeVatDefault,
              workFocus,
              answers,
              recommendationReasons,
            } = payload;
            setSubmitting(true);
            setError(null);
            setSaveLaterFeedback(null);
            const planForMeta = chosenPlan || intendedPlanKey || "free";
            const vatPercent = includeVatDefault ? 18 : 0;
            const smartOnboardingPayload = {
              ...answers,
              start_focus: startFocus ?? [],
            };
            const prefs = {
              smart_onboarding: smartOnboardingPayload,
              accent_color: accentColor,
              show_vat: includeVatDefault,
              work_focus: workFocus,
              catalog_choice: catalogChoice,
              ui_step: "completed",
            };
            const smartMeta = {
              // Wire step must be API-allowlisted; UI completion is preferences.ui_step.
              step: "first_quote" as const,
              catalog_choice: catalogChoice,
              ...(specialties?.length ? { specialties } : {}),
              ...(teamSize ? { team_size: teamSize } : {}),
              intended_plan_key: planForMeta,
              recommendation: {
                plan_key: planForMeta,
                reasons_he: recommendationReasons,
              },
              business_identity: {
                legal_name: answers.identity.legalName || undefined,
                registration_type: answers.identity.registrationType || undefined,
                registration_number: answers.identity.registrationNumber || undefined,
                owner_name: answers.identity.ownerName || undefined,
                phone: answers.identity.phone || undefined,
                email: answers.identity.email || undefined,
                city: answers.identity.city || undefined,
                address: answers.identity.address || undefined,
                website: answers.identity.website || undefined,
              },
              operations: answers.operations,
              needs: answers.needs,
              goals: answers.goals,
              start_focus: startFocus ?? [],
              preferences: prefs,
            };

            async function applyBranding(workspaceId: string) {
              const branding: Record<string, unknown> = {
                companyName: name,
                brandAccent: accentColor,
                accentColor,
              };
              if (answers.identity.legalName) branding.legalName = answers.identity.legalName;
              if (answers.identity.registrationNumber) {
                branding.businessNumber = answers.identity.registrationNumber;
                branding.businessNumberType = toBrandingNumberType(
                  answers.identity.registrationType,
                );
              }
              if (answers.identity.phone) branding.phone = answers.identity.phone;
              if (answers.identity.email) branding.email = answers.identity.email;
              if (answers.identity.address || answers.identity.city) {
                branding.address = [answers.identity.address, answers.identity.city]
                  .filter(Boolean)
                  .join(", ");
              }
              if (answers.identity.website) {
                const site = answers.identity.website.trim();
                branding.website =
                  site.startsWith("http://") || site.startsWith("https://")
                    ? site
                    : `https://${site}`;
              }
              await api.patchWorkspaceSettings(workspaceId, {
                branding,
                quotes: { show_vat: includeVatDefault },
              });
            }

            async function completeAndEnter(workspaceId: string, workspaceName: string) {
              await api.completeWorkspaceOnboarding(workspaceId, {
                name: workspaceName,
                business_type: businessType,
                vat_percent: vatPercent,
                timezone: "Asia/Jerusalem",
                specialties,
                team_size: teamSize,
                // SoloSetup first-customer / first-quote are optional; skip so Dashboard is reachable.
                skipped_steps: ["first_customer", "first_quote"],
                preferences: prefs,
              });
              trackActivationMilestone(workspaceId, "onboarding_completed", {
                plan_key: planForMeta,
              });
              clearSignupIntent();
              clearSoloOnboarding();
              setCreatedName(workspaceName);
              setCreatedWorkspaceId(workspaceId);
              setEditingWorkspaceDetails(false);
              // Enter launch screen BEFORE created/ownerConfirmed so SoloSetup never mounts.
              setEntering(true);
              await refresh();
              await enterSiteSecure();
            }

            try {
              if (setupWorkspaceId) {
                const updated = await api.patchWorkspaceOnboarding(setupWorkspaceId, {
                  name,
                  business_type: businessType,
                  specialties,
                  team_size: teamSize,
                  step: "first_quote",
                  preferences: prefs,
                });
                try {
                  await api.patchWorkspace(updated.id, {
                    timezone: "Asia/Jerusalem",
                    vat_percent: vatPercent,
                    business_type: businessType,
                  });
                } catch {
                  /* vat/tz may already be set */
                }
                try {
                  await applyBranding(updated.id);
                } catch {
                  /* branding can be completed in settings */
                }
                try {
                  await api.patchOnboardingDraft({
                    step: "first_quote",
                    workspace_id: updated.id,
                    workspace_name: updated.name ?? name,
                    business_type: businessType,
                    specialties,
                    team_size: teamSize,
                    catalog_choice: catalogChoice,
                    intended_plan_key: planForMeta,
                    preferences: prefs,
                  });
                } catch (draftErr) {
                  setError(
                    draftErr instanceof Error ? draftErr.message : he.onboardingDraftSavePartial,
                  );
                }
                setCreatedIsBeta(Boolean(activeMembership?.is_beta));
                await completeAndEnter(updated.id, updated.name ?? name);
                return;
              }

              const idemKey = idempotencyKeyRef.current ?? createWorkspaceAttemptKey();
              idempotencyKeyRef.current = idemKey;
              const liveCctv = peekPublicCctvDraft();
              const seedStarter = catalogChoice === "with_catalog";
              const ws = await api.createWorkspace(
                {
                  name,
                  business_type: businessType,
                  onboarding: true,
                  intended_plan_key: planForMeta,
                  intended_extra_seats: intendedExtraSeats,
                  seed_starter_catalog: seedStarter,
                  onboarding_metadata: {
                    ...smartMeta,
                    ...(liveCctv
                      ? {
                          preferences: {
                            ...prefs,
                            cctv_draft: liveCctv,
                          },
                        }
                      : { preferences: prefs }),
                  },
                },
                { idempotencyKey: idemKey },
              );
              setCreatedIsBeta(Boolean(ws.is_beta));
              trackActivationMilestone(ws.id, "workspace_created", {
                plan_key: planForMeta,
                extra_seats: intendedExtraSeats,
              });
              try {
                await api.patchWorkspace(ws.id, {
                  timezone: "Asia/Jerusalem",
                  vat_percent: vatPercent,
                  business_type: businessType,
                });
              } catch {
                /* defaults optional before complete */
              }
              try {
                await applyBranding(ws.id);
              } catch {
                /* branding can be completed in settings */
              }
              try {
                await api.patchOnboardingDraft({
                  step: "first_quote",
                  workspace_id: ws.id,
                  workspace_name: ws.name ?? name,
                  business_type: businessType,
                  specialties,
                  team_size: teamSize,
                  catalog_choice: catalogChoice,
                  intended_plan_key: planForMeta,
                  intended_extra_seats: intendedExtraSeats,
                  idempotency_key: idemKey,
                  preferences: prefs,
                });
              } catch (draftErr) {
                setError(
                  draftErr instanceof Error ? draftErr.message : he.onboardingDraftSavePartial,
                );
              }
              const hydrated = await refresh();
              const role = hydrated?.memberships[0]?.role_key;
              if (role !== "owner") {
                setOwnerConfirmed(false);
                setCreated(true);
                setCreatedName(ws.name ?? name);
                setCreatedWorkspaceId(ws.id);
                setError(he.onboardingOwnerRoleMissing);
                return;
              }
              await completeAndEnter(ws.id, ws.name ?? name);
              return;
            } catch (err) {
              const hydrated = await refresh();
              const m = hydrated?.memberships[0];
              if (hydrated?.has_workspace && m?.role_key === "owner") {
                setCreatedName(m.workspace_name || name);
                setCreatedWorkspaceId(m.workspace_id);
                setCreatedIsBeta(Boolean(m.is_beta));
                setEditingWorkspaceDetails(false);
                // Prefer completing into Dashboard when create partially succeeded.
                try {
                  await completeAndEnter(m.workspace_id, m.workspace_name || name);
                  return;
                } catch {
                  setOwnerConfirmed(true);
                  setCreated(true);
                  const code = err instanceof ApiClientError ? err.code : "";
                  setError(
                    code === "WORKSPACE_PRODUCT_DEFAULTS_FAILED" ||
                      code === "PRODUCT_DEFAULTS_UNAVAILABLE"
                      ? he.onboardingWorkspaceCreatedDefaultsFailed
                      : he.onboardingWorkspaceCreatedPartial,
                  );
                  return;
                }
              }
              setCreated(false);
              setOwnerConfirmed(false);
              setError(err instanceof Error ? err.message : he.sessionError);
            } finally {
              setSubmitting(false);
            }
          }}
        />
      ) : (
        <OnboardingForm
          email={email}
          profileDone={profileDone}
          created={created && !editingWorkspaceDetails}
          workspaceName={createdName ?? activeMembership?.workspace_name}
          isBeta={createdIsBeta || Boolean(activeMembership?.is_beta)}
          ownerConfirmed={ownerConfirmed}
          initialFullName={effectiveFullName}
          initialWorkspaceName={createdName || draft?.workspace_name || ""}
          intendedPlanNotice={intendedPlanNotice}
          saveLaterFeedback={saveLaterFeedback}
          loading={submitting}
          error={error}
          onSaveProfile={async (fullName) => {
            setSubmitting(true);
            setError(null);
            setSaveLaterFeedback(null);
            try {
              await api.patchMe({ full_name: fullName, locale: "he" });
              await api.patchOnboardingDraft({
                step: "workspace",
                full_name: fullName,
                intended_plan_key: intendedPlanKey ?? undefined,
                intended_extra_seats: intendedExtraSeats,
                idempotency_key: idempotencyKeyRef.current ?? undefined,
              });
              setEditingProfile(false);
              await refresh();
            } catch (err) {
              setError(err instanceof Error ? err.message : he.onboardingDraftSaveFailed);
            } finally {
              setSubmitting(false);
            }
          }}
          onCreateWorkspace={async () => {
            /* workspace create handled by SmartBusinessOnboarding */
          }}
          onEnter={() => {
            void enterSiteSecure();
          }}
        />
      )}
    </AuthLayout>
  );
}
