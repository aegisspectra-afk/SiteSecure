import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { HandoverDocument } from "../src/components/public/HandoverDocument";
import { publicPlatformMarketingHref } from "../src/components/public/PublicPlatformFooter";

describe("HandoverDocument branding", () => {
  it("renders installer brand, equipment table, checklist, signatures, legal page and SITE SECURE footer", () => {
    render(
      <HandoverDocument
        data={{
          company: {
            brand_name: "אלפא אבטחה",
            legal_name: "אלפא אבטחה בע״מ",
            business_number: "512345678",
            address: "רחוב הבדיקה 1",
            logo_url: "https://example.com/logo.png",
            brand_primary: "#0b6e4f",
            phone: "03-1234567",
            platform_branded: false,
          },
          number: "J-00042",
          status_label: "נחתם על ידי הלקוח",
          issued_at_display: "05.12.2026 | 01:57",
          customer_name: "לקוח בדיקה",
          site_name: "אתר ראשי",
          technician_name: "יוסי",
          completed_at_display: "05.12.2026 | 01:57",
          warranty: {
            number: "W-1",
            starts_on_display: "05.12.2026",
            ends_on_display: "05.12.2027",
            pending_period: false,
          },
          equipment: [{ name: "מצלמת כיפה", manufacturer: "Hikvision", model: "D1", qty: 4 }],
          checklist: [{ label: "בדיקת הקלטה", status: "done" }],
          signer_name: "דנה",
          signed_at_display: "05.12.2026 | 01:58",
          legal: {
            version: "1.0.0-draft",
            status: "pending_legal_review",
            approved: false,
            requires_legal_review: true,
            title_he: "הצהרות, תנאי מסירה והבהרות",
            page_label_he: "עמוד 2 — הצהרות ותנאים",
            disclaimer_he: "נוסח ראשוני לפיתוח בלבד — ממתין לאישור עורך דין",
            sections: [
              {
                id: "provider_identity",
                heading: "סעיף 1 – זהות נותן השירות",
                body: "נותן השירות הוא הגורם המבצע את העבודה.",
              },
              {
                id: "site_secure_role",
                heading: "סעיף 4 – תפקידה של SITE SECURE",
                body: "SITE SECURE היא פלטפורמה טכנולוגית.",
              },
            ],
          },
        }}
      />,
    );

    expect(screen.getAllByText("אלפא אבטחה").length).toBeGreaterThan(0);
    expect(screen.getByText("תעודת מסירה")).toBeTruthy();
    expect(screen.getByText("פרטי נותן השירות")).toBeTruthy();
    expect(screen.getByText("מצלמת כיפה")).toBeTruthy();
    expect(screen.getByText("בדיקת הקלטה")).toBeTruthy();
    expect(screen.getByText("עבר בהצלחה")).toBeTruthy();
    expect(screen.getByText("דנה")).toBeTruthy();
    expect(screen.getByTestId("handover-legal-page")).toBeTruthy();
    expect(screen.getByText("הצהרות, תנאי מסירה והבהרות")).toBeTruthy();
    expect(screen.getByText(/ממתין לאישור עורך דין/)).toBeTruthy();
    expect(screen.getByText("סעיף 4 – תפקידה של SITE SECURE")).toBeTruthy();
    const credit = screen.getByRole("link", { name: /נוצר ב-SITE SECURE/ });
    expect(credit.getAttribute("href")).toBe(publicPlatformMarketingHref("handover"));
    expect(credit.getAttribute("href")).toContain("utm_source=handover");
    expect(document.querySelector(".handover-doc")?.getAttribute("style")).toContain("#0b6e4f");
  });

  it("does not invent a technician name when missing", () => {
    render(
      <HandoverDocument
        data={{
          company: { brand_name: "SITE SECURE" },
          customer_name: "לקוח",
        }}
      />,
    );
    expect(screen.queryByText("לא ידוע")).toBeNull();
    expect(screen.getAllByText("לא צוין").length).toBeGreaterThan(0);
  });
});
