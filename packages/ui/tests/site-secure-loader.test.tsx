import { render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { Button, IconButton } from "../src/Button";
import { SiteSecureLoader } from "../src/SiteSecureLoader";

const tokensCss = readFileSync(resolve(__dirname, "../../design-system/src/tokens.css"), "utf8");

describe("SiteSecureLoader", () => {
  it("renders a decorative mark when there is no label", () => {
    const { container } = render(<SiteSecureLoader />);
    const svg = container.querySelector("svg");
    expect(svg).toBeInTheDocument();
    expect(svg).toHaveAttribute("aria-hidden", "true");
    expect(svg).toHaveAttribute("focusable", "false");
    expect(screen.queryByRole("status")).toBeNull();
    expect(container.firstElementChild).toBe(svg);
  });

  it.each([
    ["small", "size-4", false],
    ["medium", "size-10", true],
    ["large", "size-16", true],
  ] as const)("renders the %s size", (size, box, hasTrack) => {
    const { container } = render(<SiteSecureLoader size={size} />);
    const svg = container.querySelector("svg");
    expect(svg).toHaveAttribute("data-size", size);
    expect(svg?.getAttribute("class")).toContain(box);
    expect(container.querySelector(".ss-loader__trace")).toBeInTheDocument();
    expect(container.querySelector(".ss-loader__core")).toBeInTheDocument();
    expect(Boolean(container.querySelector(".ss-loader__track"))).toBe(hasTrack);
  });

  it("uses the full shield for large and a diamond frame for small / medium", () => {
    const shield = render(<SiteSecureLoader size="large" />).container.querySelector(".ss-loader__trace");
    const frame = render(<SiteSecureLoader size="small" />).container.querySelector(".ss-loader__trace");
    expect(shield?.getAttribute("d")).not.toBe(frame?.getAttribute("d"));
  });

  it("defaults to the brand tone and supports inheriting the text colour", () => {
    const { container, rerender } = render(<SiteSecureLoader />);
    expect(container.querySelector("svg")?.getAttribute("class")).toContain("ss-loader--brand");
    rerender(<SiteSecureLoader tone="current" />);
    expect(container.querySelector("svg")?.getAttribute("class")).not.toContain("ss-loader--brand");
  });

  it("exposes a single polite live region when labelled", () => {
    render(<SiteSecureLoader size="medium" label="טוענים נתונים..." />);
    const status = screen.getByRole("status");
    expect(status).toHaveTextContent("טוענים נתונים...");
    expect(status).toHaveAttribute("aria-live", "polite");
    expect(screen.getAllByRole("status")).toHaveLength(1);
    expect(status.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
  });

  it("renders the fullscreen layout with wordmark, subtitle, label and stages", () => {
    const { container } = render(
      <SiteSecureLoader variant="fullscreen" size="large" wordmark="SITE SECURE" subtitle="פלטפורמת תפעול אבטחה" label="מאמתים סביבת עבודה...">
        <ol>
          <li>שלב ראשון</li>
        </ol>
      </SiteSecureLoader>,
    );
    const root = screen.getByRole("status");
    expect(root).toHaveAttribute("data-variant", "fullscreen");
    expect(root.className).toContain("min-h-dvh");
    expect(root).toHaveTextContent("SITE SECURE");
    expect(root).toHaveTextContent("פלטפורמת תפעול אבטחה");
    expect(root).toHaveTextContent("מאמתים סביבת עבודה...");
    expect(root).toHaveTextContent("שלב ראשון");
    expect(container.querySelector("svg")?.getAttribute("data-size")).toBe("large");
    expect(screen.getAllByRole("status")).toHaveLength(1);
  });

  it("defaults fullscreen to the large size", () => {
    const { container } = render(<SiteSecureLoader variant="fullscreen" />);
    expect(container.querySelector("svg")).toHaveAttribute("data-size", "large");
  });

  it("emits no invalid DOM attributes or React warnings", () => {
    const errors: unknown[] = [];
    const original = console.error;
    console.error = (...args: unknown[]) => errors.push(args);
    try {
      render(
        <>
          <SiteSecureLoader size="small" />
          <SiteSecureLoader size="medium" label="טוען" className="extra" />
          <SiteSecureLoader variant="fullscreen" wordmark="SITE SECURE" label="טוען" />
        </>,
      );
    } finally {
      console.error = original;
    }
    expect(errors).toEqual([]);
  });
});

describe("SiteSecureLoader reduced motion", () => {
  it("stops the trace and core animations under prefers-reduced-motion", () => {
    const blocks = [...tokensCss.matchAll(/@media \(prefers-reduced-motion: reduce\) \{([\s\S]*?)\n\}/g)].map((m) => m[1]);
    const loaderBlock = blocks.find((b) => b.includes(".ss-loader__trace"));
    expect(loaderBlock).toBeDefined();
    expect(loaderBlock).toContain(".ss-loader__core");
    expect(loaderBlock).toMatch(/animation:\s*none/);
  });

  it("animates only transform / opacity / stroke-dashoffset (cheap, CSS-only)", () => {
    const keyframes = (name: string) => tokensCss.match(new RegExp(`@keyframes ${name} \\{[\\s\\S]*?\\n\\}`))?.[0] ?? "";
    const trace = keyframes("ss-loader-trace");
    const core = keyframes("ss-loader-core");
    expect(trace).toContain("stroke-dashoffset");
    expect(core).toContain("opacity");
    expect(core).toContain("transform");
    for (const css of [trace, core]) expect(css).not.toMatch(/filter|box-shadow|blur|rotate/);
  });
});

describe("Button loading integration", () => {
  it("keeps the label in flow (invisible) so width and height do not change", () => {
    const { rerender } = render(<Button>שמירת טיוטה</Button>);
    const idle = screen.getByRole("button");
    const idleClass = idle.className;
    rerender(<Button loading>שמירת טיוטה</Button>);
    const busy = screen.getByRole("button");
    expect(busy.className.replace(/cursor-not-allowed\s*/, "")).toBe(idleClass);
    const label = screen.getByText("שמירת טיוטה");
    expect(label.className).toContain("invisible");
    const loader = busy.querySelector("svg");
    expect(loader?.getAttribute("class")).toContain("absolute");
    expect(loader?.getAttribute("class")).toContain("size-4");
  });

  it("renders exactly one loader, disabled and aria-busy", () => {
    const { container } = render(<Button loading>שמירה</Button>);
    const btn = screen.getByRole("button");
    expect(container.querySelectorAll("svg")).toHaveLength(1);
    expect(btn).toBeDisabled();
    expect(btn).toHaveAttribute("aria-busy", "true");
    expect(container.querySelector("svg")?.getAttribute("class")).not.toContain("ss-loader--brand");
  });

  it("shows the loading label next to the loader without duplicating it", () => {
    const { container } = render(
      <Button loading loadingLabel="שומר…">
        שמירה
      </Button>,
    );
    expect(screen.getByRole("button", { name: "שומר…" })).toBeDisabled();
    expect(container.querySelectorAll("svg")).toHaveLength(1);
    expect(screen.queryByText("שמירה")).toBeNull();
  });

  it("does not render a loader when idle or merely disabled", () => {
    const { container, rerender } = render(<Button>שמירה</Button>);
    expect(container.querySelector("svg")).toBeNull();
    rerender(<Button disabled>שמירה</Button>);
    expect(container.querySelector("svg")).toBeNull();
    expect(screen.getByRole("button")).toBeDisabled();
    expect(screen.getByRole("button")).not.toHaveAttribute("aria-busy");
  });

  it("IconButton swaps the icon for the loader and keeps its accessible name", () => {
    const { container } = render(<IconButton label="רענון" icon={<svg data-testid="icon" />} loading />);
    expect(screen.queryByTestId("icon")).toBeNull();
    expect(container.querySelectorAll("svg")).toHaveLength(1);
    expect(screen.getByRole("button", { name: "רענון" })).toBeDisabled();
  });
});
