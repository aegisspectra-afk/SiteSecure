import { Button, ErrorState } from "@site-secure/ui";
import { he } from "../../i18n/he";

const HEBREW = /[\u0590-\u05FF]/;
/** Server/dev messages (ports, service names) are not shown to customers. */
const TECHNICAL = /[A-Za-z]|\d{3,}/;

function customerMessage(error: string | null): string {
  return error && HEBREW.test(error) && !TECHNICAL.test(error) ? error : he.authHydrateBody;
}

export function AuthHydrateError({
  error,
  onRetry,
  onSignOut,
}: {
  error: string | null;
  onRetry: () => void;
  onSignOut?: () => void;
}) {
  return (
    <ErrorState
      className="px-0 py-4"
      title={he.authHydrateTitle}
      description={customerMessage(error)}
      action={
        <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:justify-center">
          <Button size="lg" onClick={onRetry}>
            {he.retry}
          </Button>
          {onSignOut ? (
            <Button size="lg" variant="ghost" onClick={onSignOut}>
              {he.signOut}
            </Button>
          ) : null}
        </div>
      }
    />
  );
}
