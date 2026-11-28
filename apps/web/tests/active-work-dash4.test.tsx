import { render, screen } from "@testing-library/react";
import type { DashboardItem } from "@site-secure/api-client";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import {
  ActiveWork,
  formatTodaySchedule,
  todayStatusTone,
} from "../src/components/dashboard/ActiveWork";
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
  }) => (
    <a
      href={params ? `${String(to)}?${new URLSearchParams(params).toString()}` : String(to)}
      className={className}
      data-params={params ? JSON.stringify(params) : undefined}
      {...Object.fromEntries(Object.entries(rest).filter(([key]) => key.startsWith("data-")))}
    >
      {children}
    </a>
  ),
  useNavigate: () => vi.fn(),
}));

const baseJob = (over: Partial<DashboardItem> = {}): DashboardItem => ({
  entity_type: "job",
  entity_id: "job-1",
  number: "J-00011",
  title_he: "התקנת מצלמות",
  customer_name: "לקוח אלפא",
  site_name: "אתר הרצל",
  scheduled_for: "2026-09-27T09:00:00+03:00",
  scheduled_end: "2026-09-27T11:00:00+03:00",
  status: "scheduled",
  severity: "next",
  actions: [],
  ...over,
});

describe("DASH-4 Today / ActiveWork queue", () => {
  it("renders dense rows with title, context, schedule, status, and open action", () => {
    render(<ActiveWork items={[baseJob({ status: "in_progress", severity: "now" })]} />);
    expect(screen.getByRole("heading", { name: he.todayTitle })).toBeInTheDocument();
    expect(screen.getByText(he.activeWorkCount(1))).toBeInTheDocument();
    expect(screen.getByText("התקנת מצלמות")).toBeInTheDocument();
    expect(screen.getByText(/לקוח אלפא/)).toBeInTheDocument();
    expect(screen.getByText(/אתר הרצל/)).toBeInTheDocument();
    expect(screen.getByText("J-00011")).toBeInTheDocument();
    expect(screen.getByText(he.jobStatuses.in_progress)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: he.dashViewToday })).toHaveAttribute("href", "/app/today");
    const open = screen.getByTestId("today-row");
    expect(open.tagName).toBe("A");
    expect(open).toHaveAttribute("data-interactive", "true");
    expect(open.getAttribute("href")).toContain("/app/jobs/$jobId");
    expect(open.getAttribute("data-params")).toContain("job-1");
    expect(open.textContent).toContain(he.openLinkedJob);
    expect(open).toHaveAttribute("data-tone", "active");
  });

  it("shows muted no-time state instead of inventing a schedule", () => {
    render(
      <ActiveWork
        items={[baseJob({ scheduled_for: null, scheduled_end: null, status: "scheduled" })]}
      />,
    );
    expect(screen.getByText(he.fieldNoSchedule)).toBeInTheDocument();
    expect(screen.queryByText(/\d{2}:\d{2}–\d{2}:\d{2}/)).not.toBeInTheDocument();
  });

  it("formats real start–end windows only when both exist", () => {
    expect(formatTodaySchedule(baseJob())).toMatch(/^\d{2}:\d{2}–\d{2}:\d{2}$/);
    expect(formatTodaySchedule(baseJob({ scheduled_end: null }))).toMatch(/^\d{2}:\d{2}$/);
    expect(formatTodaySchedule(baseJob({ scheduled_for: null, scheduled_end: null }))).toBeNull();
  });

  it("maps statuses to semantic tones without inventing lifecycle", () => {
    expect(todayStatusTone("scheduled", "next")).toBe("info");
    expect(todayStatusTone("in_progress", "now")).toBe("active");
    expect(todayStatusTone("completed", "info")).toBe("success");
    expect(todayStatusTone("blocked", "now")).toBe("warning");
  });

  it("does not render open CTA for non-job entities", () => {
    render(
      <ActiveWork
        items={[
          baseJob({
            entity_type: "lead",
            entity_id: "lead-1",
            number: "L-1",
            title_he: "לא עבודה",
          }),
        ]}
      />,
    );
    expect(screen.getByText("לא עבודה")).toBeInTheDocument();
    expect(screen.getByTestId("today-row")).toHaveAttribute("data-interactive", "false");
    expect(screen.getByTestId("today-row").tagName).not.toBe("A");
    expect(screen.queryByRole("link", { name: he.openLinkedJob })).not.toBeInTheDocument();
  });

  it("compact empty state is restrained with Today link", () => {
    render(<ActiveWork items={[]} compactEmpty />);
    expect(screen.getByText(he.todayRestDay)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: he.dashViewToday })).toHaveAttribute("href", "/app/today");
    expect(screen.getByTestId("dash-today")).toHaveAttribute("data-state", "empty");
  });

  it("keeps LTR isolation on times and IDs", () => {
    render(<ActiveWork items={[baseJob()]} />);
    expect(screen.getByTestId("today-row-time")).toHaveAttribute("dir", "ltr");
    expect(screen.getByTestId("today-row-number")).toHaveAttribute("dir", "ltr");
  });

  it("renders long customer/site/title stress fixtures without dropping open CTA", () => {
    render(
      <ActiveWork
        items={[
          baseJob({
            title_he:
              "התקנת מערכת אבטחה מקיפה למבנה מסחרי רב-קומתי עם דגש על היקף חיצוני",
            customer_name: "לקוח בדיקה ארוך לשם עיצוב",
            site_name: "אתר בדיקה — שדרות הרצל 42 תל אביב קומה 7 אגף מזרחי",
            status: "in_progress",
            severity: "now",
          }),
        ]}
      />,
    );
    expect(
      screen.getByText(/התקנת מערכת אבטחה מקיפה/),
    ).toBeInTheDocument();
    expect(screen.getByText(/לקוח בדיקה ארוך לשם עיצוב/)).toBeInTheDocument();
    expect(screen.getByText(/שדרות הרצל 42/)).toBeInTheDocument();
    expect(screen.getByTestId("today-row").textContent).toContain(he.openLinkedJob);
    expect(screen.getByTestId("dash-today")).toHaveAttribute("data-state", "list");
  });
});
