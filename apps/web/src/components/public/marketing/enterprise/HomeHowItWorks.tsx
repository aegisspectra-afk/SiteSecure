import { HOME_WORKFLOW } from "./marketing-content";

/** Five-stage workflow: horizontal progression on desktop, vertical timeline on mobile. */
export function HomeHowItWorks() {
  return (
    <ol className="mkt-hp-flow">
      {HOME_WORKFLOW.map((s) => (
        <li key={s.n} className="mkt-hp-flow-step">
          <span className="mkt-hp-flow-n" aria-hidden>
            {s.n}
          </span>
          <div className="min-w-0">
            <h3 className="mkt-hp-flow-title">{s.title}</h3>
            <p className="mkt-hp-flow-body">{s.body}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}
