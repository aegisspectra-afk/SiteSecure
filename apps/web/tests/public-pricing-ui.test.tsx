import { fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { HomePricingTeaser } from "../src/components/public/marketing/enterprise/HomePricingTeaser";
import { InteractivePricingExperience } from "../src/components/public/marketing/enterprise/InteractivePricingExperience";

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
}));

describe("pricing behavioral UX (P1-3)", () => {
  it("uses Rule of Three primary cards plus a separate Enterprise section without fake urgency", () => {
    const { container } = render(<InteractivePricingExperience />);
    expect(container.querySelectorAll(".mkt-ip-cards-3 > article")).toHaveLength(3);
    expect(screen.getByRole("complementary", { name: "מסלול Enterprise" })).toBeInTheDocument();
    expect(document.body.textContent).not.toContain("נעלו את מחיר ההשקה");
    expect(document.body.textContent).toContain("₪0");
    expect(document.body.textContent).toContain("₪99");
    expect(document.body.textContent).toContain("₪129");
    expect(document.body.textContent).toContain("₪349");
    expect(document.body.textContent).toContain("ללא חיוב מקוון כרגע");
  });

  it("defaults SeatCalculator to 0 extra seats", () => {
    render(<InteractivePricingExperience />);
    expect(screen.getByText(/נוספים \(0\)/)).toBeInTheDocument();
  });

  it("switches emphasized plan honestly by audience segment", () => {
    render(<InteractivePricingExperience />);
    expect(screen.getByText("מתאים לעסקים קטנים")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "חברה עם צוות טכנאים בשטח" }));
    expect(screen.getByText("מתאים לצוותי שטח")).toBeInTheDocument();
  });

  it("HomePricingTeaser renders 3 primary plans and separate Enterprise band", () => {
    const { container } = render(<HomePricingTeaser />);
    expect(container.querySelectorAll(".mkt-ip-cards-3 > article")).toHaveLength(3);
    expect(screen.getByRole("complementary", { name: "מסלול Enterprise" })).toBeInTheDocument();
    expect(document.body.textContent).not.toContain("נעלו את מחיר ההשקה");
  });
});
