import { readFileSync } from "node:fs";
import path from "node:path";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ThemePicker } from "../src/components/ThemePicker";
import { UserAccountMenu } from "../src/components/UserAccountMenu";
import { he } from "../src/i18n/he";
import {
  THEME_STORAGE_KEY,
  applyDocumentTheme,
  isBrandDarkPath,
  isForcedLightPath,
  parseThemeMode,
  readThemeMode,
  resolveTheme,
  setThemeMode,
  startThemeRuntime,
} from "../src/lib/theme";

function mockScheme(dark: boolean, reduced = false) {
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    configurable: true,
    value: (query: string) => ({
      matches: query.includes("prefers-color-scheme: dark")
        ? dark
        : query.includes("prefers-reduced-motion: reduce")
          ? reduced
          : false,
      media: query,
      onchange: null,
      addListener() {},
      removeListener() {},
      addEventListener() {},
      removeEventListener() {},
      dispatchEvent() {
        return false;
      },
    }),
  });
}

afterEach(() => {
  window.localStorage.removeItem(THEME_STORAGE_KEY);
  document.documentElement.classList.remove("dark", "theme-revealing", "ss-brand-dark");
  delete document.documentElement.dataset.theme;
  delete document.documentElement.dataset.themeMode;
  document.documentElement.style.colorScheme = "";
});

beforeEach(() => {
  window.history.replaceState({}, "", "/app/dashboard");
});

describe("theme helpers", () => {
  it("scopes fixed brand-dark to legal/public paths, not homepage, auth, onboarding, invitations or app shells", () => {
    expect(isBrandDarkPath("/")).toBe(false);
    expect(isBrandDarkPath("/login")).toBe(false);
    expect(isBrandDarkPath("/register")).toBe(false);
    expect(isBrandDarkPath("/forgot-password")).toBe(false);
    expect(isBrandDarkPath("/reset-password")).toBe(false);
    expect(isBrandDarkPath("/verify-email")).toBe(false);
    expect(isBrandDarkPath("/login/")).toBe(false);
    expect(isBrandDarkPath("/onboarding")).toBe(false);
    expect(isBrandDarkPath("/onboarding/")).toBe(false);
    expect(isBrandDarkPath("/invite/abc")).toBe(false);
    expect(isBrandDarkPath("/portal/invite/abc")).toBe(false);
    expect(isBrandDarkPath("/invite")).toBe(true);
    expect(isBrandDarkPath("/portal")).toBe(true);
    expect(isBrandDarkPath("/legal/privacy")).toBe(true);
    expect(isBrandDarkPath("/app")).toBe(false);
    expect(isBrandDarkPath("/app/dashboard")).toBe(false);
    expect(isBrandDarkPath("/admin")).toBe(false);
    expect(isBrandDarkPath("/dev/ui")).toBe(false);
    expect(isForcedLightPath("/public/quotes/tok")).toBe(true);
    expect(isForcedLightPath("/q/tok")).toBe(true);
    expect(isBrandDarkPath("/public/quotes/tok")).toBe(false);
    expect(isBrandDarkPath("/q/tok")).toBe(false);
  });

  it("keeps customer quote pages light even when office theme is dark", () => {
    mockScheme(true);
    window.history.replaceState({}, "", "/public/quotes/demo-token");
    applyDocumentTheme("dark");
    expect(document.documentElement.classList.contains("dark")).toBe(false);
    expect(document.documentElement.classList.contains("ss-brand-dark")).toBe(false);
    expect(document.documentElement.dataset.theme).toBe("light");
    expect(document.documentElement.dataset.themeMode).toBe("dark");
    expect(document.documentElement.style.colorScheme).toBe("light");

    window.history.replaceState({}, "", "/q/demo-token");
    applyDocumentTheme("system");
    expect(document.documentElement.classList.contains("dark")).toBe(false);
    expect(document.documentElement.style.colorScheme).toBe("light");
  });

  it("lets the homepage follow theme mode without ss-brand-dark", () => {
    mockScheme(false);
    window.history.replaceState({}, "", "/");
    applyDocumentTheme("light");
    expect(document.documentElement.classList.contains("ss-brand-dark")).toBe(false);
    expect(document.documentElement.classList.contains("dark")).toBe(false);
    expect(document.documentElement.dataset.theme).toBe("light");
    expect(document.documentElement.style.colorScheme).toBe("light");

    applyDocumentTheme("dark");
    expect(document.documentElement.classList.contains("ss-brand-dark")).toBe(false);
    expect(document.documentElement.classList.contains("dark")).toBe(true);
    expect(document.documentElement.style.colorScheme).toBe("dark");
  });

  it("lets the auth screens and onboarding follow theme mode without ss-brand-dark", () => {
    mockScheme(false);
    window.history.replaceState({}, "", "/onboarding");
    applyDocumentTheme("light");
    expect(document.documentElement.classList.contains("ss-brand-dark")).toBe(false);
    expect(document.documentElement.classList.contains("dark")).toBe(false);
    expect(document.documentElement.style.colorScheme).toBe("light");

    window.history.replaceState({}, "", "/login");
    applyDocumentTheme("light");
    expect(document.documentElement.classList.contains("ss-brand-dark")).toBe(false);
    expect(document.documentElement.classList.contains("dark")).toBe(false);
    expect(document.documentElement.style.colorScheme).toBe("light");

    applyDocumentTheme("dark");
    expect(document.documentElement.classList.contains("ss-brand-dark")).toBe(false);
    expect(document.documentElement.classList.contains("dark")).toBe(true);
    expect(document.documentElement.style.colorScheme).toBe("dark");
  });

  it("lets invitation acceptance follow theme mode without ss-brand-dark", () => {
    mockScheme(false);
    for (const invitePath of ["/invite/abc", "/portal/invite/abc"]) {
      window.history.replaceState({}, "", invitePath);
      applyDocumentTheme("light");
      expect(document.documentElement.classList.contains("ss-brand-dark")).toBe(false);
      expect(document.documentElement.classList.contains("dark")).toBe(false);
      expect(document.documentElement.style.colorScheme).toBe("light");
      applyDocumentTheme("dark");
      expect(document.documentElement.classList.contains("ss-brand-dark")).toBe(false);
      expect(document.documentElement.classList.contains("dark")).toBe(true);
    }
  });

  it("paints a dark html canvas on legal pages without forcing html.dark", () => {
    mockScheme(false);
    window.history.replaceState({}, "", "/legal/privacy");
    applyDocumentTheme("light");
    expect(document.documentElement.classList.contains("ss-brand-dark")).toBe(true);
    expect(document.documentElement.classList.contains("dark")).toBe(false);
    expect(document.documentElement.dataset.theme).toBe("light");
    expect(document.documentElement.style.colorScheme).toBe("dark");

    window.history.replaceState({}, "", "/app/dashboard");
    applyDocumentTheme("light");
    expect(document.documentElement.classList.contains("ss-brand-dark")).toBe(false);
    expect(document.documentElement.classList.contains("dark")).toBe(false);
    expect(document.documentElement.style.colorScheme).toBe("light");
  });

  it("defaults invalid storage to system", () => {
    expect(parseThemeMode(null)).toBe("system");
    expect(parseThemeMode("solarized")).toBe("system");
    expect(parseThemeMode("dark")).toBe("dark");
  });

  it("resolves system from prefers-color-scheme", () => {
    mockScheme(true);
    expect(resolveTheme("system")).toBe("dark");
    mockScheme(false);
    expect(resolveTheme("system")).toBe("light");
    expect(resolveTheme("dark")).toBe("dark");
    expect(resolveTheme("light")).toBe("light");
  });

  it("persists the mode and applies the resolved class before paint logic", () => {
    mockScheme(false);
    setThemeMode("dark");
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe("dark");
    expect(readThemeMode()).toBe("dark");
    expect(document.documentElement.classList.contains("dark")).toBe(true);
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(document.documentElement.dataset.themeMode).toBe("dark");
    expect(document.documentElement.style.colorScheme).toBe("dark");

    setThemeMode("light");
    expect(document.documentElement.classList.contains("dark")).toBe(false);
    expect(document.documentElement.dataset.theme).toBe("light");

    mockScheme(true);
    setThemeMode("system");
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe("system");
    expect(document.documentElement.classList.contains("dark")).toBe(true);
    expect(document.documentElement.dataset.themeMode).toBe("system");
  });

  it("follows OS changes while mode is system, and ignores them when pinned", () => {
    const listeners = new Set<(event: Event) => void>();
    let dark = false;
    Object.defineProperty(window, "matchMedia", {
      writable: true,
      configurable: true,
      value: (query: string) => ({
        get matches() {
          return query.includes("prefers-color-scheme: dark") ? dark : false;
        },
        media: query,
        addEventListener(_type: string, fn: (event: Event) => void) {
          if (query.includes("prefers-color-scheme: dark")) listeners.add(fn);
        },
        removeEventListener(_type: string, fn: (event: Event) => void) {
          listeners.delete(fn);
        },
        addListener() {},
        removeListener() {},
        dispatchEvent() {
          return false;
        },
      }),
    });
    window.localStorage.setItem(THEME_STORAGE_KEY, "system");
    const stop = startThemeRuntime();
    expect(document.documentElement.classList.contains("dark")).toBe(false);
    dark = true;
    listeners.forEach((fn) => fn(new Event("change")));
    expect(document.documentElement.classList.contains("dark")).toBe(true);
    setThemeMode("light");
    dark = true;
    listeners.forEach((fn) => fn(new Event("change")));
    expect(document.documentElement.classList.contains("dark")).toBe(false);
    stop();
  });

  it("does not start a view transition when motion is reduced", () => {
    mockScheme(false, true);
    const start = vi.fn();
    document.startViewTransition = start;
    setThemeMode("dark", { x: 12, y: 20 });
    expect(start).not.toHaveBeenCalled();
    expect(document.documentElement.classList.contains("dark")).toBe(true);
    delete document.startViewTransition;
  });

  it("invokes startViewTransition as a document method", () => {
    mockScheme(false);
    const start = vi.fn(function (this: Document, update?: () => void) {
      if (this !== document) throw new TypeError("Illegal invocation");
      update?.();
      return {
        finished: Promise.resolve(),
        ready: Promise.resolve(),
        updateCallbackDone: Promise.resolve(),
        types: new Set<string>(),
        skipTransition() {},
      };
    }) as unknown as typeof document.startViewTransition;
    document.startViewTransition = start;
    setThemeMode("dark", { x: 12, y: 20 });
    expect(start).toHaveBeenCalledTimes(1);
    expect(document.documentElement.classList.contains("dark")).toBe(true);
    delete document.startViewTransition;
  });
});

describe("theme boot", () => {
  it("inlines persistence and prefers-color-scheme before the app module", () => {
    const html = readFileSync(path.resolve(__dirname, "../index.html"), "utf8");
    const boot = html.split('<div id="root"')[0] ?? "";
    expect(boot).toContain("site-secure-theme");
    expect(boot).toContain("prefers-color-scheme");
    expect(boot).toContain('classList.toggle("dark"');
    expect(boot).toContain("ss-brand-dark");
    expect(boot).toContain("isBrandDarkPath");
    expect(boot).toContain("isForcedLightPath");
    expect(boot).toContain("/public/quotes");
    expect(boot).toContain('var THEMED_AUTH_PREFIXES = ["/invite/", "/portal/invite/"]');
    expect(boot.indexOf("site-secure-theme")).toBeLessThan(boot.indexOf('src="/src/main.tsx"') === -1 ? boot.length : boot.indexOf('src="/src/main.tsx"'));
    expect(html).toContain('meta name="color-scheme"');
    expect(html).toContain("html.ss-brand-dark");
  });
});

describe("theme picker", () => {
  it("exposes light, dark and system as a radiogroup, not a two-state toggle", () => {
    mockScheme(false);
    window.localStorage.setItem(THEME_STORAGE_KEY, "system");
    applyDocumentTheme("system");
    render(<ThemePicker />);
    const group = screen.getByRole("radiogroup", { name: he.themeLabel });
    expect(within(group).getByRole("radio", { name: he.themeLight })).toHaveAttribute("aria-checked", "false");
    expect(within(group).getByRole("radio", { name: he.themeDark })).toHaveAttribute("aria-checked", "false");
    expect(within(group).getByRole("radio", { name: he.themeSystem })).toHaveAttribute("aria-checked", "true");
    const system = within(group).getByRole("radio", { name: he.themeSystem });
    const thumb = group.querySelector("[data-theme-thumb]") as HTMLElement;
    expect(thumb).toBeTruthy();
    expect(thumb.style.width).toBe(`${system.offsetWidth}px`);
    expect(thumb.style.transform).toBe(`translate3d(${system.offsetLeft}px, 0, 0)`);
    fireEvent.click(within(group).getByRole("radio", { name: he.themeDark }));
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe("dark");
    expect(document.documentElement.classList.contains("dark")).toBe(true);
    const dark = within(group).getByRole("radio", { name: he.themeDark });
    expect(thumb.style.width).toBe(`${dark.offsetWidth}px`);
    expect(thumb.style.transform).toBe(`translate3d(${dark.offsetLeft}px, 0, 0)`);
  });

  it("is available in the account menu for every signed-in role", () => {
    mockScheme(false);
    render(
      <UserAccountMenu
        displayName="ilya kerner"
        email="aegisspectra@gmail.com"
        roleKey="technician"
        planKey="solo"
        canSettings={false}
        canSecurity={false}
        onSettings={vi.fn()}
        onSecurity={vi.fn()}
        onSignOut={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: he.userMenu }));
    const panel = screen.getByRole("dialog", { name: he.userMenu });
    const group = within(panel).getByRole("radiogroup", { name: he.themeLabel });
    expect(group).toBeInTheDocument();
    expect(within(group).getByRole("radio", { name: he.themeLight })).toBeInTheDocument();
    expect(within(group).getByRole("radio", { name: he.themeDark })).toBeInTheDocument();
    expect(within(group).getByRole("radio", { name: he.themeSystem })).toBeInTheDocument();
    expect(within(group).queryByText(he.themeLight)).not.toBeInTheDocument();
    expect(within(panel).queryByText(he.themeSystemHint)).not.toBeInTheDocument();
  });
});

describe("dark color system", () => {
  const css = readFileSync(
    path.resolve(__dirname, "../../../packages/design-system/src/tokens.css"),
    "utf8",
  );
  const dark = css.slice(css.indexOf(".dark {"), css.indexOf("html.ss-brand-dark {"));
  const theme = css.slice(css.indexOf("@theme {"), css.indexOf(":root {"));

  it("keeps light brand primary and uses navy layers in dark, not black or full white ink", () => {
    expect(theme).toContain("--color-action: #0b6bcb");
    expect(dark).toContain("--color-bg-0: #0b1220");
    expect(dark).toContain("--color-bg-nav: #111c2e");
    expect(dark).toContain("--color-bg-1: #131f33");
    expect(dark).toContain("--color-bg-2: #17243a");
    expect(dark).toContain("--color-bg: #111c2e");
    expect(dark).toContain("--color-border: #243550");
    expect(dark).toContain("--color-fg: #f4f7fa");
    expect(dark).toContain("--color-fg-muted: #a9b8cc");
    expect(dark).toContain("--color-fg-subtle: #8b9bb0");
    expect(dark).toContain("--color-action: #0b6bcb");
    expect(theme).toContain("--color-action-text: var(--color-action)");
    expect(dark).toMatch(/--color-action-text:\s*color-mix\(in srgb, var\(--color-action\) 60%, var\(--color-fg\)\)/);
    expect(dark).not.toMatch(/--color-bg-0:\s*#000/);
    expect(dark).not.toMatch(/--color-fg:\s*#fff(?:fff)?\b/i);
    expect(dark).not.toMatch(/--color-bg-0:\s*#111827/);
    const layers = ["#0b1220", "#111c2e", "#131f33", "#17243a"];
    expect(new Set(layers).size).toBe(layers.length);
  });

  it("keeps functional color on status tokens, not as a canvas fill", () => {
    expect(dark).toContain("--color-success: #3dbe8c");
    expect(dark).toContain("--color-warning: #d69a2d");
    expect(dark).toContain("--color-danger: #f97066");
    expect(dark).toContain("--color-info: #4d9adc");
    expect(dark).toContain("--color-analytics: #8b7cf6");
    expect(dark).toContain("--color-tech: #22d3ee");
    expect(dark).not.toMatch(/--color-bg-0:\s*#3dbe8c/);
    expect(dark).not.toMatch(/--color-bg-1:\s*#0b6bcb/);
  });

  it("keeps dark bg-subtle visibly distinct from bg-1 / bg-2 without being excessive, light unchanged", () => {
    const hex = (src: string, name: string) => {
      const m = src.match(new RegExp(`${name}:\\s*#([0-9a-f]{6})\\b`, "i"));
      if (!m) throw new Error(`token ${name} not found as a hex value`);
      return [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16));
    };
    const lum = ([r, g, b]: number[]) => {
      const f = (v: number) => {
        const c = v / 255;
        return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      };
      return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
    };
    const ratio = (a: number[], b: number[]) => {
      const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
      return (hi + 0.05) / (lo + 0.05);
    };

    // Light mode: unchanged recessed fill.
    expect(theme).toContain("--color-bg-subtle: #f4f6f9");

    // Dark mode: built from existing tokens (no new hex), 5% ink into bg-1.
    const m = dark.match(/--color-bg-subtle:\s*color-mix\(in srgb,\s*var\(--color-fg\)\s*(\d+)%,\s*var\(--color-bg-1\)\)/);
    expect(m, "dark bg-subtle must be a color-mix of fg into bg-1").not.toBeNull();
    expect(dark).not.toMatch(/--color-bg-subtle:\s*#131f33/i);
    const pct = Number(m![1]) / 100;
    const fg = hex(dark, "--color-fg");
    const bg1 = hex(dark, "--color-bg-1");
    const bg2 = hex(dark, "--color-bg-2");
    const bg0 = hex(dark, "--color-bg-0");
    const subtle = bg1.map((v, i) => Math.round(v * (1 - pct) + fg[i] * pct));

    expect(subtle).not.toEqual(bg1);
    expect(ratio(subtle, bg1)).toBeGreaterThanOrEqual(1.1); // distinguishable on a card
    expect(ratio(subtle, bg2)).toBeGreaterThanOrEqual(1.05); // …and on a popover
    expect(ratio(subtle, bg1)).toBeLessThan(1.4); // not excessively contrasty
    // Layer order of the base surfaces is intact: bg-0 < bg-1 < bg-2.
    expect(lum(bg0)).toBeLessThan(lum(bg1));
    expect(lum(bg1)).toBeLessThan(lum(bg2));
  });

  it("maps chrome to flat page surfaces and popovers to elevated surfaces", () => {
    const styles = readFileSync(path.resolve(__dirname, "../src/styles.css"), "utf8");
    expect(styles).toContain("background-color: var(--color-bg-2)");
    expect(styles).toMatch(/\.ops-sidebar\s*\{[^}]*background:\s*var\(--color-bg\)/s);
    expect(styles).not.toMatch(/\.ops-sidebar\s*\{[^}]*background:\s*var\(--color-bg-1\)/s);
    expect(styles).toMatch(/\.ops-bottom-nav\s*\{[^}]*background-color:\s*var\(--color-bg-nav\)/s);
  });
});
