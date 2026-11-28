import { MailCheck } from "lucide-react";

/** "We sent a message to <address>" block shared by verify-email and forgot-password. */
export function AuthEmailNotice({ lead, email }: { lead: string; email: string }) {
  return (
    <div className="auth-email-notice">
      <span className="auth-email-notice-icon" aria-hidden>
        <MailCheck className="size-5" strokeWidth={1.75} />
      </span>
      <div className="flex min-w-0 flex-col gap-0.5">
        <p className="text-body text-fg-muted">{lead}</p>
        <p className="ltr-meta text-end text-body font-semibold break-all text-fg" dir="ltr">
          {email}
        </p>
      </div>
    </div>
  );
}
