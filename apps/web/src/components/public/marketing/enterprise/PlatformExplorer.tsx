import { useId, useState } from "react";
import { trackMarketingEvent } from "../../../../lib/marketing-analytics";
import { statusLabel } from "./marketing-content";
import {
  DEMO_TABLE,
  EXPLORER_MODULES,
  type ExplorerModule,
  type ExplorerModuleKey,
} from "./demo-data";

const MODULE_SCREENSHOTS: Record<
  ExplorerModuleKey,
  { src: string; alt: string; isPhone?: boolean }
> = {
  crm: { src: "/landing-v2/02b-quote-preview-desktop.webp", alt: "מעקב פניות והצעות ללקוח" },
  customers: { src: "/landing-v2/03-site-file-desktop.webp", alt: "כרטיס לקוח ותיק אתר במערכת" },
  projects: { src: "/landing-v2/07-project-desktop.jpg", alt: "ניהול פרויקט והתקנה" },
  installations: { src: "/landing-v2/06-fieldjob-mobile.webp", alt: "עבודת טכנאי וצ׳קליסט בנייד", isPhone: true },
  service: { src: "/landing-v2/03-site-file-desktop.webp", alt: "היסטוריית אתר וקריאות שירות" },
  quotations: { src: "/landing-v2/01-quote-builder-desktop.webp", alt: "בונה הצעות מחיר ומחשבון CCTV" },
  technicians: { src: "/landing-v2/05-today-mobile.jpg", alt: "רשימת היום לטכנאי בנייד", isPhone: true },
};

function ModulePreview({ mod }: { mod: ExplorerModule }) {
  const shot = MODULE_SCREENSHOTS[mod.key];
  if (shot) {
    return (
      <figure className={`mkt-shot-frame${shot.isPhone ? " is-phone" : ""} m-0 mt-2`}>
        <img src={shot.src} alt={shot.alt} loading="lazy" />
      </figure>
    );
  }
  if (mod.previewKind === "board") {
    return (
      <div className="mkt-xp-board" aria-hidden>
        {["ממתין", "בביצוע", "הושלם"].map((col) => (
          <div key={col} className="mkt-xp-col">
            <strong>{col}</strong>
            <span />
            <span />
          </div>
        ))}
      </div>
    );
  }
  if (mod.previewKind === "table") {
    return (
      <table className="mkt-xp-table">
        <caption className="sr-only">נתוני המחשה</caption>
        <thead>
          <tr>
            <th>מס׳</th>
            <th>לקוח</th>
            <th>סטטוס</th>
          </tr>
        </thead>
        <tbody>
          {DEMO_TABLE.slice(0, 3).map((row) => (
            <tr key={row.id}>
              <td dir="ltr">{row.id}</td>
              <td>{row.customer}</td>
              <td>
                <span className="mkt-status is-info">{row.status}</span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    );
  }
  return (
    <ul className="mkt-xp-list">
      {mod.capabilities.map((c) => (
        <li key={c}>
          <span className="mkt-status-dot is-ok" aria-hidden />
          {c}
        </li>
      ))}
    </ul>
  );
}

export function PlatformExplorer({ liveOnly = false }: { liveOnly?: boolean }) {
  const baseId = useId();
  const modules = liveOnly
    ? EXPLORER_MODULES.filter((m) => m.status === "live")
    : EXPLORER_MODULES;
  const [active, setActive] = useState<ExplorerModuleKey>(
    () => (modules.find((m) => m.key === "quotations") ?? modules[0])?.key ?? "quotations",
  );
  const mod = modules.find((m) => m.key === active) ?? modules[0];
  if (!mod) return null;

  return (
    <div className="mkt-xp">
      <div className="mkt-xp-tabs" role="tablist" aria-label="מודולי המערכת">
        {modules.map((m) => (
          <button
            key={m.key}
            type="button"
            role="tab"
            id={`${baseId}-${m.key}`}
            aria-selected={active === m.key}
            aria-controls={`${baseId}-panel`}
            className={`mkt-xp-tab${active === m.key ? " is-active" : ""}`}
            onClick={() => {
              setActive(m.key);
              trackMarketingEvent("cta_click", { cta: "explorer_module", module: m.key });
            }}
          >
            {m.title}
          </button>
        ))}
      </div>

      <div
        className="mkt-xp-panel"
        role="tabpanel"
        id={`${baseId}-panel`}
        aria-labelledby={`${baseId}-${mod.key}`}
      >
        <div className="mkt-xp-copy">
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <h3 className="m-0 text-xl font-semibold">{mod.title}</h3>
            <span className="mkt-badge">{statusLabel(mod.status)}</span>
          </div>
          <p className="mkt-lede mt-2">{mod.value}</p>
          <ul className="mkt-xp-caps">
            {mod.capabilities.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
          <a
            href={mod.cta.href}
            className="mkt-btn mkt-btn-primary mt-6"
            onClick={() => trackMarketingEvent("cta_click", { cta: "explorer_cta", module: mod.key })}
          >
            {mod.cta.label}
          </a>
        </div>
        <div className="mkt-xp-stage">
          <p className="mkt-demo-badge mkt-xp-stage-badge">תצוגה מהמערכת</p>
          <ModulePreview mod={mod} />
        </div>
      </div>
    </div>
  );
}
