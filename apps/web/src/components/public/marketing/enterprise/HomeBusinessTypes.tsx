import { Link } from "@tanstack/react-router";
import { trackMarketingEvent } from "../../../../lib/marketing-analytics";
import { HOME_BUSINESS_TYPES } from "./marketing-content";
import { useRovingTabs } from "./useRovingTabs";

const KEYS = HOME_BUSINESS_TYPES.map((b) => b.key);

export function HomeBusinessTypes() {
  const { active, setActive, tabProps, panelProps } = useRovingTabs(KEYS);
  const t = HOME_BUSINESS_TYPES.find((b) => b.key === active) ?? HOME_BUSINESS_TYPES[0]!;
  const track = () => trackMarketingEvent("cta_click", { cta: "home_business_type", solution: t.key });

  return (
    <div className="mkt-hp-biz">
      <div className="mkt-hp-seg" role="tablist" aria-label="סוג העסק">
        {HOME_BUSINESS_TYPES.map((b) => (
          <button key={b.key} {...tabProps(b.key)} className="mkt-hp-seg-btn" onClick={() => setActive(b.key)}>
            {b.tab}
          </button>
        ))}
      </div>

      <div {...panelProps} className="mkt-hp-biz-panel">
        <div className="min-w-0">
          <h3 className="mkt-hp-h3">{t.headline}</h3>
          <ul className="mkt-hp-tags" aria-label="כלים רלוונטיים">
            {t.tools.map((tool) => (
              <li key={tool}>{tool}</li>
            ))}
          </ul>
        </div>
        <div className="mkt-hp-biz-side">
          <p className="mkt-hp-biz-plan">
            מסלולים מומלצים
            <strong dir="ltr">{t.plans}</strong>
          </p>
          {t.cta.to === "#pricing" ? (
            <a href="#pricing" className="mkt-btn mkt-btn-primary" onClick={track}>
              {t.cta.label}
            </a>
          ) : t.cta.to === "/contact" ? (
            <Link to="/contact" search={{ topic: "sales" }} className="mkt-btn mkt-btn-primary" onClick={track}>
              {t.cta.label}
            </Link>
          ) : (
            <Link to="/register" className="mkt-btn mkt-btn-primary" onClick={track}>
              {t.cta.label}
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}
