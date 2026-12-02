import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { OpsDashboard } from "../src/components/dashboard/OpsDashboard";
import { he } from "../src/i18n/he";

vi.mock("@tanstack/react-router", () => ({
  Link: ({
    to,
    children,
    className,
    params,
    ...rest
  }: {
    to: string;
    children: ReactNode;
    className?: string;
    params?: Record<string, string>;
    [key: string]: unknown;
  }) => {
    let href = typeof to === "string" ? to : "#";
    if (params) {
      for (const [key, value] of Object.entries(params)) href = href.replace(`$${key}`, value);
    }
    return (
      <a href={href} className={className} {...Object.fromEntries(Object.entries(rest).filter(([k]) => k.startsWith("data-")))}>
        {children}
      </a>
    );
  },
  useNavigate: () => vi.fn(),
}));

vi.mock("../src/lib/session", () => ({
  useSession: () => ({
    api: {},
    session: { memberships: [{ workspace_id: "ws", role_key: "owner", features: ["quotes", "crm", "jobs"] }] },
  }),
}));

vi.mock("../src/components/quotes/quote-creation/NewQuoteDialog", () => ({
  NewQuoteDialog: () => null,
}));

const emptySummary = {
  quotes_draft: 0,
  quotes_sent: 0,
  quotes_viewed: 0,
  quotes_approved: 0,
  quotes_rejected: 0,
  quotes_open: 0,
  quotes_open_value: 0,
  quotes_approved_value: 0,
  jobs_open: 0,
  jobs_overdue: 0,
  jobs_unassigned: 0,
};

const emptyDash = {
  home_variant: "ops" as const,
  generated_at: new Date().toISOString(),
  attention: [],
  today: { label_he: "היום", items: [] },
  unscheduled: { label_he: "ללא מועד", items: [] },
  activity: [],
  summary: emptySummary,
  recent_quotes: [],
  business_chart: null,
  ops_board: null,
};

const maturedSummary = {
  ...emptySummary,
  quotes_sent: 2,
  quotes_open: 2,
  quotes_open_value: 1200,
};

describe("dashboard UX upgrade", () => {
  it("keeps Attention Center calm empty state when nothing needs attention", () => {
    render(
      <OpsDashboard
        data={{ ...emptyDash, summary: maturedSummary }}
        roleKey="owner"
        features={["quotes", "jobs", "crm"]}
        customerCount={2}
        countsReady
        displayName="איליה"
      />,
    );
    expect(screen.getByTestId("dash-attention")).toHaveAttribute("data-state", "calm");
    expect(screen.getByText(he.commandQuietBody)).toBeInTheDocument();
    expect(screen.getByText(he.commandQuiet)).toBeInTheDocument();
    expect(screen.getByText(he.dashboardStatusLead)).toBeInTheDocument();
  });

  it("shows Recent Activity empty state instead of omitting the panel", () => {
    render(
      <OpsDashboard
        data={{ ...emptyDash, summary: maturedSummary }}
        roleKey="owner"
        features={["quotes", "jobs", "crm"]}
        customerCount={2}
        countsReady
      />,
    );
    expect(screen.getByTestId("dash-activity")).toHaveAttribute("data-state", "empty");
    expect(screen.getByText(he.activityEmptyTitleDash)).toBeInTheDocument();
  });

  it("renders unscheduled work from real dashboard payload", () => {
    render(
      <OpsDashboard
        data={{
          ...emptyDash,
          summary: maturedSummary,
          unscheduled: {
            label_he: "ללא מועד",
            items: [
              {
                entity_type: "job",
                entity_id: "job-1",
                number: "J-9",
                title_he: "התקנה ממתינה",
                customer_name: "לקוח",
                site_name: "אתר",
                scheduled_for: null,
                scheduled_end: null,
                status: "scheduled",
                severity: "later",
                actions: [],
              },
            ],
          },
        }}
        roleKey="owner"
        features={["quotes", "jobs", "crm"]}
        customerCount={2}
        countsReady
      />,
    );
    expect(screen.getByTestId("dash-unscheduled")).toBeInTheDocument();
    expect(screen.getByText("התקנה ממתינה")).toBeInTheDocument();
  });

  it("does not fabricate revenue labels on the command surface", () => {
    render(
      <OpsDashboard
        data={{ ...emptyDash, summary: maturedSummary }}
        roleKey="owner"
        features={["quotes", "jobs", "crm"]}
        customerCount={2}
        countsReady
      />,
    );
    expect(screen.queryByText(/revenue/i)).not.toBeInTheDocument();
    expect(screen.queryByText("NPS")).not.toBeInTheDocument();
  });
});
