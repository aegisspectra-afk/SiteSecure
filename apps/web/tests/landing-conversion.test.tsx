import { fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { EnterpriseHome } from "../src/components/public/marketing/enterprise/EnterpriseHome";

vi.mock("@tanstack/react-router", () => ({
  Link: ({
    to,
    children,
    className,
    onClick,
  }: {
    to: string;
    children: ReactNode;
    className?: string;
    onClick?: () => void;
  }) => (
    <a href={to} className={className} onClick={onClick}>
      {children}
    </a>
  ),
  useRouterState: () => "/",
}));

describe("home page (v3)", () => {
  it("renders the hero with primary/secondary CTAs and trust line", () => {
    render(<EnterpriseHome />);
    expect(screen.getByRole("heading", { level: 1, name: "מנהל את העסק. לא את הבלאגן." })).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: "התחילו בחינם" })[0]).toHaveAttribute("href", "/register");
    expect(screen.getByRole("link", { name: "ראו את המערכת בפעולה" })).toHaveAttribute("href", "#product");
    expect(screen.getByText("ללא כרטיס אשראי")).toBeInTheDocument();
    expect(screen.getByRole("img", { name: /תצוגת דוגמה של לוח הבקרה/ })).toBeInTheDocument();
  });

  it("shows the before/after comparison and the five workflow stages once", () => {
    render(<EnterpriseHome />);
    expect(screen.getByRole("heading", { name: "לפני SITE SECURE" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "עם SITE SECURE" })).toBeInTheDocument();
    for (const stage of ["מקבלים פנייה", "פותחים תיק עבודה", "מתכננים ומציעים", "מבצעים בשטח", "מוסרים וממשיכים"]) {
      expect(screen.getAllByRole("heading", { level: 3, name: stage })).toHaveLength(1);
    }
  });

  it("product showcase tabs switch panels by click and by RTL arrow keys", () => {
    render(<EnterpriseHome />);
    const tablist = screen.getByRole("tablist", { name: "תחומי המערכת" });
    const tabs = within(tablist).getAllByRole("tab");
    expect(tabs.map((t) => t.textContent)).toEqual([
      "לידים ופניות",
      "לקוחות",
      "פרויקטים",
      "התקנות",
      "קריאות שירות",
      "הצעות מחיר",
      "טכנאים",
    ]);
    const quotes = within(tablist).getByRole("tab", { name: "הצעות מחיר" });
    expect(quotes).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("img", { name: /בונה הצעות מחיר/ })).toHaveAttribute(
      "src",
      "/landing-v2/02-quote-review-desktop.webp",
    );

    fireEvent.click(within(tablist).getByRole("tab", { name: "לידים ופניות" }));
    expect(screen.getByRole("heading", { name: "כל פנייה נכנסת למעקב" })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "רשימת לידים לדוגמה" })).toBeInTheDocument();

    const leads = within(tablist).getByRole("tab", { name: "לידים ופניות" });
    fireEvent.keyDown(leads, { key: "ArrowLeft" });
    const customers = within(tablist).getByRole("tab", { name: "לקוחות" });
    expect(customers).toHaveAttribute("aria-selected", "true");
    expect(customers).toHaveFocus();
    expect(customers).toHaveAttribute("tabindex", "0");
    expect(leads).toHaveAttribute("tabindex", "-1");

    fireEvent.keyDown(customers, { key: "End" });
    expect(within(tablist).getByRole("tab", { name: "טכנאים" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByText("במסלול Business ומעלה")).toBeInTheDocument();
  });

  it("business type tabs swap headline and CTA", () => {
    render(<EnterpriseHome />);
    const tablist = screen.getByRole("tablist", { name: "סוג העסק" });
    expect(screen.getByRole("heading", { name: "כל מה שצריך כדי להפסיק לנהל את העסק מהוואטסאפ." })).toBeInTheDocument();

    fireEvent.click(within(tablist).getByRole("tab", { name: "חברת התקנות" }));
    expect(screen.getByRole("link", { name: "ראו את המסלולים" })).toHaveAttribute("href", "#pricing");

    fireEvent.click(within(tablist).getByRole("tab", { name: "חברה עם צוות" }));
    expect(screen.getByRole("heading", { name: "ניהול תפעולי מסודר עם תהליכים והרשאות." })).toBeInTheDocument();
  });

  it("pricing keeps catalog prices, one recommended plan, and the full-comparison link", () => {
    render(<EnterpriseHome />);
    const pricing = document.getElementById("pricing")!;
    const scoped = within(pricing);
    expect(scoped.getByRole("link", { name: "התחילו עם Pro" })).toHaveAttribute("href", "/register");
    expect(scoped.getByRole("link", { name: "עברו ל-Business" })).toHaveAttribute("href", "/register");
    expect(scoped.getByRole("link", { name: "דברו איתנו" })).toHaveAttribute("href", "/contact");
    expect(scoped.getAllByText("מומלץ")).toHaveLength(1);
    expect(pricing.textContent).toContain("₪0");
    expect(pricing.textContent).toContain("₪99");
    expect(pricing.textContent).toContain("₪129");
    expect(pricing.textContent).toContain("₪349");
    expect(scoped.getByRole("link", { name: "להשוואה המלאה ולמחשבון המשתמשים" })).toHaveAttribute("href", "/pricing");
  });

  it("FAQ uses native accordions and makes no backup claim", () => {
    render(<EnterpriseHome />);
    const faq = document.getElementById("faq")!;
    expect(faq.querySelectorAll("details")).toHaveLength(6);
    expect(within(faq).getByText("איך מפסיקים שימוש?")).toBeInTheDocument();
    expect(within(faq).getByRole("link", { name: "למדיניות הביטול" })).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/גיבוי/);
  });

  it("final CTA offers free signup and a demo", () => {
    render(<EnterpriseHome />);
    expect(screen.getByRole("link", { name: "פתחו סביבת עבודה בחינם" })).toHaveAttribute("href", "/register");
    expect(screen.getAllByRole("link", { name: "תיאום הדגמה" })[0]).toHaveAttribute("href", "/contact");
    expect(screen.getByText("ללא כרטיס אשראי · ללא התחייבות")).toBeInTheDocument();
  });
});
