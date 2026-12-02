import { he } from "../i18n/he";

export function portalQuoteStatusLabel(status: string, isSigned?: boolean): string {
  if (status === "approved" && isSigned) return he.portalQuoteSigned;
  if (status === "approved") return he.portalQuoteApproved;
  if (status === "rejected") return he.portalQuoteRejected;
  if (status === "expired") return he.portalQuoteExpired;
  if (status === "sent" || status === "viewed") return he.portalQuotePending;
  return status;
}

export function portalServiceStatusLabel(status: string): string {
  const key = status.toLowerCase();
  if (key === "open" || key === "new") return he.portalServiceStatusOpen;
  if (key === "in_progress" || key === "assigned" || key === "working") return he.portalServiceStatusInProgress;
  if (key === "scheduled" || key === "visit_scheduled") return he.portalServiceStatusScheduled;
  if (key === "completed" || key === "done" || key === "resolved") return he.portalServiceStatusDone;
  if (key === "closed" || key === "cancelled") return he.portalServiceStatusClosed;
  return status;
}

export function portalSystemTypeLabel(type: string): string {
  switch (type) {
    case "cctv":
      return he.portalSystemTypeCctv;
    case "alarm":
      return he.portalSystemTypeAlarm;
    case "access":
      return he.portalSystemTypeAccess;
    case "intercom":
      return he.portalSystemTypeIntercom;
    case "network":
      return he.portalSystemTypeNetwork;
    default:
      return he.portalSystemTypeOther;
  }
}
