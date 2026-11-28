import { Alert } from "@site-secure/ui";
import type { ReactNode } from "react";

export function AuthFooter({ prompt, action }: { prompt?: string; action: ReactNode }) {
  return (
    <p className="text-center text-body text-fg-muted">
      {prompt ? `${prompt} ` : null}
      {action}
    </p>
  );
}

export function AuthAlert({ children }: { children: ReactNode }) {
  return (
    <Alert tone="danger" className="auth-alert">
      {children}
    </Alert>
  );
}
