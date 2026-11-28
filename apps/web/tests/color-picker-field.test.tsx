import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { ColorPickerField } from "../src/components/settings/ColorPickerField";
import { BRAND_COLOR_PRESETS, isHexColor, readableOn } from "../src/lib/brand-colors";

function Harness({ initial, clearable }: { initial: string; clearable?: boolean }) {
  const [v, setV] = useState(initial);
  return (
    <>
      <ColorPickerField id="co-primary" label="צבע מותג ראשי" value={v} onChange={setV} clearable={clearable} />
      <output data-testid="stored">{v}</output>
    </>
  );
}

describe("brand colour helpers", () => {
  it("presets are valid #RRGGBB (the backend contract) and unique", () => {
    for (const hex of BRAND_COLOR_PRESETS) expect(isHexColor(hex)).toBe(true);
    expect(new Set(BRAND_COLOR_PRESETS).size).toBe(BRAND_COLOR_PRESETS.length);
    expect(isHexColor("#fff")).toBe(false);
    expect(isHexColor("blue")).toBe(false);
  });

  it("picks a readable check colour", () => {
    expect(readableOn("#111827")).toBe("#ffffff");
    expect(readableOn("#ffffff")).toBe("#000000");
    expect(readableOn("#ffeb3b")).toBe("#000000");
    expect(readableOn("nope")).toBe("#000000");
  });
});

describe("ColorPickerField", () => {
  it("selects a preset without typing a hex code", () => {
    render(<Harness initial="#1c4e80" />);
    expect(screen.queryByRole("textbox")).toBeNull();
    const radios = screen.getAllByRole("radio");
    expect(radios).toHaveLength(BRAND_COLOR_PRESETS.length);
    expect(screen.getByRole("radio", { name: "כחול כהה" }).getAttribute("aria-checked")).toBe("true");

    fireEvent.click(screen.getByRole("radio", { name: "ירוק" }));
    expect(screen.getByTestId("stored").textContent).toBe("#15803d");
    expect(screen.getByRole("radio", { name: "ירוק" }).getAttribute("aria-checked")).toBe("true");
    expect(screen.getByRole("radio", { name: "כחול כהה" }).getAttribute("aria-checked")).toBe("false");
  });

  it("native picker sets a custom colour as lowercase #rrggbb", () => {
    render(<Harness initial="#1c4e80" />);
    const picker = screen.getByLabelText(/בחירת צבע אחר/) as HTMLInputElement;
    expect(picker.type).toBe("color");
    fireEvent.change(picker, { target: { value: "#ABCDEF" } });
    expect(screen.getByTestId("stored").textContent).toMatch(/^#[0-9a-f]{6}$/);
    expect(screen.getAllByRole("radio").every((r) => r.getAttribute("aria-checked") === "false")).toBe(true);
  });

  it("optional colour starts empty and can be cleared", () => {
    render(<Harness initial="" clearable />);
    expect(screen.getByText("לא נבחר")).toBeTruthy();
    expect(screen.queryByText("נקה צבע")).toBeNull();
    fireEvent.click(screen.getByRole("radio", { name: "אדום" }));
    expect(screen.getByTestId("stored").textContent).toBe("#b91c1c");
    fireEvent.click(screen.getByText("נקה צבע"));
    expect(screen.getByTestId("stored").textContent).toBe("");
  });
});
