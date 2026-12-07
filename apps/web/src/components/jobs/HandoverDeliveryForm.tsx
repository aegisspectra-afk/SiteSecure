import { he } from "../../i18n/he";
import { SignaturePad } from "../quotes/SignaturePad";

export type HandoverSigningMode = "digital" | "physical";

export type HandoverDeliveryDraft = {
  signing_mode: HandoverSigningMode;
  method: string;
  recipient: {
    full_name: string;
    type: string;
    relationship?: string;
    phone?: string;
    notes?: string;
  };
  location: {
    address: string;
    building?: string;
    unit?: string;
    description?: string;
  };
  delivered_at?: string;
  recipient_signature?: {
    signer_name?: string;
    image_data_url?: string | null;
    refused?: boolean;
  };
  deliverer_signature?: {
    signer_name?: string;
    image_data_url?: string | null;
  };
  refusal?: {
    circumstances?: string;
    received_anyway?: boolean;
    who_refused?: string;
  };
  customer_remarks?: string;
  received_anyway?: boolean;
  circumstances?: string;
};

const METHODS = [
  "personal_customer",
  "authorized",
  "family",
  "employee_onsite",
  "received_refused_sign",
  "refused_accept",
  "not_completed",
  "other",
] as const;

const RECIPIENT_TYPES = [
  "customer",
  "authorized_representative",
  "employee",
  "family_member",
  "other",
] as const;

function methodLabel(key: string): string {
  return he.handoverDeliveryMethods[key as keyof typeof he.handoverDeliveryMethods] ?? key;
}

function recipientTypeLabel(key: string): string {
  return he.handoverDeliveryRecipientTypes[key as keyof typeof he.handoverDeliveryRecipientTypes] ?? key;
}

/** Mobile-first delivery evidence form for job completion / handover. */
export function HandoverDeliveryForm({
  value,
  onChange,
  onRecipientPad,
  onDelivererPad,
  defaultAddress,
  delivererName,
}: {
  value: HandoverDeliveryDraft;
  onChange: (next: HandoverDeliveryDraft) => void;
  onRecipientPad?: (dataUrl: string | null) => void;
  onDelivererPad?: (dataUrl: string | null) => void;
  defaultAddress?: string | null;
  delivererName?: string | null;
}) {
  const isRefuseSign = value.method === "received_refused_sign";
  const isRefuseAccept = value.method === "refused_accept" || value.method === "not_completed";
  const isPhysical = value.signing_mode === "physical";
  const showSignature = !isRefuseSign && !isRefuseAccept && !isPhysical;

  function patch(partial: Partial<HandoverDeliveryDraft>) {
    onChange({ ...value, ...partial });
  }

  return (
    <div className="flex flex-col gap-3" data-testid="handover-delivery-form">
      <p className="text-sm text-fg-muted">{he.handoverDeliveryFormLead}</p>

      <fieldset className="flex flex-col gap-2" data-testid="handover-signing-mode">
        <legend className="field-complete-label">{he.handoverSigningMode}</legend>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <button
            type="button"
            className={`min-h-12 rounded-md border px-3 py-2 text-start text-sm ${
              value.signing_mode === "digital"
                ? "border-action bg-action/10 text-fg"
                : "border-border bg-surface text-fg-muted"
            }`}
            onClick={() => patch({ signing_mode: "digital" })}
          >
            <span className="block font-medium text-fg">{he.handoverSigningDigital}</span>
            <span className="mt-0.5 block text-xs text-fg-muted">{he.handoverSigningDigitalHint}</span>
          </button>
          <button
            type="button"
            className={`min-h-12 rounded-md border px-3 py-2 text-start text-sm ${
              value.signing_mode === "physical"
                ? "border-action bg-action/10 text-fg"
                : "border-border bg-surface text-fg-muted"
            }`}
            onClick={() =>
              patch({
                signing_mode: "physical",
                recipient_signature: undefined,
                deliverer_signature: undefined,
              })
            }
          >
            <span className="block font-medium text-fg">{he.handoverSigningPhysical}</span>
            <span className="mt-0.5 block text-xs text-fg-muted">{he.handoverSigningPhysicalHint}</span>
          </button>
        </div>
      </fieldset>

      {isPhysical ? (
        <p className="text-xs text-fg-muted" data-testid="handover-physical-hint">
          {he.handoverPhysicalAfterCompleteHint}
        </p>
      ) : null}

      <label className="field-complete-label" htmlFor="delivery-method">
        {he.handoverDeliveryMethod}
      </label>
      <select
        id="delivery-method"
        className="field-notes min-h-12"
        value={value.method}
        onChange={(e) => {
          const method = e.target.value;
          patch({
            method,
            recipient_signature:
              method === "received_refused_sign"
                ? { refused: true, signer_name: value.recipient.full_name }
                : value.recipient_signature,
          });
        }}
      >
        {METHODS.map((key) => (
          <option key={key} value={key}>
            {methodLabel(key)}
          </option>
        ))}
      </select>

      {!isRefuseAccept || value.recipient.full_name.trim() ? (
        <>
          <label className="field-complete-label" htmlFor="delivery-recipient-name">
            {he.handoverDeliveryRecipientName}
          </label>
          <input
            id="delivery-recipient-name"
            className="field-notes min-h-12"
            value={value.recipient.full_name}
            onChange={(e) => patch({ recipient: { ...value.recipient, full_name: e.target.value } })}
            autoComplete="name"
          />

          <label className="field-complete-label" htmlFor="delivery-recipient-type">
            {he.handoverDeliveryRecipientType}
          </label>
          <select
            id="delivery-recipient-type"
            className="field-notes min-h-12"
            value={value.recipient.type}
            onChange={(e) => patch({ recipient: { ...value.recipient, type: e.target.value } })}
          >
            {RECIPIENT_TYPES.map((key) => (
              <option key={key} value={key}>
                {recipientTypeLabel(key)}
              </option>
            ))}
          </select>

          {(value.method === "family" ||
            value.method === "authorized" ||
            value.recipient.type === "family_member" ||
            value.recipient.type === "authorized_representative") && (
            <>
              <label className="field-complete-label" htmlFor="delivery-relationship">
                {he.handoverDeliveryRelationship}
              </label>
              <input
                id="delivery-relationship"
                className="field-notes min-h-12"
                value={value.recipient.relationship || ""}
                onChange={(e) =>
                  patch({ recipient: { ...value.recipient, relationship: e.target.value } })
                }
              />
            </>
          )}

          <label className="field-complete-label" htmlFor="delivery-phone">
            {he.handoverDeliveryRecipientPhone}
          </label>
          <input
            id="delivery-phone"
            className="field-notes min-h-12 ltr-meta"
            dir="ltr"
            value={value.recipient.phone || ""}
            onChange={(e) => patch({ recipient: { ...value.recipient, phone: e.target.value } })}
            inputMode="tel"
          />
        </>
      ) : (
        <>
          <label className="field-complete-label" htmlFor="delivery-recipient-name-optional">
            {he.handoverDeliveryRecipientName}
          </label>
          <input
            id="delivery-recipient-name-optional"
            className="field-notes min-h-12"
            value={value.recipient.full_name}
            onChange={(e) => patch({ recipient: { ...value.recipient, full_name: e.target.value } })}
          />
        </>
      )}

      <label className="field-complete-label" htmlFor="delivery-address">
        {he.handoverDeliveryAddress}
      </label>
      <input
        id="delivery-address"
        className="field-notes min-h-12"
        value={value.location.address || defaultAddress || ""}
        onChange={(e) => patch({ location: { ...value.location, address: e.target.value } })}
      />

      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className="field-complete-label" htmlFor="delivery-building">
            {he.handoverDeliveryBuilding}
          </label>
          <input
            id="delivery-building"
            className="field-notes min-h-12"
            value={value.location.building || ""}
            onChange={(e) => patch({ location: { ...value.location, building: e.target.value } })}
          />
        </div>
        <div>
          <label className="field-complete-label" htmlFor="delivery-unit">
            {he.handoverDeliveryUnit}
          </label>
          <input
            id="delivery-unit"
            className="field-notes min-h-12"
            value={value.location.unit || ""}
            onChange={(e) => patch({ location: { ...value.location, unit: e.target.value } })}
          />
        </div>
      </div>

      {(isRefuseSign || isRefuseAccept) && (
        <>
          <label className="field-complete-label" htmlFor="delivery-circumstances">
            {he.handoverDeliveryCircumstances}
          </label>
          <textarea
            id="delivery-circumstances"
            className="field-notes"
            rows={3}
            value={value.circumstances || value.refusal?.circumstances || ""}
            onChange={(e) =>
              patch({
                circumstances: e.target.value,
                refusal: { ...(value.refusal || {}), circumstances: e.target.value },
              })
            }
          />
        </>
      )}

      {isRefuseSign ? (
        <label className="flex min-h-12 items-start gap-2 text-sm text-fg">
          <input
            type="checkbox"
            className="mt-1 size-5"
            checked={Boolean(value.received_anyway || value.refusal?.received_anyway)}
            onChange={(e) =>
              patch({
                received_anyway: e.target.checked,
                refusal: { ...(value.refusal || {}), received_anyway: e.target.checked },
                recipient_signature: { refused: true, signer_name: value.recipient.full_name },
              })
            }
          />
          <span>{he.handoverDeliveryReceivedAnyway}</span>
        </label>
      ) : null}

      {showSignature ? (
        <div className="flex flex-col gap-2">
          <p className="text-sm font-medium text-fg">{he.handoverDeliveryRecipientSign}</p>
          <p className="text-xs text-fg-muted">{he.handoverDeliveryConfirmText}</p>
          <SignaturePad
            label={he.handoverDeliveryRecipientSign}
            onChange={(dataUrl) => onRecipientPad?.(dataUrl)}
          />
        </div>
      ) : null}

      {showSignature ? (
        <div className="flex flex-col gap-2">
          <p className="text-sm font-medium text-fg">{he.handoverDeliveryDelivererSign}</p>
          <p className="text-xs text-fg-muted">{delivererName || he.handoverDeliveryDeliverer}</p>
          <SignaturePad
            label={he.handoverDeliveryDelivererSign}
            onChange={(dataUrl) => onDelivererPad?.(dataUrl)}
          />
        </div>
      ) : null}

      <label className="field-complete-label" htmlFor="delivery-remarks">
        {he.handoverDeliveryRemarks}
      </label>
      <textarea
        id="delivery-remarks"
        className="field-notes"
        rows={2}
        value={value.customer_remarks || ""}
        onChange={(e) => patch({ customer_remarks: e.target.value })}
      />
    </div>
  );
}

export function buildDeliveryPayload(
  draft: HandoverDeliveryDraft,
  pads?: { recipientPad?: string | null; delivererPad?: string | null; delivererName?: string | null },
): Record<string, unknown> {
  const refusedSign = draft.method === "received_refused_sign";
  const physical = draft.signing_mode === "physical";
  return {
    signing_mode: draft.signing_mode || "digital",
    method: draft.method,
    recipient: {
      full_name: draft.recipient.full_name.trim(),
      type: draft.recipient.type,
      relationship: draft.recipient.relationship?.trim() || undefined,
      phone: draft.recipient.phone?.trim() || undefined,
      notes: draft.recipient.notes?.trim() || undefined,
    },
    location: {
      address: draft.location.address.trim(),
      building: draft.location.building?.trim() || undefined,
      unit: draft.location.unit?.trim() || undefined,
      description: draft.location.description?.trim() || undefined,
    },
    delivered_at: draft.delivered_at || new Date().toISOString(),
    recipient_signature: refusedSign
      ? { refused: true, signer_name: draft.recipient.full_name.trim() }
      : physical
        ? { refused: false }
        : {
            signer_name: draft.recipient.full_name.trim(),
            image_data_url: pads?.recipientPad || draft.recipient_signature?.image_data_url || null,
            refused: false,
          },
    deliverer_signature: physical
      ? { signer_name: pads?.delivererName || draft.deliverer_signature?.signer_name }
      : {
          signer_name: pads?.delivererName || draft.deliverer_signature?.signer_name,
          image_data_url: pads?.delivererPad || draft.deliverer_signature?.image_data_url || null,
        },
    refusal:
      refusedSign || draft.method === "refused_accept" || draft.method === "not_completed"
        ? {
            circumstances: draft.circumstances || draft.refusal?.circumstances,
            received_anyway: Boolean(draft.received_anyway || draft.refusal?.received_anyway),
            who_refused: draft.recipient.full_name.trim() || undefined,
          }
        : undefined,
    received_anyway: Boolean(draft.received_anyway || draft.refusal?.received_anyway),
    circumstances: draft.circumstances,
    customer_remarks: draft.customer_remarks?.trim() || undefined,
  };
}

/** True when dual-signing delivery covers the completion signature gate. */
export function deliverySignatureSatisfied(
  draft: HandoverDeliveryDraft,
  recipientPad?: string | null,
): boolean {
  if (draft.signing_mode === "physical") return true;
  if (draft.method === "refused_accept" || draft.method === "not_completed") return true;
  if (draft.method === "received_refused_sign") {
    return Boolean(draft.received_anyway || draft.refusal?.received_anyway);
  }
  if (draft.recipient_signature?.refused) {
    return Boolean(draft.received_anyway || draft.refusal?.received_anyway);
  }
  return Boolean(recipientPad || draft.recipient_signature?.image_data_url);
}

export function validateDeliveryDraft(
  draft: HandoverDeliveryDraft,
  opts?: { recipientPad?: string | null },
): string | null {
  const needsName = !["refused_accept", "not_completed"].includes(draft.method);
  if (needsName && !draft.recipient.full_name.trim()) return he.handoverDeliveryNeedRecipient;
  if (!["refused_accept", "not_completed"].includes(draft.method) && !draft.location.address.trim()) {
    return he.handoverDeliveryNeedAddress;
  }
  if (
    draft.method === "received_refused_sign" &&
    !(draft.received_anyway || draft.refusal?.received_anyway)
  ) {
    return he.handoverDeliveryNeedReceivedAnyway;
  }
  if (!deliverySignatureSatisfied(draft, opts?.recipientPad)) {
    return he.fieldCompleteNeedSignature;
  }
  return null;
}

export function emptyDeliveryDraft(address?: string | null): HandoverDeliveryDraft {
  return {
    signing_mode: "digital",
    method: "personal_customer",
    recipient: { full_name: "", type: "customer" },
    location: { address: address || "" },
  };
}
