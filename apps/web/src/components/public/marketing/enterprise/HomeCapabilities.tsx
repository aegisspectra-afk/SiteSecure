import { Link } from "@tanstack/react-router";
import { Check } from "lucide-react";
import { HOME_CAPABILITIES, type HomeCapabilityKey } from "./marketing-content";
import { MARKETING_ROUTES } from "./marketing-routes";

/* Small fragments mirroring real screens (site file, quote summary, field checklist) — sample values. */
function Fragment({ k }: { k: HomeCapabilityKey }) {
  switch (k) {
    case "customers":
      return (
        <div className="mkt-hp-frag">
          <div className="mkt-hp-frag-head">
            <strong>הרצל 12, תל אביב</strong>
            <span className="mkt-hp-pill is-ok">פעיל</span>
          </div>
          <div className="mkt-hp-frag-stats">
            <span>
              <b>4</b> מצלמות
            </span>
            <span>
              <b>1</b> NVR
            </span>
            <span>
              <b>2</b> עבודות
            </span>
            <span>
              <b>1</b> קריאת שירות
            </span>
          </div>
        </div>
      );
    case "quotes":
      return (
        <dl className="mkt-hp-frag mkt-hp-frag-sum">
          <div>
            <dt>ציוד</dt>
            <dd>₪9,120</dd>
          </div>
          <div>
            <dt>התקנה ושירותים</dt>
            <dd>₪1,800</dd>
          </div>
          <div>
            <dt>מע״מ (18%)</dt>
            <dd>₪1,867.32</dd>
          </div>
          <div className="is-total">
            <dt>סה״כ לתשלום</dt>
            <dd>₪12,241.32</dd>
          </div>
        </dl>
      );
    case "jobs":
      return (
        <div className="mkt-hp-frag mkt-hp-frag-stages">
          <span>
            מתוכננת <b>3</b>
          </span>
          <span className="is-now">
            בביצוע <b>2</b>
          </span>
          <span>
            הושלמה <b>9</b>
          </span>
        </div>
      );
    case "techs":
      return (
        <ul className="mkt-hp-frag mkt-hp-frag-check">
          {[
            ["תשתית", true],
            ["ציוד", true],
            ["התקנה", false],
          ].map(([label, done]) => (
            <li key={String(label)} className={done ? "is-done" : undefined}>
              <span className="mkt-hp-frag-box">{done ? <Check className="size-3.5" /> : null}</span>
              {label}
            </li>
          ))}
        </ul>
      );
    case "service":
      return (
        <div className="mkt-hp-frag">
          <div className="mkt-hp-frag-head">
            <strong>#882 · מצלמה לא מקליטה</strong>
            <span className="mkt-hp-pill is-warn">דחופה</span>
          </div>
          <span className="mkt-hp-frag-sub">אתר רמת גן · אחריות בתוקף</span>
        </div>
      );
  }
}

export function HomeCapabilities() {
  return (
    <>
      <ul className="mkt-hp-caps">
        {HOME_CAPABILITIES.map((c) => (
          <li key={c.key} className={`mkt-hp-cap is-${c.key}`}>
            <div>
              <h3 className="mkt-hp-cap-title">
                {c.title}
                {c.plan ? <span className="mkt-hp-cap-plan">{c.plan}</span> : null}
              </h3>
              <p className="mkt-hp-cap-body">{c.body}</p>
            </div>
            <div aria-hidden className="mkt-hp-cap-frag">
              <Fragment k={c.key} />
            </div>
          </li>
        ))}
      </ul>
      <Link to={MARKETING_ROUTES.product} className="mkt-hp-link mt-6">
        לכל יכולות המערכת
      </Link>
    </>
  );
}
