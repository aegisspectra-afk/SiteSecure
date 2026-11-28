import { createFileRoute } from "@tanstack/react-router";
import { MarketingShell } from "../../components/public/marketing/enterprise/MarketingShell";
import { SolutionsExplorer } from "../../components/public/marketing/enterprise/SolutionsExplorer";
import { usePublicSeo } from "../../lib/public-seo";

export const Route = createFileRoute("/solutions/")({
  component: SolutionsIndexPage,
});

const origin = typeof window !== "undefined" ? window.location.origin : "https://site-secure.com";

function SolutionsIndexPage() {
  usePublicSeo({
    title: "התאמה לסוג העסק — SITE SECURE",
    description: "טכנאים עצמאיים, חברות התקנה, חברות אבטחה וארגונים — כלים ומסלול לפי סוג העסק.",
    canonical: `${origin}/solutions`,
  });

  return (
    <MarketingShell>
      <section className="mkt-dark mkt-section">
        <div className="mkt-container">
          <h1 className="mkt-h1">התאמה לסוג העסק</h1>
          <p className="mkt-lede">בחרו סוג עסק כדי לראות אתגרים, כלים רלוונטיים ומסלול מתאים.</p>
        </div>
      </section>
      <section className="mkt-section">
        <div className="mkt-container">
          <SolutionsExplorer />
        </div>
      </section>
    </MarketingShell>
  );
}
