const SPECS = [
  { value: "מערכת", unit: "", hint: "לקוחות, הצעות ועבודות" },
  { value: "3", unit: "אפשרויות", hint: "בסיסי · מומלץ · מתקדם" },
  { value: "שטח", unit: "", hint: "תיעוד והצעה במהלך הביקור" },
  { value: "מסירה", unit: "", hint: "מסמך מסירה ותיק אתר" },
] as const;

/** Spec strip directly under the hero — short proof points, no invented customers. */
export function LandingSpecStrip() {
  return (
    <section className="landing-spec-strip landing-reveal" aria-label="בקצרה">
      <div className="public-container mx-auto max-w-6xl px-4">
        <ul className="landing-spec-strip-grid">
          {SPECS.map((row) => (
            <li key={`${row.value}-${row.unit}-${row.hint}`} className="landing-spec-strip-item">
              <p className="landing-spec-strip-value">
                <strong>{row.value}</strong>
                {row.unit ? <span>{row.unit}</span> : null}
              </p>
              <p className="landing-spec-strip-hint">{row.hint}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
