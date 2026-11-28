import { Briefcase, Building2, Clock, FileText, LayoutGrid, MapPin, Search, Wrench } from "lucide-react";
import { DEMO_BADGE } from "./demo-data";

/* Same nav labels / icons as the app sidebar — sample data only (labelled "דוגמה"). */
const NAV = [
  { label: "לוח בקרה", Icon: LayoutGrid, active: true },
  { label: "לקוחות", Icon: Building2 },
  { label: "הצעות מחיר", Icon: FileText },
  { label: "עבודות", Icon: Briefcase },
  { label: "קריאות שירות", Icon: Wrench },
] as const;

const KPIS = [
  { label: "עבודות פעילות", value: "12", hint: "3 מתוכננות להיום" },
  { label: "הצעות ממתינות", value: "5", hint: "2 נצפו על ידי הלקוח" },
  { label: "קריאות פתוחות", value: "4", hint: "1 דחופה" },
  { label: "הושלמו השבוע", value: "9", hint: "4 מסמכי מסירה נחתמו" },
] as const;

const ACTIVITY = [
  { time: "09:42", text: "הצעה Q-1042 נשלחה ללקוח", tone: "ok" },
  { time: "09:18", text: "קריאת שירות #882 נפתחה · רמת גן", tone: "warn" },
  { time: "08:55", text: "מסמך מסירה נחתם · משרדי אופק", tone: "ok" },
] as const;

/** Hero centrepiece: a calm, believable dashboard in the app's own layout. Not interactive. */
export function HomeHeroPreview() {
  return (
    <div
      className="mkt-hp-app"
      role="img"
      aria-label="תצוגת דוגמה של לוח הבקרה: עבודות פעילות, הצעות ממתינות, קריאות פתוחות, עבודות שהושלמו השבוע והמשימה הבאה"
    >
      <div className="mkt-hp-app-top" aria-hidden>
        <span className="mkt-hp-app-ws">אבטחת דוגמה בע״מ</span>
        <span className="mkt-hp-app-search">
          <Search className="size-3.5" />
          חיפוש
        </span>
        <span className="mkt-hp-app-badge">{DEMO_BADGE}</span>
      </div>

      <div className="mkt-hp-app-body" aria-hidden>
        <nav className="mkt-hp-app-side">
          {NAV.map(({ label, Icon, ...rest }) => (
            <span key={label} className={"active" in rest ? "is-active" : undefined}>
              <Icon className="size-4 shrink-0" />
              {label}
            </span>
          ))}
        </nav>

        <div className="mkt-hp-app-main">
          <p className="mkt-hp-app-greet">בוקר טוב, דנה</p>

          <div className="mkt-hp-kpis">
            {KPIS.map((k) => (
              <div key={k.label} className="mkt-hp-kpi">
                <span className="mkt-hp-kpi-label">{k.label}</span>
                <strong className="mkt-hp-kpi-value">{k.value}</strong>
                <span className="mkt-hp-kpi-hint">{k.hint}</span>
              </div>
            ))}
          </div>

          <div className="mkt-hp-next">
            <div className="min-w-0">
              <span className="mkt-hp-next-kicker">המשימה הבאה שלך</span>
              <strong className="mkt-hp-next-title">התקנת מצלמות · רמת גן</strong>
              <span className="mkt-hp-next-meta">
                <Clock className="size-3.5 shrink-0" />
                היום, 10:30
                <MapPin className="ms-2 size-3.5 shrink-0" />
                ביאליק 41, רמת גן
              </span>
            </div>
            <div className="mkt-hp-next-side">
              <span className="mkt-hp-avatars">
                <span>י״כ</span>
                <span>א״ל</span>
              </span>
              <span className="mkt-hp-next-team">2 טכנאים משובצים</span>
            </div>
          </div>

          <ul className="mkt-hp-activity">
            {ACTIVITY.map((a) => (
              <li key={a.time}>
                <span className={`mkt-hp-dot is-${a.tone}`} />
                <span className="min-w-0 truncate">{a.text}</span>
                <time>{a.time}</time>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
