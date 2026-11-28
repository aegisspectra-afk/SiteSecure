import { BookText, KeyRound, Lock } from "lucide-react";
import { he } from "../../i18n/he";

const ITEMS = [
  { id: "lock", icon: Lock, label: he.authTrustAccess },
  { id: "key", icon: KeyRound, label: he.authTrustRbacShort },
  { id: "audit", icon: BookText, label: he.authTrustAuditShort },
] as const;

export function AuthTrust() {
  return (
    <ul className="auth-trust" aria-label={he.authTrustQuiet}>
      {ITEMS.map((item) => {
        const Icon = item.icon;
        return (
          <li key={item.id} className="auth-trust-item">
            <Icon className="auth-trust-icon" aria-hidden strokeWidth={1.75} />
            <span>{item.label}</span>
          </li>
        );
      })}
    </ul>
  );
}
