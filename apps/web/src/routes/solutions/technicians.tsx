import { createFileRoute } from "@tanstack/react-router";
import { MarketingShell } from "../../components/public/marketing/enterprise/MarketingShell";
import { SolutionsExplorer } from "../../components/public/marketing/enterprise/SolutionsExplorer";
import { usePublicSeo } from "../../lib/public-seo";

export const Route = createFileRoute("/solutions/technicians")({
  component: Page,
});

const origin = typeof window !== "undefined" ? window.location.origin : "https://site-secure.com";

function Page() {
  usePublicSeo({
    title: "לטכנאים עצמאיים — SITE SECURE",
    description: "הצעות מחיר, ביקור באתר ומסמך מסירה — לטכנאי עצמאי.",
    canonical: `${origin}/solutions/technicians`,
  });
  return (
    <MarketingShell>
      <section className="mkt-dark mkt-section">
        <div className="mkt-container">
          <h1 className="mkt-h1">לטכנאים עצמאיים</h1>
          <p className="mkt-lede">מהצעה ראשונה ועד מסמך מסירה — מסלול Free מתאים להתחלה.</p>
        </div>
      </section>
      <section className="mkt-section">
        <div className="mkt-container">
          <SolutionsExplorer initial="technicians" />
        </div>
      </section>
    </MarketingShell>
  );
}
