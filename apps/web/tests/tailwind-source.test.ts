import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Guard for Phase 1.2.1: Tailwind v4 resolves `@source` relative to the CSS file that declares it.
 * `apps/web/src/styles.css` once pointed at `../../packages/ui/src` (→ `apps/packages/ui/src`, which
 * does not exist), so utilities used only by `@site-secure/ui` primitives were never generated.
 */
const repoRoot = resolve(__dirname, "../../..");
const uiSrc = resolve(repoRoot, "packages/ui/src");

const apps = [
  { name: "web", css: resolve(repoRoot, "apps/web/src/styles.css") },
  { name: "ssp", css: resolve(repoRoot, "apps/ssp/src/styles.css") },
  { name: "WorkForce", css: resolve(repoRoot, "apps/WorkForce/src/styles.css") },
];

function sources(cssPath: string): string[] {
  const css = readFileSync(cssPath, "utf8");
  return [...css.matchAll(/^\s*@source\s+["']([^"']+)["']\s*;/gm)].map((m) => m[1]);
}

describe("Tailwind @source for @site-secure/ui", () => {
  it("the UI package source exists where this test expects it", () => {
    expect(existsSync(resolve(uiSrc, "Button.tsx"))).toBe(true);
  });

  for (const app of apps) {
    it(`${app.name}: @source resolves to the real packages/ui/src directory`, () => {
      const resolved = sources(app.css).map((rel) => resolve(dirname(app.css), rel));
      expect(resolved, `${app.name} must declare @source for packages/ui/src`).toContain(uiSrc);
      for (const dir of resolved.filter((d) => d.replace(/\\/g, "/").endsWith("packages/ui/src"))) {
        expect(existsSync(dir), `${dir} must exist`).toBe(true);
      }
    });
  }
});
