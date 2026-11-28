import { Link } from "@tanstack/react-router";
import { Check, ChevronDown, Minus } from "lucide-react";
import { useEffect, useState } from "react";
import { submitBetaSignup } from "../../../../lib/public-marketing-api";
import { trackMarketingEvent } from "../../../../lib/marketing-analytics";
import { siteSecureOrgJsonLd, usePublicSeo } from "../../../../lib/public-seo";
import { LandingCctvHeroCalc } from "../LandingCctvHeroCalc";
import { HomeBusinessTypes } from "./HomeBusinessTypes";
import { HomeCapabilities } from "./HomeCapabilities";
import { HomeHeroPreview } from "./HomeHeroPreview";
import { HomeHowItWorks } from "./HomeHowItWorks";
import { HomePricingTeaser } from "./HomePricingTeaser";
import { HomeProductShowcase } from "./HomeProductShowcase";
import { HomeSecurity } from "./HomeSecurity";
import { MarketingShell } from "./MarketingShell";
import { HOME_AFTER, HOME_BEFORE, HOME_FAQ } from "./marketing-content";

const origin = typeof window !== "undefined" ? window.location.origin : "https://site-secure.com";

const HERO_TRUST = ["ללא כרטיס אשראי", "בעברית", "מותאמת למשרד ולשטח"] as const;

export function EnterpriseHome() {
  const [calcReady, setCalcReady] = useState(false);

  usePublicSeo({
    title: "SITE SECURE — ניהול חברות התקנה ומערכות אבטחה",
    description:
      "מערכת לניהול לקוחות, הצעות מחיר, פרויקטים, התקנות וקריאות שירות — לחברות התקנה, טכנאים ומערכות אבטחה בעברית.",
    canonical: `${origin}/`,
    jsonLd: siteSecureOrgJsonLd(origin),
  });

  useEffect(() => {
    const paint = document.getElementById("ss-marketing-paint");
    if (paint?.isConnected && !paint.hidden) {
      paint.hidden = true;
      paint.replaceChildren();
    }
    const t = window.setTimeout(() => setCalcReady(true), 200);
    return () => window.clearTimeout(t);
  }, []);

  return (
    <MarketingShell>
      <section className="mkt-dark mkt-hp-hero" id="hero">
        <div className="mkt-container mkt-hp-hero-grid">
          <div className="mkt-hp-hero-copy">
            <h1 className="mkt-h1 mkt-hp-h1">מנהל את העסק. לא את הבלאגן.</h1>
            <p className="mkt-hp-hero-lede">
              כל הלקוחות, הצעות המחיר, ההתקנות וקריאות השירות שלך — במערכת אחת שנבנתה לעסקי מערכות אבטחה
              ותקשורת.
            </p>
            <div className="mkt-hp-ctas">
              <Link
                to="/register"
                className="mkt-btn mkt-btn-primary mkt-hp-cta-lg"
                onClick={() => trackMarketingEvent("cta_click", { cta: "hero_start_free" })}
              >
                התחילו בחינם
              </Link>
              <a
                href="#product"
                className="mkt-btn mkt-btn-secondary mkt-hp-cta-lg"
                onClick={() => trackMarketingEvent("cta_click", { cta: "hero_product" })}
              >
                ראו את המערכת בפעולה
              </a>
            </div>
            <ul className="mkt-hp-hero-trust" aria-label="פרטים">
              {HERO_TRUST.map((t) => (
                <li key={t}>
                  <Check className="size-4 shrink-0" aria-hidden />
                  {t}
                </li>
              ))}
            </ul>
          </div>
          <HomeHeroPreview />
        </div>
      </section>

      <section className="mkt-section mkt-reveal" id="problem">
        <div className="mkt-container">
          <header className="mkt-hp-head">
            <h2 className="mkt-h2">העסק גדל. הבלאגן לא חייב לגדול איתו.</h2>
            <p className="mkt-lede">
              כשלקוחות, הצעות, תמונות, עבודות וטכנאים מתנהלים בכלים שונים — קשה לדעת מה קורה בכל עבודה.
            </p>
          </header>
          <div className="mkt-hp-ba">
            <div className="mkt-hp-ba-col is-before">
              <h3 className="mkt-hp-ba-title">לפני SITE SECURE</h3>
              <ul>
                {HOME_BEFORE.map((line) => (
                  <li key={line}>
                    <Minus className="size-4 shrink-0" aria-hidden />
                    {line}
                  </li>
                ))}
              </ul>
            </div>
            <div className="mkt-hp-ba-col is-after">
              <h3 className="mkt-hp-ba-title">עם SITE SECURE</h3>
              <ul>
                {HOME_AFTER.map((line) => (
                  <li key={line}>
                    <Check className="size-4 shrink-0" aria-hidden />
                    {line}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </section>

      <section className="mkt-section mkt-reveal bg-[var(--mkt-white)]" id="product">
        <div className="mkt-container">
          <header className="mkt-hp-head">
            <h2 className="mkt-h2">כל העבודה שלך. בתוך מערכת אחת.</h2>
            <p className="mkt-lede">
              מלקוחות ואתרים ועד הצעות מחיר, התקנות וקריאות שירות — רואים את כל התהליך במקום אחד.
            </p>
          </header>
          <HomeProductShowcase />
        </div>
      </section>

      <section className="mkt-section mkt-reveal" id="how">
        <div className="mkt-container">
          <header className="mkt-hp-head">
            <h2 className="mkt-h2">מפנייה ועד מסירה. בלי לאבד את הרצף.</h2>
            <p className="mkt-lede">כל שלב בעבודה מחובר לשלב הבא — כך שהמידע לא נעלם בין המשרד לשטח.</p>
          </header>
          <HomeHowItWorks />
        </div>
      </section>

      <section className="mkt-section mkt-reveal bg-[var(--mkt-white)]" id="capabilities">
        <div className="mkt-container">
          <header className="mkt-hp-head">
            <h2 className="mkt-h2">הכלים שהעסק שלך צריך כדי לעבוד מסודר.</h2>
            <p className="mkt-lede">
              לא עוד מערכת כללית שצריך להתאים לעסק. כלים שנבנו סביב העבודה של טכנאי וחברות מערכות אבטחה.
            </p>
          </header>
          <HomeCapabilities />
        </div>
      </section>

      <section className="mkt-section mkt-reveal" id="solutions">
        <div className="mkt-container">
          <header className="mkt-hp-head">
            <h2 className="mkt-h2">נבנתה לעסקים שעובדים בתחום.</h2>
            <p className="mkt-lede">
              בין אם אתה עובד לבד ובין אם אתה מנהל צוות — SITE SECURE מתאימה את סביבת העבודה לגודל העסק.
            </p>
          </header>
          <HomeBusinessTypes />
        </div>
      </section>

      <section className="mkt-section mkt-reveal bg-[var(--mkt-white)]" id="tools">
        <div className="mkt-container mkt-hp-tools">
          <div>
            <h2 className="mkt-h2">מתכננים מערכת מצלמות? התחילו עם הנתונים.</h2>
            <p className="mkt-lede">העריכו את נפח האחסון הנדרש לפי מספר מצלמות, רזולוציה וימי שמירה.</p>
            <ul className="mkt-hp-checks mt-6">
              <li>נפח אחסון משוער</li>
              <li>גודל דיסק מומלץ</li>
              <li>מספר ערוצי NVR נדרש</li>
            </ul>
            <Link
              to="/tools/cctv-storage"
              className="mkt-btn mkt-btn-secondary mkt-hp-tools-cta"
              onClick={() => trackMarketingEvent("cta_click", { cta: "tools_full_page" })}
            >
              פתחו את מחשבון האחסון
            </Link>
          </div>
          <div className="mkt-hp-calc">
            {calcReady ? <LandingCctvHeroCalc /> : <div className="mkt-hp-calc-placeholder" aria-hidden />}
          </div>
        </div>
      </section>

      <section className="mkt-section mkt-reveal" id="pricing">
        <div className="mkt-container">
          <header className="mkt-hp-head">
            <h2 className="mkt-h2">תמחור ברור. מתחילים בחינם.</h2>
            <p className="mkt-lede">מתחילים עם עבודה אמיתית, בודקים את המערכת ומתקדמים רק כשהעסק צריך יותר.</p>
          </header>
          <HomePricingTeaser />
        </div>
      </section>

      <section className="mkt-dark mkt-section mkt-reveal" id="security">
        <div className="mkt-container">
          <header className="mkt-hp-head">
            <h2 className="mkt-h2">המידע העסקי שלך נשאר מסודר ומוגן.</h2>
          </header>
          <HomeSecurity />
        </div>
      </section>

      <section className="mkt-section mkt-reveal bg-[var(--mkt-white)]" id="faq">
        <div className="mkt-container mkt-hp-faq-wrap">
          <h2 className="mkt-h2">שאלות נפוצות</h2>
          <div className="mkt-hp-faq">
            {HOME_FAQ.map((item) => (
              <details key={item.q}>
                <summary>
                  <span>{item.q}</span>
                  <ChevronDown className="mkt-hp-faq-chevron size-5 shrink-0" aria-hidden />
                </summary>
                <div className="mkt-hp-faq-answer">
                  <p>{item.a}</p>
                  {"link" in item ? (
                    <Link to="/legal/$slug" params={{ slug: item.link.slug }} className="mkt-hp-link">
                      {item.link.label}
                    </Link>
                  ) : null}
                </div>
              </details>
            ))}
          </div>
        </div>
      </section>

      <section className="mkt-dark mkt-section mkt-reveal" id="cta">
        <div className="mkt-container mkt-hp-final">
          <div>
            <h2 className="mkt-h2">העסק שלך יכול לעבוד הרבה יותר מסודר.</h2>
            <p className="mkt-lede">
              התחילו עם עבודה אמיתית, הכניסו לקוח ראשון והרגישו איך כל התהליך מתחבר — מהפנייה ועד המסירה.
            </p>
            <div className="mkt-hp-ctas">
              <Link
                to="/register"
                className="mkt-btn mkt-btn-primary mkt-hp-cta-lg"
                onClick={() => trackMarketingEvent("signup_start", { from: "final_cta" })}
              >
                פתחו סביבת עבודה בחינם
              </Link>
              <Link
                to="/contact"
                search={{ topic: "demo" }}
                className="mkt-btn mkt-btn-secondary mkt-hp-cta-lg"
                onClick={() => trackMarketingEvent("demo_start", { from: "final_cta" })}
              >
                תיאום הדגמה
              </Link>
            </div>
            <p className="mkt-hp-final-note">ללא כרטיס אשראי · ללא התחייבות</p>
          </div>
          <DemoRequestForm />
        </div>
      </section>
    </MarketingShell>
  );
}

function DemoRequestForm() {
  const [form, setForm] = useState({ full_name: "", phone: "", technician_count: "" });
  const [done, setDone] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (done) {
    return (
      <p className="mkt-card mkt-hp-demo text-base font-medium" role="status">
        תודה — נחזור אליכם לתיאום הדגמה.
      </p>
    );
  }

  return (
    <form
      className="mkt-form mkt-card mkt-hp-demo"
      aria-labelledby="home-demo-title"
      onSubmit={(ev) => {
        ev.preventDefault();
        setBusy(true);
        setErr(null);
        void submitBetaSignup({ ...form, source: "landing_demo" })
          .then(() => {
            setDone(true);
            trackMarketingEvent("demo_start", { source: "home_form" });
          })
          .catch((e: Error) => setErr(e.message))
          .finally(() => setBusy(false));
      }}
    >
      <h3 id="home-demo-title" className="mkt-hp-demo-title">
        מעדיפים שנחזור אליכם?
      </h3>
      <p className="mkt-hp-demo-sub">השאירו פרטים ונתאם הדגמה קצרה.</p>
      <label>
        שם מלא
        <input
          required
          autoComplete="name"
          value={form.full_name}
          onChange={(e) => setForm({ ...form, full_name: e.target.value })}
        />
      </label>
      <label>
        טלפון
        <input
          required
          type="tel"
          autoComplete="tel"
          dir="ltr"
          value={form.phone}
          onChange={(e) => setForm({ ...form, phone: e.target.value })}
        />
      </label>
      <label>
        כמה טכנאים?
        <input
          required
          inputMode="numeric"
          value={form.technician_count}
          onChange={(e) => setForm({ ...form, technician_count: e.target.value })}
        />
      </label>
      {err ? (
        <p className="mkt-hp-demo-err" role="alert">
          {err}
        </p>
      ) : null}
      <button type="submit" className="mkt-btn mkt-btn-primary" disabled={busy}>
        שליחה
      </button>
    </form>
  );
}
