import { Alert, Button, Spinner } from "@site-secure/ui";
import { ApiClientError } from "@site-secure/api-client";
import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery } from "@tanstack/react-query";
import { AuthLayout } from "../../../components/AuthLayout";
import { authButtonLinkClass } from "../../../components/auth/authButtonLink";
import { he } from "../../../i18n/he";
import { useSession } from "../../../lib/session";

export const Route = createFileRoute("/portal/invite/$token")({
  component: PortalInvitePage,
});

function PortalInvitePage() {
  const { token } = Route.useParams();
  const { loading, user, api, signOut } = useSession();
  const navigate = useNavigate();
  const invitePath = `/portal/invite/${token}`;

  const preview = useQuery({
    queryKey: ["portal-invite", token],
    enabled: Boolean(user && !loading && token),
    queryFn: () => api.peekPortalInvite(token),
    retry: false,
  });

  const accept = useMutation({
    mutationFn: () => api.acceptPortalInvite(token),
    onSuccess: async () => {
      await navigate({ to: "/portal" });
    },
  });

  const shell = {
    title: he.portalInviteTitle,
    kicker: "SITE SECURE",
    heading: he.portalInviteHeading,
    description: he.portalInviteDescription,
    variant: "login" as const,
  };

  if (loading) {
    return (
      <AuthLayout {...shell}>
        <PortalInviteLoading />
      </AuthLayout>
    );
  }

  if (!user) {
    return (
      <AuthLayout {...shell}>
        <div className="flex flex-col gap-6">
          <p className="text-body text-fg">{he.portalInviteAuthRequired}</p>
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

  const status = preview.data?.status;
  const error =
    accept.error instanceof ApiClientError
      ? accept.error.message
      : status === "wrong_account"
        ? he.portalInviteWrongAccount
        : status && status !== "valid"
          ? he.portalInviteTitle
          : null;

  return (
    <AuthLayout {...shell}>
      <div className="flex flex-col gap-6">
        {preview.isLoading ? <PortalInviteLoading /> : null}
        {preview.data?.customer_name || preview.data?.workspace_name ? (
          <div className="flex flex-col gap-1 rounded-[var(--radius-panel)] border border-border bg-bg-1 p-4 sm:p-5">
            {preview.data?.customer_name ? <p className="text-h4 text-fg">{preview.data.customer_name}</p> : null}
            {preview.data?.workspace_name ? <p className="text-body text-fg-muted">{preview.data.workspace_name}</p> : null}
          </div>
        ) : null}
        {error ? <Alert tone="danger">{error}</Alert> : null}
        {status === "wrong_account" ? (
          <Button type="button" variant="secondary" size="lg" className="w-full" onClick={() => void signOut()}>
            {he.portalSignOut}
          </Button>
        ) : (
          <Button
            type="button"
            size="lg"
            className="w-full"
            loading={accept.isPending}
            disabled={status !== "valid"}
            onClick={() => accept.mutate()}
          >
            {he.portalInviteAccept}
          </Button>
        )}
      </div>
    </AuthLayout>
  );
}

function PortalInviteLoading() {
  return (
    <p className="flex items-center gap-2 text-body text-fg-muted" role="status">
      <Spinner size="sm" />
      {he.loading}
    </p>
  );
}
