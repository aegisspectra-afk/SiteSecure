import { Link } from "@tanstack/react-router";
import {
  billingPublic,
  catalogPlansOrdered,
  formatIls,
  planDisplayBaseIls,
  planRegularBaseIls,
  type CatalogPlan,
} from "../../../../lib/public-pricing";
import { trackMarketingEvent } from "../../../../lib/marketing-analytics";
import { saveSignupIntent } from "../../../../lib/signup-intent";
import { MARKETING_ROUTES } from "./marketing-routes";

/* Home presentation only — prices, limits and highlights come from the catalog (packages/authz). */
const PLAN_COPY: Record<string, { subtitle: string; cta: string }> = {
  free: { subtitle: "להתחיל לנהל את העסק בצורה מסודרת.", cta: "התחילו בחינם" },
  pro: { subtitle: "לעסק קטן שרוצה לעבוד בצורה מקצועית.", cta: "התחילו עם Pro" },
  business: { subtitle: "לנהל צוות טכנאים, שיבוץ ושטח.", cta: "עברו ל-Business" },
  enterprise: { subtitle: "לארגונים גדולים ולדרישות מותאמות.", cta: "דברו איתנו" },
};

const RECOMMENDED = "pro";

function priceLine(plan: CatalogPlan): { price: string; caption: string; launch: boolean } {
  const display = planDisplayBaseIls(plan);
  if (plan.commercial?.custom_pricing || display == null) {
    return { price: "בהתאמה", caption: "תמחור מותאם לארגון", launch: false };
  }
  if (display === 0) return { price: formatIls(0), caption: "ללא עלות", launch: false };
  const regular = planRegularBaseIls(plan);
  const launch = billingPublic().pro_launch_active && regular != null && display < regular;
  return {
    price: formatIls(display),
    caption: launch ? `לחודש לפני מע״מ · מחיר השקה (רגיל ${formatIls(regular)})` : "לחודש לפני מע״מ",
    launch,
  };
}

export function HomePricingTeaser() {
  const plans = catalogPlansOrdered();
  const primaryPlans = plans.filter((p) => p.key !== "enterprise");
  const enterprisePlan = plans.find((p) => p.key === "enterprise");
  const vat = billingPublic().vat_note_he;

  return (
    <div className="mkt-hp-pricing">
      <div className="mkt-ip-cards-3 mkt-hp-plans" role="list">
        {primaryPlans.map((plan) => {
          const line = priceLine(plan);
          const copy = PLAN_COPY[plan.key];
          const recommended = plan.key === RECOMMENDED;
          return (
            <article
              key={plan.key}
              role="listitem"
              className={`mkt-hp-plan${recommended ? " is-recommended" : ""}`}
              aria-labelledby={`plan-${plan.key}`}
            >
              <div className="mkt-hp-plan-head">
                <h3 id={`plan-${plan.key}`} className="mkt-hp-plan-name">
                  {plan.label_he}
                </h3>
                {recommended ? <span className="mkt-hp-plan-badge">מומלץ</span> : null}
                {line.launch ? <span className="mkt-hp-plan-badge is-launch">מחיר השקה</span> : null}
              </div>
              <p className="mkt-hp-plan-price">
                <strong>{line.price}</strong>
                <span>{line.caption}</span>
              </p>
              <p className="mkt-hp-plan-sub">{copy?.subtitle ?? plan.commercial?.audience_he}</p>
              <ul className="mkt-hp-checks is-compact">
                {(plan.commercial?.highlights_he ?? []).slice(0, 4).map((h) => (
                  <li key={h}>{h}</li>
                ))}
              </ul>
              <Link
                to={MARKETING_ROUTES.register}
                search={{ plan: plan.key }}
                className={`mkt-btn ${recommended ? "mkt-btn-primary" : "mkt-btn-secondary"} mkt-hp-plan-cta`}
                onClick={() => {
                  saveSignupIntent({ plan_key: plan.key, source_path: "/" });
                  trackMarketingEvent("signup_start", { from: "home_pricing", plan: plan.key });
                }}
              >
                {copy?.cta ?? plan.commercial?.cta_he ?? "בחרו במסלול"}
              </Link>
            </article>
          );
        })}
      </div>

      {enterprisePlan ? (
        <aside className="mkt-hp-enterprise" aria-label="מסלול Enterprise">
          <div className="min-w-0">
            <h3 className="mkt-hp-plan-name">{enterprisePlan.label_he}</h3>
            <p className="mkt-hp-plan-sub">{PLAN_COPY.enterprise!.subtitle}</p>
            <p className="mkt-hp-enterprise-list">
              {(enterprisePlan.commercial?.highlights_he ?? []).slice(0, 4).join(" · ")}
            </p>
          </div>
          <Link
            to={MARKETING_ROUTES.contact}
            search={{ topic: "enterprise" }}
            className="mkt-btn mkt-btn-secondary shrink-0"
            onClick={() => {
              saveSignupIntent({ plan_key: enterprisePlan.key, source_path: "/" });
              trackMarketingEvent("demo_start", { from: "home_pricing", plan: enterprisePlan.key });
            }}
          >
            {PLAN_COPY.enterprise!.cta}
          </Link>
        </aside>
      ) : null}

      <div className="mkt-hp-pricing-foot">
        <p>{vat} ללא חיוב מקוון כרגע — מתחילים בחינם ומתאמים שדרוג מול הצוות רק כשצריך.</p>
        <Link
          to={MARKETING_ROUTES.pricing}
          className="mkt-hp-link"
          onClick={() => trackMarketingEvent("pricing_view", { from: "home_pricing" })}
        >
          להשוואה המלאה ולמחשבון המשתמשים
        </Link>
      </div>
    </div>
  );
}
