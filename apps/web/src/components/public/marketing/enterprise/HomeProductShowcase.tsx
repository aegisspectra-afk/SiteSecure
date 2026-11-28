import { useEffect, useRef } from "react";
import { trackMarketingEvent } from "../../../../lib/marketing-analytics";
import { useRovingTabs } from "./useRovingTabs";

type ShotPreview = {
  kind: "shot";
  src: string;
  srcSet?: string;
  width: number;
  height: number;
  alt: string;
  phone?: boolean;
};
type ListPreview = {
  kind: "list";
  title: string;
  label: string;
  rows: { main: string; sub: string; status: string; tone: "new" | "info" | "ok" | "warn" }[];
};

type Module = {
  key: "leads" | "customers" | "projects" | "installs" | "service" | "quotes" | "techs";
  tab: string;
  title: string;
  body: string;
  points: string[];
  note?: string;
  preview: ShotPreview | ListPreview;
};

/*
 * Real screenshots where they exist (public/landing-v2). Leads and service calls have no screenshot yet,
 * so they render a list in the app's own visual language with sample rows — clearly labelled as an example.
 */
const MODULES: Module[] = [
  {
    key: "leads",
    tab: "לידים ופניות",
    title: "כל פנייה נכנסת למעקב",
    body: "פניות מהאתר, מהטלפון או מהפניה — עם מקור, סטטוס ותזכורת לחזור ללקוח.",
    points: ["מקור הפנייה", "תזכורות מעקב", "המרה ללקוח"],
    preview: {
      kind: "list",
      title: "לידים",
      label: "רשימת לידים לדוגמה",
      rows: [
        { main: "מצלמות לובי · ועד בית הדר", sub: "מהאתר · לפני שעה", status: "חדש", tone: "new" },
        { main: "אזעקה לדירה · דנה לוי", sub: "טלפון · אתמול", status: "בטיפול", tone: "info" },
        { main: "בקרת כניסה · משרדי אופק", sub: "הפניה · לפני 3 ימים", status: "הומר ללקוח", tone: "ok" },
        { main: "אינטרקום לבניין · קריית אונו", sub: "מהאתר · לפני 4 ימים", status: "ממתין לביקור", tone: "warn" },
      ],
    },
  },
  {
    key: "customers",
    tab: "לקוחות",
    title: "תיק לקוח ואתר במקום אחד",
    body: "כתובת, אנשי קשר, הציוד שהותקן, עבודות והיסטוריה — לכל אתר של הלקוח.",
    points: ["ריבוי אתרים ללקוח", "ציוד מותקן לפי אתר", "היסטוריית עבודות ושירות"],
    preview: {
      kind: "shot",
      src: "/landing-v2/03-site-file-desktop.jpg",
      srcSet: "/landing-v2/03-site-file-desktop.webp 900w, /landing-v2/03-site-file-desktop.jpg 1600w",
      width: 1600,
      height: 904,
      alt: "תיק אתר במערכת: מצלמות, NVR, עבודות ומצב האתר",
    },
  },
  {
    key: "projects",
    tab: "פרויקטים",
    title: "מהצעה מאושרת לפרויקט",
    body: "הצעה שאושרה הופכת לפרויקט עם סטטוס, לקוח ואתר — בלי להקליד שוב.",
    points: ["סטטוס פרויקט", "קישור להצעה ולאתר", "מעבר להתקנה"],
    preview: {
      kind: "shot",
      src: "/landing-v2/07-project-desktop.jpg",
      width: 1600,
      height: 997,
      alt: "מסך פרויקט התקנה במערכת",
    },
  },
  {
    key: "installs",
    tab: "התקנות",
    title: "עבודת שטח מהטלפון",
    body: "הטכנאי פותח את העבודה, עובר על הצ׳קליסט, מצלם ומחתים את הלקוח.",
    points: ["צ׳קליסט התקנה", "צילום מהשטח", "חתימת לקוח"],
    preview: {
      kind: "shot",
      src: "/landing-v2/06-fieldjob-mobile.jpg",
      srcSet: "/landing-v2/06-fieldjob-mobile.webp 390w, /landing-v2/06-fieldjob-mobile.jpg 780w",
      width: 780,
      height: 1688,
      alt: "מסך עבודת התקנה בנייד עם צ׳קליסט",
      phone: true,
    },
  },
  {
    key: "service",
    tab: "קריאות שירות",
    title: "שירות לפי אתר",
    body: "כל קריאה משויכת לאתר ולציוד שלו, עם עדיפות, סטטוס ותיעוד סגירה.",
    points: ["פתיחת קריאה לפי אתר", "עדיפות וסטטוס", "סגירה עם תיעוד"],
    preview: {
      kind: "list",
      title: "קריאות שירות",
      label: "רשימת קריאות שירות לדוגמה",
      rows: [
        { main: "#882 · מצלמה לא מקליטה", sub: "אתר רמת גן · היום 09:18", status: "דחופה", tone: "warn" },
        { main: "#879 · אינטרקום לא עונה", sub: "ועד בית הדר · אתמול", status: "בטיפול", tone: "info" },
        { main: "#874 · החלפת דיסק ב־NVR", sub: "חניון מרכז · לפני יומיים", status: "מתוכננת", tone: "new" },
        { main: "#871 · בדיקה תקופתית", sub: "משרדי אופק · לפני 4 ימים", status: "נסגרה", tone: "ok" },
      ],
    },
  },
  {
    key: "quotes",
    tab: "הצעות מחיר",
    title: "הצעת מחיר מסודרת",
    body: "שורות ציוד ועבודה, הנחות ומע״מ מחושבים, ושליחה ללקוח מתוך המערכת.",
    points: ["שורות ציוד ועבודה", "חלופות להצעה", "תצוגת לקוח ושליחה"],
    preview: {
      kind: "shot",
      src: "/landing-v2/02-quote-review-desktop.webp",
      width: 1600,
      height: 1136,
      alt: "בונה הצעות מחיר: שורות ציוד, סיכום ומע״מ",
    },
  },
  {
    key: "techs",
    tab: "טכנאים",
    title: "היום של הטכנאי",
    body: "רשימת העבודות של היום, הכתובת והשעה — וניווט לאתר בלחיצה.",
    points: ["רשימת עבודות יומית", "שיבוץ לפי טכנאי", "פתיחת העבודה מהשטח"],
    note: "במסלול Business ומעלה",
    preview: {
      kind: "shot",
      src: "/landing-v2/05-today-mobile.jpg",
      width: 780,
      height: 1688,
      alt: "מסך 'היום' של טכנאי בנייד",
      phone: true,
    },
  },
];

const KEYS = MODULES.map((m) => m.key);

export function HomeProductShowcase() {
  const { active, setActive, tabProps, panelProps } = useRovingTabs(KEYS, "quotes");
  const mod = MODULES.find((m) => m.key === active) ?? MODULES[0]!;
  const listRef = useRef<HTMLDivElement>(null);

  // Mobile strip scrolls horizontally: keep the selected tab in view without moving the page.
  useEffect(() => {
    const list = listRef.current;
    const tab = list?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (!list || !tab) return;
    const l = list.getBoundingClientRect();
    const t = tab.getBoundingClientRect();
    if (t.left < l.left) list.scrollLeft += t.left - l.left - 16;
    else if (t.right > l.right) list.scrollLeft += t.right - l.right + 16;
  }, [active]);

  return (
    <div className="mkt-hp-show">
      <div ref={listRef} className="mkt-hp-tabs" role="tablist" aria-label="תחומי המערכת">
        {MODULES.map((m) => (
          <button
            key={m.key}
            {...tabProps(m.key)}
            className="mkt-hp-tab"
            onClick={() => {
              setActive(m.key);
              trackMarketingEvent("cta_click", { cta: "home_showcase_tab", module: m.key });
            }}
          >
            {m.tab}
          </button>
        ))}
      </div>

      <div {...panelProps} className="mkt-hp-show-panel">
        <div className="mkt-hp-show-copy">
          <h3 className="mkt-hp-h3">{mod.title}</h3>
          <p className="mkt-hp-body">{mod.body}</p>
          <ul className="mkt-hp-checks">
            {mod.points.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
          {mod.note ? <p className="mkt-hp-note">{mod.note}</p> : null}
        </div>
        <div className="mkt-hp-show-stage">
          {mod.preview.kind === "shot" ? <Shot shot={mod.preview} /> : <AppList list={mod.preview} />}
        </div>
      </div>
    </div>
  );
}

function Shot({ shot }: { shot: ShotPreview }) {
  return (
    <figure className={`mkt-hp-shot${shot.phone ? " is-phone" : ""}`}>
      <img
        key={shot.src}
        src={shot.src}
        srcSet={shot.srcSet}
        sizes={shot.phone ? "240px" : "(min-width: 1024px) 620px, 100vw"}
        width={shot.width}
        height={shot.height}
        alt={shot.alt}
        loading="lazy"
        decoding="async"
      />
    </figure>
  );
}

function AppList({ list }: { list: ListPreview }) {
  return (
    <div className="mkt-hp-applist" role="img" aria-label={list.label}>
      <div className="mkt-hp-applist-top" aria-hidden>
        <strong>{list.title}</strong>
        <span className="mkt-hp-app-badge">דוגמה</span>
      </div>
      <ul aria-hidden>
        {list.rows.map((r) => (
          <li key={r.main}>
            <span className="min-w-0">
              <span className="mkt-hp-applist-main">{r.main}</span>
              <span className="mkt-hp-applist-sub">{r.sub}</span>
            </span>
            <span className={`mkt-hp-pill is-${r.tone}`}>{r.status}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
