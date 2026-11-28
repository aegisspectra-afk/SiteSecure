/** D3: hand off public CCTV storage calculator input into the quote wizard after signup. */

import type { PublicStorageInput } from "./public-marketing-api";
import { defaultCctvBuildRequirements, type CctvBuildRequirements } from "./cctv-build-requirements";

export const PUBLIC_CCTV_DRAFT_KEY = "ss.public-cctv-sizing-draft";
export const PUBLIC_CCTV_DRAFT_BACKUP_KEY = "ss.public-cctv-sizing-draft.v1";
const DRAFT_TTL_MS = 24 * 60 * 60 * 1000;
const SIGNUP_INTENT_KEY = "ss.signup-intent.v1";

export type PublicCctvDraft = PublicStorageInput;

type StoredBackupDraft = {
  draft?: PublicCctvDraft;
  saved_at?: number;
};

function isValidDraft(raw: unknown): raw is PublicCctvDraft {
  if (!raw || typeof raw !== "object") return false;
  const candidate = raw as Partial<PublicCctvDraft>;
  return Number(candidate.camera_count) > 0;
}

export function mapPublicStorageToCctvRequirements(input: PublicStorageInput): CctvBuildRequirements {
  const cameras = Math.max(1, Math.floor(Number(input.camera_count) || 1));
  const retention = Math.max(1, Math.floor(Number(input.retention_days) || 14));
  const recordingMode =
    input.recording_mode === "motion"
      ? ("motion" as const)
      : input.recording_mode === "scheduled"
        ? ("scheduled" as const)
        : ("continuous" as const);
  const codec = input.codec === "h264" || input.codec === "h265" ? input.codec : ("" as const);
  const resolutionMp = Number(input.resolution_mp) > 0 ? Number(input.resolution_mp) : 4;
  const base = defaultCctvBuildRequirements({ cameraCount: cameras });
  return {
    ...base,
    cameraCount: cameras,
    ipCameraCount: cameras,
    retentionDays: retention,
    recordingMode,
    resolutionMp,
    codec,
  };
}

export function peekPublicCctvDraft(now = Date.now()): PublicCctvDraft | null {
  if (typeof sessionStorage !== "undefined") {
    try {
      const raw = sessionStorage.getItem(PUBLIC_CCTV_DRAFT_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (isValidDraft(parsed)) return parsed;
      }
    } catch {
      /* ignore sessionStorage read failures */
    }
  }

  if (typeof localStorage !== "undefined") {
    try {
      const backupRaw = localStorage.getItem(PUBLIC_CCTV_DRAFT_BACKUP_KEY);
      if (backupRaw) {
        const parsed = JSON.parse(backupRaw) as StoredBackupDraft;
        const savedAt = typeof parsed?.saved_at === "number" ? parsed.saved_at : NaN;
        if (Number.isFinite(savedAt) && now - savedAt <= DRAFT_TTL_MS && isValidDraft(parsed?.draft)) {
          return parsed.draft;
        }
        localStorage.removeItem(PUBLIC_CCTV_DRAFT_BACKUP_KEY);
      }

      const intentRaw = localStorage.getItem(SIGNUP_INTENT_KEY);
      if (intentRaw) {
        const intentParsed = JSON.parse(intentRaw) as { cctv_draft?: unknown; updated_at?: string };
        const updatedMs = typeof intentParsed?.updated_at === "string" ? Date.parse(intentParsed.updated_at) : NaN;
        if (
          Number.isFinite(updatedMs) &&
          now - updatedMs <= DRAFT_TTL_MS &&
          isValidDraft(intentParsed?.cctv_draft)
        ) {
          return intentParsed.cctv_draft;
        }
      }
    } catch {
      /* ignore localStorage read failures */
    }
  }

  return null;
}

/** Read draft once and clear across both session and cross-tab backup storage. */
export function consumePublicCctvDraft(): CctvBuildRequirements | null {
  const draft = peekPublicCctvDraft();
  if (!draft) return null;
  try {
    if (typeof sessionStorage !== "undefined") {
      sessionStorage.removeItem(PUBLIC_CCTV_DRAFT_KEY);
    }
  } catch {
    /* ignore */
  }
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.removeItem(PUBLIC_CCTV_DRAFT_BACKUP_KEY);
      const intentRaw = localStorage.getItem(SIGNUP_INTENT_KEY);
      if (intentRaw) {
        const parsed = JSON.parse(intentRaw) as Record<string, unknown>;
        if (parsed && typeof parsed === "object" && "cctv_draft" in parsed) {
          delete parsed.cctv_draft;
          localStorage.setItem(SIGNUP_INTENT_KEY, JSON.stringify(parsed));
        }
      }
    }
  } catch {
    /* ignore */
  }
  return mapPublicStorageToCctvRequirements(draft);
}

export function savePublicCctvDraft(input: PublicStorageInput, now = Date.now()): void {
  try {
    if (typeof sessionStorage !== "undefined") {
      sessionStorage.setItem(PUBLIC_CCTV_DRAFT_KEY, JSON.stringify(input));
    }
  } catch {
    /* ignore */
  }
  try {
    if (typeof localStorage !== "undefined") {
      const payload: StoredBackupDraft = { draft: input, saved_at: now };
      localStorage.setItem(PUBLIC_CCTV_DRAFT_BACKUP_KEY, JSON.stringify(payload));
    }
  } catch {
    /* ignore */
  }
}

export function restorePublicCctvDraftIfEmpty(candidate: unknown): PublicCctvDraft | null {
  const existing = peekPublicCctvDraft();
  if (existing) return existing;
  if (!isValidDraft(candidate)) return null;
  savePublicCctvDraft(candidate);
  return candidate;
}
