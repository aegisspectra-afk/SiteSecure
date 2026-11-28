import { describe, expect, it, beforeEach, afterEach } from "vitest";
import {
  PUBLIC_CCTV_DRAFT_BACKUP_KEY,
  PUBLIC_CCTV_DRAFT_KEY,
  consumePublicCctvDraft,
  mapPublicStorageToCctvRequirements,
  peekPublicCctvDraft,
  restorePublicCctvDraftIfEmpty,
  savePublicCctvDraft,
} from "../src/lib/public-cctv-draft";

describe("public CCTV draft → wizard handoff", () => {
  beforeEach(() => {
    sessionStorage.clear();
    localStorage.clear();
  });
  afterEach(() => {
    sessionStorage.clear();
    localStorage.clear();
  });

  it("maps calculator input into CCTV requirements", () => {
    const mapped = mapPublicStorageToCctvRequirements({
      camera_count: 12,
      resolution_mp: 4,
      retention_days: 14,
      recording_mode: "motion",
      codec: "h265",
    });
    expect(mapped.cameraCount).toBe(12);
    expect(mapped.retentionDays).toBe(14);
    expect(mapped.recordingMode).toBe("motion");
  });

  it("savePublicCctvDraft round-trips calculator sizing for post-register wizard", () => {
    savePublicCctvDraft({
      camera_count: 12,
      resolution_mp: 4,
      retention_days: 14,
      recording_mode: "motion",
      codec: "h265",
    });
    const req = consumePublicCctvDraft();
    expect(req?.cameraCount).toBe(12);
    expect(req?.retentionDays).toBe(14);
    expect(req?.recordingMode).toBe("motion");
  });

  it("consumes draft once across sessionStorage and localStorage backup", () => {
    savePublicCctvDraft({
      camera_count: 6,
      resolution_mp: 2,
      retention_days: 30,
      recording_mode: "continuous",
      codec: "h264",
    });
    const first = consumePublicCctvDraft();
    expect(first?.cameraCount).toBe(6);
    expect(sessionStorage.getItem(PUBLIC_CCTV_DRAFT_KEY)).toBeNull();
    expect(localStorage.getItem(PUBLIC_CCTV_DRAFT_BACKUP_KEY)).toBeNull();
    expect(consumePublicCctvDraft()).toBeNull();
  });

  it("survives sessionStorage loss (email verification in a new tab) via localStorage backup and user_metadata restore", () => {
    savePublicCctvDraft({
      camera_count: 16,
      resolution_mp: 5,
      retention_days: 21,
      recording_mode: "scheduled",
      codec: "h265",
    });
    sessionStorage.clear();
    expect(peekPublicCctvDraft()?.camera_count).toBe(16);
    const consumed = consumePublicCctvDraft();
    expect(consumed?.cameraCount).toBe(16);
    expect(consumed?.recordingMode).toBe("scheduled");

    const restored = restorePublicCctvDraftIfEmpty({
      camera_count: 24,
      resolution_mp: 4,
      retention_days: 30,
      recording_mode: "continuous",
      codec: "h265",
    });
    expect(restored?.camera_count).toBe(24);
    expect(consumePublicCctvDraft()?.cameraCount).toBe(24);
  });
});
