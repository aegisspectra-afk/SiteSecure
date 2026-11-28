/** Honest module catalog — only ship claims that match product reality. */

export type ModuleStatus = "live" | "partial" | "planned";

export type MarketingModule = {
  key: string;
  title: string;
  body: string;
  status: ModuleStatus;
  href?: string;
};

export const MARKETING_MODULES: MarketingModule[] = [
  { key: "crm", title: "לידים ופניות", body: "קליטת פניות ומעקב עד להמרה ללקוח.", status: "live", href: "/product#crm" },
  { key: "customers", title: "לקוחות", body: "כרטיס לקוח, אתרים והיסטוריית עבודה.", status: "live", href: "/product#customers" },
  { key: "projects", title: "פרויקטים והתקנות", body: "מעקב מפרויקט מאושר ועד ביצוע בשטח.", status: "live", href: "/product#projects" },
  { key: "service", title: "קריאות שירות", body: "מעקב תקלות ואחריות לפי אתר.", status: "live", href: "/product#service" },
  { key: "quotes", title: "הצעות מחיר", body: "תכנון מצלמות, אפשרויות להצעה ושליחה ללקוח.", status: "live", href: "/pricing" },
  { key: "catalog", title: "קטלוג ציוד", body: "מוצרים, מק״טים ומחירים לסביבת העבודה.", status: "live", href: "/product#catalog" },
  { key: "techs", title: "טכנאים", body: "שיבוץ, צ׳קליסט וחתימה בשטח (Business).", status: "live", href: "/solutions/technicians" },
  { key: "calendar", title: "יומן עבודה", body: "תצוגות לוח זמנים ושיבוץ צוות.", status: "partial", href: "/product#calendar" },
  { key: "docs", title: "מסמכים ותמונות", body: "צילומי ביקור, מסמכי מסירה ותיק אתר.", status: "live", href: "/product#docs" },
  { key: "sign", title: "חתימות", body: "אישור לקוח וחתימה על מסמך מסירה.", status: "live", href: "/product#sign" },
];

export const WORKFLOW_STEPS = [
  { title: "ליד", body: "קליטת פנייה" },
  { title: "לקוח", body: "פרטים ואתרים" },
  { title: "ביקור", body: "תיעוד באתר" },
  { title: "הצעה", body: "תמחור ושליחה" },
  { title: "אישור", body: "בחירת אפשרות" },
  { title: "פרויקט", body: "תכנון ביצוע" },
  { title: "התקנה", body: "עבודה בשטח" },
  { title: "מסירה", body: "מסמך וחתימה" },
  { title: "שירות", body: "אחריות ותחזוקה" },
] as const;

/* ── Home page (v3) ───────────────────────────────────────────── */

export const HOME_BEFORE = [
  "הצעות מחיר במספר גרסאות",
  "תמונות מפוזרות בין שיחות",
  "לא זוכרים מה סוכם עם הלקוח",
  "עבודות שמסתיימות בלי תיעוד מסודר",
  "מתקשרים לטכנאי כדי להבין מה קורה",
  "מידע על לקוחות ואתרים מפוזר",
] as const;

export const HOME_AFTER = [
  "תיק לקוח ואתר מסודר",
  "כל התמונות והמסמכים בתוך העבודה",
  "היסטוריה ברורה של הפעילות",
  "מסמך מסירה דיגיטלי",
  "סטטוס עבודה ברור",
  "מידע זמין גם למשרד וגם לטכנאי",
] as const;

export const HOME_WORKFLOW = [
  { n: "01", title: "מקבלים פנייה", body: "ליד חדש, לקוח או בקשת שירות נכנסים למערכת." },
  { n: "02", title: "פותחים תיק עבודה", body: "רכזו את הלקוח, האתר, אנשי הקשר והפרטים הנדרשים." },
  { n: "03", title: "מתכננים ומציעים", body: "תכננו את הציוד, הציגו אפשרויות ושלחו הצעת מחיר מקצועית." },
  { n: "04", title: "מבצעים בשטח", body: "שיבוץ טכנאים, משימות, צ׳קליסטים ותיעוד העבודה." },
  { n: "05", title: "מוסרים וממשיכים", body: "מסמך מסירה, ציוד שהותקן, אחריות ומעקב שירות." },
] as const;

export type HomeCapabilityKey = "customers" | "quotes" | "jobs" | "techs" | "service";

export const HOME_CAPABILITIES: { key: HomeCapabilityKey; title: string; body: string; plan?: string }[] = [
  {
    key: "customers",
    title: "לקוחות ואתרים",
    body: "כל אנשי הקשר, האתרים, הציוד, התמונות והיסטוריית השירות במקום אחד.",
  },
  {
    key: "quotes",
    title: "הצעות מחיר מקצועיות",
    body: "בונים הצעה ברורה, מציגים חלופות ומתקדמים לאישור הלקוח.",
  },
  {
    key: "jobs",
    title: "עבודות והתקנות",
    body: "מתכנון ועד ביצוע — סטטוסים, משימות ותיעוד.",
  },
  {
    key: "techs",
    title: "ניהול טכנאים בשטח",
    body: "שיבוץ, משימות, צ׳קליסטים ותיעוד מהטלפון.",
    plan: "Business",
  },
  {
    key: "service",
    title: "שירות ואחריות",
    body: "קריאות שירות, ציוד מותקן, אחריות ותזכורות.",
  },
];

export type HomeBusinessKey = "solo" | "installer" | "team";

export const HOME_BUSINESS_TYPES: {
  key: HomeBusinessKey;
  tab: string;
  headline: string;
  tools: string[];
  plans: string;
  cta: { label: string; to: "/register" | "#pricing" | "/contact" };
}[] = [
  {
    key: "solo",
    tab: "טכנאי עצמאי",
    headline: "כל מה שצריך כדי להפסיק לנהל את העסק מהוואטסאפ.",
    tools: ["לקוחות ואתרים", "הצעות מחיר", "עבודות והתקנות", "מסמכי מסירה"],
    plans: "Free / Pro",
    cta: { label: "התחילו בחינם", to: "/register" },
  },
  {
    key: "installer",
    tab: "חברת התקנות",
    headline: "תמונה ברורה של כל העבודה — גם כשהצוות בשטח.",
    tools: ["ניהול פרויקטים", "שיבוץ טכנאים", "הצעות מחיר", "תיעוד התקנות", "קריאות שירות"],
    plans: "Pro / Business",
    cta: { label: "ראו את המסלולים", to: "#pricing" },
  },
  {
    key: "team",
    tab: "חברה עם צוות",
    headline: "ניהול תפעולי מסודר עם תהליכים והרשאות.",
    tools: ["צוותים ומשתמשים", "ניהול עבודות", "תהליכי שירות", "הרשאות לפי תפקיד", "דוחות תפעוליים"],
    plans: "Business / Enterprise",
    cta: { label: "דברו איתנו", to: "/contact" },
  },
];

/**
 * Only claims that match the product today. Backups are operator-run, not automated
 * (see docs/BETA-0-FOUNDING-TECHNICIAN-RELEASE-READINESS-REPORT.md §14) — so no backup claim here.
 */
export const HOME_TRUST = [
  { title: "הפרדת מידע", body: "כל עסק עובד בסביבת הנתונים שלו." },
  { title: "הרשאות לפי תפקיד", body: "הגישה למידע ולפעולות מותאמת לתפקיד המשתמש." },
  { title: "תקשורת מוצפנת", body: "התקשורת בין הדפדפן לשרת מוגנת בהצפנה." },
] as const;

export const SOLUTIONS = [
  {
    slug: "technicians",
    title: "טכנאים עצמאיים",
    body: "מהצעה ראשונה ועד מסמך מסירה.",
    href: "/solutions/technicians",
  },
  {
    slug: "installation-companies",
    title: "חברות התקנה קטנות",
    body: "סנכרון בין משרד לשטח — לקוחות, הצעות ופרויקטים.",
    href: "/solutions/installation-companies",
  },
  {
    slug: "security-companies",
    title: "חברות אבטחה והתקנה",
    body: "שיבוץ טכנאים, תיק אתר ומעקב שירות לפי אתר.",
    href: "/solutions/security-companies",
  },
  {
    slug: "enterprise",
    title: "ארגונים גדולים",
    body: "משתמשים מרובים, התאמות ותמיכה ייעודית.",
    href: "/solutions/enterprise",
  },
] as const;

export const HOME_FAQ = [
  {
    q: "האם המידע שלי מבודד מעסקים אחרים?",
    a: "כן. כל עסק עובד בסביבת עבודה נפרדת ורואה רק את הנתונים שלו. בתוך העסק, הגישה נקבעת לפי תפקיד.",
  },
  {
    q: "האם צריך כרטיס אשראי כדי להתחיל?",
    a: "לא. מתחילים במסלול החינמי בלי כרטיס אשראי. מעבר למסלול בתשלום נעשה בתיאום איתנו.",
  },
  {
    q: "אפשר לעבוד מהטלפון בשטח?",
    a: "כן. המערכת עובדת בדפדפן בנייד — כולל תיעוד, צ׳קליסט וחתימה במסלולים הרלוונטיים.",
  },
  {
    q: "אפשר לנהל כמה טכנאים?",
    a: "כן, במסלול Business ומעלה: שיבוץ טכנאים, צ׳קליסטים ותיעוד מהשטח. המסלול כולל 5 משתמשים, ואפשר להוסיף משתמשים במדרגות.",
  },
  {
    q: "הממשק בעברית?",
    a: "כן. ממשק מלא בעברית מימין לשמאל, מחירים בשקלים וחישוב מע״מ.",
  },
  {
    q: "איך מפסיקים שימוש?",
    a: "פונים אלינו ומפסיקים את השימוש. הפרטים המלאים במדיניות הביטול.",
    link: { label: "למדיניות הביטול", slug: "cancellation" as const },
  },
] as const;

/** @deprecated Prefer HEADER_PRIMARY_LINKS / FOOTER_* from marketing-routes.ts */
export const NAV_LINKS = [
  { href: "/product", label: "מוצר", isRoute: true },
  { href: "/solutions", label: "פתרונות", isRoute: true },
  { href: "/pricing", label: "מחירון", isRoute: true },
  { href: "/tools/cctv-storage", label: "מחשבון אחסון", isRoute: true },
] as const;

export function statusLabel(status: ModuleStatus): string {
  if (status === "live") return "פעיל";
  if (status === "partial") return "חלקי";
  return "בקרוב";
}
