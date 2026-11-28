import { useEffect, useState, type ReactNode } from "react";
import { useNavigate, useRouterState } from "@tanstack/react-router";
import { he } from "../i18n/he";
import {
  appNav,
  bottomNav,
  isMoreNavSelected,
  isWorkNavSelected,
  mobileMoreNav,
  mobileWorkNav,
} from "../lib/app-nav";
import { can, canAny } from "../lib/can";
import { useDocumentMeta } from "../lib/document-meta";
import { displayWorkspaceName } from "../lib/quotes";
import { activeMembership } from "../lib/active-membership";
import { useOnlineStatus } from "../lib/use-online-status";
import { useSession } from "../lib/session";
import { workspaceSystemChecks } from "../lib/workspace-header";
import { CommandPalette, useCommandPaletteHotkey } from "./CommandPalette";
import { AppBottomNav } from "./AppBottomNav";
import { FeedbackCenter } from "./FeedbackCenter";
import { MobileMoreSheet } from "./MobileMoreSheet";
import { MobileWorkSheet } from "./MobileWorkSheet";
import { SidebarAccount, SidebarBrand, SidebarNav } from "./AppSidebar";
import { NotificationBell } from "./NotificationBell";
import { UserAccountMenu } from "./UserAccountMenu";
import { WorkspaceSwitcher } from "./WorkspaceSwitcher";
import { WorkspaceSystemStatus } from "./WorkspaceSystemStatus";
import { Search } from "lucide-react";

const COLLAPSE_KEY = "site-secure-sidebar-collapsed";

function readCollapsed(): boolean {
  try {
    return localStorage.getItem(COLLAPSE_KEY) === "1";
  } catch {
    return false;
  }
}

export function AppShell({ children }: { children: ReactNode }) {
  const { session, user, error, signOut, workspaceSwitching } = useSession();
  const navigate = useNavigate();
  const membership = activeMembership(session);
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const [moreOpen, setMoreOpen] = useState(false);
  const [workOpen, setWorkOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const features = membership?.features ?? [];
  const permissions = membership?.permissions ?? null;
  const roleKey = membership?.role_key;
  const isDemo = Boolean(membership?.is_demo);
  const navOpts = { isDemo };
  const groups = appNav(roleKey, features, permissions, navOpts);
  const tabs = bottomNav(roleKey, features, permissions);
  const workItems = mobileWorkNav(roleKey, features, permissions);
  const moreGroups = mobileMoreNav(roleKey, features, permissions, navOpts);
  const displayName = session?.profile?.full_name?.trim() || session?.email || he.brand;
  const workspaceActive = membership?.workspace_status === "active";
  const online = useOnlineStatus();
  const checks = workspaceSystemChecks({
    workspaceStatus: membership?.workspace_status,
    hasSession: Boolean(session),
    sessionError: error,
    online,
    authenticated: Boolean(user),
  });
  const account = {
    displayName,
    email: session?.email,
    roleKey,
    planKey: membership?.plan_key,
    canSettings: canAny(roleKey, ["workspace.edit", "settings.view"], features, permissions),
    canSecurity: canAny(roleKey, ["settings.general", "workspace.edit"], features, permissions),
    canUsers: can(roleKey, "users.view", features, permissions),
    onSettings: () => void navigate({ to: "/app/settings" }),
    onSecurity: () => void navigate({ to: "/app/settings/security" }),
    onUsers: () => void navigate({ to: "/app/settings/users" }),
    onSignOut: () => void signOut(),
    onAdmin: () => void navigate({ to: "/admin" }),
    isBeta: Boolean(membership?.is_beta),
    recognitionBadges: session?.profile?.recognition_badges ?? [],
    isPlatformAdmin: Boolean(session?.is_platform_admin),
  };
  const workspaceLabel = displayWorkspaceName(membership?.workspace_name) || he.brand;
  useDocumentMeta({
    title: `${workspaceLabel} — ${he.homeTitle}`,
    robots: "noindex, nofollow",
  });

  useEffect(() => {
    setCollapsed(readCollapsed());
  }, []);

  useEffect(() => {
    function onSidebarCollapse(event: Event) {
      const detail = (event as CustomEvent<{ collapsed?: boolean }>).detail;
      if (typeof detail?.collapsed !== "boolean") return;
      setCollapsed(detail.collapsed);
      try {
        localStorage.setItem(COLLAPSE_KEY, detail.collapsed ? "1" : "0");
      } catch {
        /* ignore */
      }
    }
    window.addEventListener("site-secure:sidebar-collapse", onSidebarCollapse);
    return () => window.removeEventListener("site-secure:sidebar-collapse", onSidebarCollapse);
  }, []);

  useEffect(() => {
    const onQuoteWorkspace = /^\/app\/quotes\/[^/]+/.test(pathname);
    if (!onQuoteWorkspace) return;
    setCollapsed(true);
  }, [pathname]);

  useEffect(() => {
    setMoreOpen(false);
    setWorkOpen(false);
    setCommandOpen(false);
  }, [pathname]);

  useCommandPaletteHotkey(() => setCommandOpen(true));

  useEffect(() => {
    const onOpen = () => setCommandOpen(true);
    window.addEventListener("site-secure:open-command-palette", onOpen);
    return () => window.removeEventListener("site-secure:open-command-palette", onOpen);
  }, []);

  // SSP, FLEET, and leftover Workforce bookmarks are not Site Secure CRM.
  const isSspProduct = pathname.startsWith("/app/ssp");
  const isFleetProduct = pathname.startsWith("/app/fleet");
  const isWorkforceProduct = pathname.startsWith("/app/workforce");
  if (isSspProduct || isWorkforceProduct) {
    return (
      <div
        className="min-h-dvh bg-bg"
        data-testid="product-shell"
        data-product={isWorkforceProduct ? "workforce" : "ssp"}
      >
        {workspaceSwitching ? (
          <div className="flex min-h-[40vh] items-center justify-center text-sm text-fg-muted" role="status">
            {he.workspaceSwitching}
          </div>
        ) : (
          children
        )}
        <FeedbackCenter />
      </div>
    );
  }
  if (isFleetProduct) {
    return (
      <div className="flex min-h-dvh flex-col bg-bg" data-testid="product-shell" data-product="fleet">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3 lg:px-6">
          <div className="min-w-0">
            <p className="text-xs font-medium uppercase tracking-wide text-fg-muted">Aegis Platform · {he.fleetTitle}</p>
            <p className="truncate text-sm font-semibold text-fg">{workspaceLabel}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              className="rounded-[var(--radius-control)] border border-border bg-bg-1 px-3 py-2 text-sm text-fg-muted hover:bg-bg-subtle hover:text-fg"
              onClick={() => void navigate({ to: "/platform" })}
            >
              {he.platformHomeTitle}
            </button>
            <WorkspaceSwitcher collapsed={false} />
            <UserAccountMenu {...account} />
          </div>
        </header>
        <main id="main" className="flex-1">
          {workspaceSwitching ? (
            <div className="flex min-h-[40vh] items-center justify-center text-sm text-fg-muted" role="status">
              {he.workspaceSwitching}
            </div>
          ) : (
            children
          )}
        </main>
        <FeedbackCenter />
      </div>
    );
  }

  const toggleCollapse = () => {
    setCollapsed((value) => {
      const next = !value;
      try {
        localStorage.setItem(COLLAPSE_KEY, next ? "1" : "0");
      } catch {
        /* ignore */
      }
      return next;
    });
  };

  const brand = (
    <SidebarBrand
      workspaceName={workspaceLabel}
      planKey={membership?.plan_key}
      workspaceActive={workspaceActive}
      collapsed={collapsed}
      onToggleCollapse={toggleCollapse}
    />
  );

  return (
    <div className={`ops-shell flex min-h-dvh${collapsed ? " is-sidebar-collapsed" : ""}`}>
      <a href="#main" className="skip-link">
        דלגו לתוכן
      </a>
      <aside className="ops-sidebar" aria-label={he.navDesktop} data-collapsed={collapsed ? "true" : "false"}>
        {brand}
        <div className={collapsed ? "px-1 pb-2" : "px-3 pb-2"}>
          <WorkspaceSwitcher collapsed={collapsed} />
        </div>
        <div className="ops-sidebar-scroll">
          <SidebarNav groups={groups} pathname={pathname} collapsed={collapsed} />
        </div>
        <SidebarAccount {...account} collapsed={collapsed} />
      </aside>
      <div className="ops-content flex min-w-0 flex-1 flex-col">
        <header className="ops-topbar lg:px-6">
          <div className="min-w-0">
            <p className="ops-topbar-title">{workspaceLabel}</p>
            {!workspaceActive ? (
              <p className="ops-topbar-meta">{he.workspaceInactive}</p>
            ) : null}
          </div>
          <div className="flex shrink-0 items-center gap-1 sm:gap-2">
            <button
              type="button"
              className="inline-flex min-h-[var(--tap-target)] min-w-[var(--tap-target)] items-center justify-center gap-2 rounded-[var(--radius-control)] border border-border bg-bg-1 px-3 text-body-sm text-fg-muted transition-colors duration-[var(--duration-fast)] hover:bg-[color-mix(in_srgb,var(--color-fg)_6%,transparent)] hover:text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
              onClick={() => setCommandOpen(true)}
              aria-label={he.commandOpenSearch}
            >
              <Search className="size-4" aria-hidden />
              <span className="hidden sm:inline">{he.commandOpenSearch}</span>
              <kbd className="ltr-meta hidden rounded-[var(--radius-sm)] border border-border px-1.5 text-caption text-fg-subtle md:inline">
                Ctrl K
              </kbd>
            </button>
            <NotificationBell />
            <WorkspaceSystemStatus checks={checks} />
            <div className="lg:hidden">
              <UserAccountMenu {...account} />
            </div>
          </div>
        </header>
        <main id="main" className="ops-main flex-1 p-4 lg:p-6">
          {isDemo ? (
            <div
              className="mx-auto mb-4 max-w-[90rem] rounded-[var(--radius-control)] border border-[color-mix(in_srgb,var(--color-warning)_30%,transparent)] bg-warning-subtle px-3 py-2 text-body-sm text-fg"
              role="status"
              data-testid="demo-env-banner"
            >
              {he.demoEnvBanner}
            </div>
          ) : null}
          {workspaceSwitching ? (
            <div
              className="flex min-h-[40vh] items-center justify-center text-body text-fg-muted"
              role="status"
              aria-live="polite"
            >
              {he.workspaceSwitching}
            </div>
          ) : (
            children
          )}
        </main>
      </div>
      <CommandPalette open={commandOpen} onClose={() => setCommandOpen(false)} />
      <FeedbackCenter />
      <AppBottomNav
        items={tabs}
        pathname={pathname}
        moreOpen={moreOpen}
        workOpen={workOpen}
        workActive={isWorkNavSelected(pathname, workItems)}
        moreActive={isMoreNavSelected(pathname, moreGroups, workItems)}
        onMore={() => {
          setWorkOpen(false);
          setMoreOpen(true);
        }}
        onWork={() => {
          setMoreOpen(false);
          setWorkOpen(true);
        }}
      />
      <MobileWorkSheet open={workOpen} onClose={() => setWorkOpen(false)} pathname={pathname} items={workItems} />
      <MobileMoreSheet
        open={moreOpen}
        onClose={() => setMoreOpen(false)}
        pathname={pathname}
        roleKey={roleKey}
        features={features}
        permissions={permissions}
        workspaceName={workspaceLabel}
        planKey={membership?.plan_key}
        workspaceActive={workspaceActive}
        displayName={displayName}
        email={session?.email}
        canSettings={account.canSettings}
        isBeta={Boolean(membership?.is_beta)}
        isPlatformAdmin={Boolean(session?.is_platform_admin)}
        onSettings={account.onSettings}
        onAdmin={() => void navigate({ to: "/admin" })}
        onSignOut={account.onSignOut}
      />
    </div>
  );
}
