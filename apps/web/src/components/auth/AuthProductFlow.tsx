import { he } from "../../i18n/he";

const FLOW = [
  { key: "ליד", caption: he.authFlowLead },
  { key: "אתר", caption: he.authFlowSite },
  { key: "פרויקט", caption: he.authFlowProject },
  { key: "מערכת", caption: he.authFlowSystem },
  { key: "שירות", caption: he.authFlowService },
] as const;

/** Static product map: the work lifecycle, no fake workspace data and no motion competing with the form. */
export function AuthProductFlow() {
  return (
    <section aria-label={he.authProductFlowAria} className="auth-product-flow" dir="rtl">
      <p className="auth-product-flow-label">{he.authProductFlowLabel}</p>
      <ol className="auth-product-flow-list">
        {FLOW.map((step, index) => (
          <li key={step.key} className="auth-product-flow-item">
            <span className="auth-product-flow-node" aria-hidden />
            {index < FLOW.length - 1 ? <span className="auth-product-flow-connector" aria-hidden /> : null}
            <span className="auth-product-flow-copy">
              <span className="auth-product-flow-step">{step.key}</span>
              <span className="auth-product-flow-blurb">{step.caption}</span>
            </span>
          </li>
        ))}
      </ol>
      <p className="auth-product-flow-caption">{he.authHebrewSupport}</p>
    </section>
  );
}
