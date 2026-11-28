import { Alert, Button, Spinner } from "@site-secure/ui";
import { ApiClientError, createApiClient } from "@site-secure/api-client";
import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { AuthLayout } from "../../components/AuthLayout";
import { authButtonLinkClass } from "../../components/auth/authButtonLink";
import { he } from "../../i18n/he";
import { roleLabel } from "../../lib/app-nav";
import { homeVariant } from "../../lib/home";
import { useSession } from "../../lib/session";

export const Route = createFileRoute("/invite/$token")({
  component: InviteAcceptPage,
});

function InviteAcceptPage() {
  const { token } = Route.useParams();
  const { loading, user, session, api, refresh, signOut } = useSession();
  const navigate = useNavigate();
  const invitePath = `/invite/${token}`;
  const publicApi = useMemo(() => {
    const fromEnv = ((import.meta.env.VITE_API_URL as string | undefined) ?? "").trim().replace(/\/$/, "");
    if (import.meta.env.DEV) {
      return createApiClient({ baseUrl: "", getAccessToken: async () => null, sameOriginProxy: true });
    }
    return createApiClient({
      baseUrl: fromEnv,
      getAccessToken: async () => null,
      sameOriginProxy: !fromEnv,
    });
  }, []);

  const publicPreview = useQuery({
    queryKey: ["invite-public-peek", token],
    enabled: Boolean(token) && !loading && !user,
    queryFn: () => publicApi.peekInvitationPublic(token),
    retry: false,
  });

  const preview = useQuery({
    queryKey: ["invite-peek", token],
    enabled: Boolean(user && session && !loading && token),
    queryFn: () => api.peekInvitation(token),
    retry: false,
  });

  const accept = useMutation({
    mutationFn: () => api.acceptInvitation(token),
    onSuccess: async () => {
      const hydrated = await refresh();
      const role = hydrated?.memberships[0]?.role_key;
      const variant = homeVariant(role);
      await navigate({ to: variant === "today" ? "/app/today" : "/app/dashboard" });
    },
  });

  const shell = useMemo(
    () => ({
      title: he.inviteTitle,
      kicker: he.inviteKicker,
      heading: he.inviteHeading,
      description: he.inviteDescription,
      variant: "login" as const,
    }),
    [],
  );

  if (loading) {
    return (
      <AuthLayout {...shell}>
        <InviteLoading />
      </AuthLayout>
    );
  }

  if (!user || !session) {
    const pub = publicPreview.data;
    const pubStatus = pub?.status ?? (publicPreview.isError ? "invalid" : null);
    return (
      <AuthLayout {...shell}>
        <div className="flex flex-col gap-6">
          {publicPreview.isLoading ? <InviteLoading /> : null}
          {pubStatus && pubStatus !== "valid" ? <Alert tone="danger">{inviteStatusMessage(pubStatus)}</Alert> : null}
          {pubStatus === "valid" ? (
            <InviteDetails workspace={pub?.workspace_name} roleKey={pub?.role_key} email={pub?.email} />
          ) : null}
          <p className="text-body text-fg">{he.inviteAuthRequired}</p>
          <div className="flex flex-col gap-3">
            <Link to="/login" search={{ next: invitePath }} className={authButtonLinkClass("primary")}>
              {he.loginTitle}
            </Link>
            <Link to="/register" search={{ next: invitePath }} className={authButtonLinkClass("secondary")}>
              {he.registerTitle}
            </Link>
          </div>
        </div>
      </AuthLayout>
    );
  }

  if (preview.isLoading) {
    return (
      <AuthLayout {...shell}>
        <InviteLoading />
      </AuthLayout>
    );
  }

  const status = preview.data?.status ?? (preview.isError ? "invalid" : "invalid");
  const errorMessage =
    accept.error instanceof ApiClientError
      ? inviteErrorMessage(accept.error.code)
      : accept.error
        ? he.inviteAcceptError
        : null;

  if (status === "wrong_account") {
    return (
      <AuthLayout {...shell}>
        <div className="flex flex-col gap-6">
          <Alert tone="warning" title={he.inviteWrongAccount}>
            {preview.data?.email ? (
              <bdi className="mb-1 inline-block max-w-full font-medium text-fg [overflow-wrap:anywhere]">
                {preview.data.email}
              </bdi>
            ) : null}
            <p>{he.inviteWrongAccountHint(session.email)}</p>
          </Alert>
          <Button type="button" variant="secondary" size="lg" className="w-full" onClick={() => void signOut()}>
            {he.signOut}
          </Button>
        </div>
      </AuthLayout>
    );
  }

  if (status !== "valid") {
    return (
      <AuthLayout {...shell}>
        <Alert tone="danger">{inviteStatusMessage(status)}</Alert>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout {...shell}>
      <div className="flex flex-col gap-6">
        <InviteDetails
          workspace={preview.data?.workspace_name}
          roleKey={preview.data?.role_key}
          email={preview.data?.email ?? session.email}
        />
        {errorMessage ? <Alert tone="danger">{errorMessage}</Alert> : null}
        <Button
          type="button"
          variant="primary"
          size="lg"
          className="w-full"
          loading={accept.isPending}
          onClick={() => accept.mutate()}
        >
          {he.inviteAcceptCta}
        </Button>
      </div>
    </AuthLayout>
  );
}

function InviteLoading() {
  return (
    <p className="flex items-center gap-2 text-body text-fg-muted" role="status">
      <Spinner size="sm" />
      {he.loading}
    </p>
  );
}

function InviteDetails({
  workspace,
  roleKey,
  email,
}: {
  workspace?: string | null;
  roleKey?: string | null;
  email?: string | null;
}) {
  return (
    <dl className="grid gap-4 rounded-[var(--radius-panel)] border border-border bg-bg-1 p-4 sm:p-5">
      <div className="flex flex-col gap-0.5">
        <dt className="text-body-sm text-fg-muted">{he.inviteWorkspace}</dt>
        <dd className="text-h4 text-fg">{workspace ?? "—"}</dd>
      </div>
      <div className="flex flex-col gap-0.5">
        <dt className="text-body-sm text-fg-muted">{he.role}</dt>
        <dd className="text-body font-medium text-fg">{roleLabel(roleKey ?? undefined)}</dd>
      </div>
      <div className="flex flex-col gap-0.5">
        <dt className="text-body-sm text-fg-muted">{he.email}</dt>
        <dd className="text-body font-medium text-fg">
          <bdi className="inline-block max-w-full [overflow-wrap:anywhere]">{email ?? "—"}</bdi>
        </dd>
      </div>
    </dl>
  );
}

function inviteStatusMessage(status: string): string {
  switch (status) {
    case "expired":
      return he.inviteExpired;
    case "already_accepted":
      return he.inviteAlreadyAccepted;
    case "revoked":
      return he.inviteRevoked;
    default:
      return he.inviteInvalid;
  }
}

function inviteErrorMessage(code: string): string {
  switch (code) {
    case "INVITE_EXPIRED":
      return he.inviteExpired;
    case "INVITE_REVOKED":
      return he.inviteRevoked;
    case "INVITE_ALREADY_ACCEPTED":
      return he.inviteAlreadyAccepted;
    case "INVITE_EMAIL_MISMATCH":
      return he.inviteWrongAccount;
    case "PLAN_LIMIT_REACHED":
      return he.inviteSeatLimit;
    case "ROLE_NOT_ALLOWED":
      return he.inviteRoleNotAllowed;
    case "SUBSCRIPTION_INVALID":
      return he.inviteSubscriptionInvalid;
    case "TENANT_INACTIVE":
      return he.inviteWorkspaceInactive;
    default:
      return he.inviteInvalid;
  }
}
