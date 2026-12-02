import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const root = resolve(import.meta.dirname, "..");

function read(rel: string) {
  return readFileSync(resolve(root, rel), "utf8");
}

describe("customer portal Phase 2 shell", () => {
  it("uses bottom nav with at most 4 primary tabs plus More", () => {
    const shell = read("src/components/portal/PortalShell.tsx");
    expect(shell).toContain("PRIMARY_NAV");
    expect(shell).toContain("portalSectionMore");
    expect(shell).toContain("fixed inset-x-0 bottom-0");
    expect(shell).toContain("/portal/systems");
    expect(shell).toContain("/portal/documents");
    expect(shell).toContain("/portal/profile");
    expect(shell).toContain('to: "/portal"');
    expect(shell).toContain('to: "/portal/quotes"');
    expect(shell).toContain('to: "/portal/service"');
  });

  it("dashboard greets the customer in Hebrew", () => {
    const home = read("src/routes/portal/index.tsx");
    expect(home).toContain("portalDashHello");
    expect(home).toContain("portalDashSubtitle");
  });

  it("systems documents and profile routes exist", () => {
    expect(read("src/routes/portal/systems.tsx")).toContain("portalSectionSystems");
    expect(read("src/routes/portal/documents.tsx")).toContain("getPortalDocumentUrl");
    expect(read("src/routes/portal/profile.tsx")).toContain("portalProfileReadonlyHint");
  });

  it("post-sign offer calls secure portal-offer endpoint", () => {
    const page = read("src/routes/public/quotes/$token.tsx");
    expect(page).toContain("requestPublicPortalOffer");
    expect(page).toContain("cqxPortalOfferSkip");
  });
});
