import { Link } from "@tanstack/react-router";
import { Lock, ShieldCheck, UserCog } from "lucide-react";
import { HOME_TRUST } from "./marketing-content";

const ICONS = [ShieldCheck, UserCog, Lock] as const;

export function HomeSecurity() {
  return (
    <>
      <ul className="mkt-hp-trust">
        {HOME_TRUST.map((p, i) => {
          const Icon = ICONS[i] ?? ShieldCheck;
          return (
            <li key={p.title}>
              <span className="mkt-hp-trust-icon" aria-hidden>
                <Icon className="size-5" />
              </span>
              <div>
                <h3 className="mkt-hp-trust-title">{p.title}</h3>
                <p className="mkt-hp-trust-body">{p.body}</p>
              </div>
            </li>
          );
        })}
      </ul>
      <Link to="/legal/$slug" params={{ slug: "security" }} className="mkt-hp-link mt-6">
        למדיניות אבטחת המידע
      </Link>
    </>
  );
}
