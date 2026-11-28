import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import tokens from "@site-secure/design-system/tokens.json";

const css = readFileSync(
  resolve(__dirname, "../../../packages/design-system/src/tokens.css"),
  "utf8",
);

function block(selector: string): Record<string, string> {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = new RegExp(`(?:^|\\n)${escaped}\\s*\\{([\\s\\S]*?)\\n\\}`).exec(css);
  if (!match) throw new Error(`block not found: ${selector}`);
  const vars: Record<string, string> = {};
  for (const m of match[1].matchAll(/--([a-z0-9-]+)\s*:\s*([^;]+);/g)) vars[m[1]] = m[2].trim();
  return vars;
}

const camel = (key: string) => key.replace(/-([a-z0-9])/g, (_, c: string) => c.toUpperCase());

function colorMap(vars: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [name, value] of Object.entries(vars)) {
    if (!name.startsWith("color-") || !value.startsWith("#")) continue;
    out[camel(name.slice("color-".length))] = value.toLowerCase();
  }
  return out;
}

function contrast(a: string, b: string): number {
  const lum = (hex: string) => {
    const [r, g, bl] = [1, 3, 5]
      .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
      .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

describe("design tokens — single source of truth", () => {
  const light = colorMap(block("@theme"));
  const dark = colorMap(block(".dark"));

  it("tokens.json light palette mirrors tokens.css", () => {
    for (const [key, value] of Object.entries(tokens.color.light)) {
      expect(light[key], `light.${key}`).toBe(value);
    }
  });

  it("tokens.json dark palette mirrors tokens.css", () => {
    // bg-subtle is derived in CSS (5% ink mixed into bg-1); the JSON carries the resolved hex.
    const derived = block(".dark")["color-bg-subtle"].match(
      /^color-mix\(in srgb,\s*var\(--color-fg\)\s*(\d+)%,\s*var\(--color-bg-1\)\)$/,
    );
    expect(derived, "dark bg-subtle must stay a color-mix of fg into bg-1").not.toBeNull();
    const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
    const pct = Number(derived![1]) / 100;
    const resolved = rgb(dark.bg1).map((v, i) => Math.round(v * (1 - pct) + rgb(dark.fg)[i] * pct));
    dark.bgSubtle = `#${resolved.map((v) => v.toString(16).padStart(2, "0")).join("")}`;

    for (const [key, value] of Object.entries(tokens.color.dark)) {
      expect(dark[key], `dark.${key}`).toBe(value);
    }
  });

  it("navy, accent and primary ramp mirror tokens.css", () => {
    for (const [step, value] of Object.entries(tokens.color.navy)) {
      expect(light[`navy${step}`], `navy-${step}`).toBe(value);
    }
    for (const [step, value] of Object.entries(tokens.color.primaryRamp)) {
      expect(light[`primary${step}`], `primary-${step}`).toBe(value);
    }
    expect(light.accent).toBe(tokens.color.accent);
  });

  it("type scale sizes mirror tokens.css", () => {
    const theme = block("@theme");
    const px = (rem: string) => Math.round(parseFloat(rem) * 16);
    expect(px(theme["text-h1"])).toBe(tokens.type.h1.size);
    expect(px(theme["text-body"])).toBe(tokens.type.body.size);
    expect(px(theme["text-body-sm"])).toBe(tokens.type.bodySm.size);
    expect(px(theme["text-caption"])).toBe(tokens.type.caption.size);
    expect(px(theme["text-label"])).toBe(tokens.type.label.size);
  });

  it("radius scale mirrors tokens.css", () => {
    const theme = block("@theme");
    for (const [key, value] of Object.entries(tokens.radius)) {
      expect(parseInt(theme[`radius-${key}`], 10), `radius-${key}`).toBe(value);
    }
  });

  it("app canvas matches the theme runtime canvas", () => {
    const runtime = readFileSync(resolve(__dirname, "../src/lib/theme.ts"), "utf8");
    expect(runtime).toContain(`LIGHT_CANVAS = "${light.bg0}"`);
    expect(runtime).toContain(`DARK_CANVAS = "${dark.bg0}"`);
  });

  it("mobile raises primary text to ≥17px and touch targets to 48px", () => {
    const mobile = /@media \(max-width: 768px\)\s*\{\s*:root\s*\{([\s\S]*?)\}/.exec(css)?.[1] ?? "";
    expect(mobile).toMatch(/--text-body:\s*1\.0625rem/);
    expect(mobile).toMatch(/--tap-target:\s*48px/);
    expect(tokens.type.caption.size).toBeGreaterThanOrEqual(13);
  });

  it("semantic aliases are re-declared in every theme scope", () => {
    const scopes = /((?::root|\.[a-z-]+),\s*\n)+[^{]*\{\s*\n\s*--color-secondary/.exec(css)?.[0] ?? "";
    for (const scope of [":root", ".dark", ".public-root", ".platform-home"]) {
      expect(scopes, scope).toContain(scope);
    }
  });

  it("text tokens meet WCAG AA on light canvases", () => {
    for (const canvas of [light.bg0, light.bg1, light.bgSubtle]) {
      expect(contrast(light.fg, canvas)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(light.fgMuted, canvas)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(light.fgSubtle, canvas)).toBeGreaterThanOrEqual(4.5);
    }
    expect(contrast(light.actionFg, light.action)).toBeGreaterThanOrEqual(4.5);
  });

  it("text tokens meet WCAG AA on dark surfaces", () => {
    for (const surface of [dark.bg0, dark.bg, dark.bg1, dark.bg2]) {
      expect(contrast(dark.fg, surface)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(dark.fgMuted, surface)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(dark.fgSubtle, surface)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("has no forced-dark auth console left in tokens or app styles", () => {
    const appCss = readFileSync(resolve(__dirname, "../src/styles.css"), "utf8");
    for (const source of [css, appCss]) {
      expect(source).not.toMatch(/\.auth-(console|premium|shell|cta|ready-card)\b/);
      expect(source).not.toMatch(/--color-auth-/);
    }
  });
});
