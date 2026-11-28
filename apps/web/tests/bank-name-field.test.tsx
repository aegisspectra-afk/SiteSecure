import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { BankNameField } from "../src/components/settings/BankNameField";
import { ISRAELI_BANKS } from "../src/lib/israeli-banks";

function Harness({ initial = "" }: { initial?: string }) {
  const [v, setV] = useState(initial);
  return (
    <>
      <BankNameField id="co-bank" value={v} onChange={setV} />
      <output data-testid="stored">{v}</output>
    </>
  );
}

describe("BankNameField", () => {
  it("lists the Israeli banks and stores the bank name as plain text", () => {
    render(<Harness />);
    const select = screen.getByLabelText("בנק") as HTMLSelectElement;
    const values = Array.from(select.options).map((o) => o.value);
    for (const bank of ISRAELI_BANKS) expect(values).toContain(bank.name);
    expect(new Set(ISRAELI_BANKS.map((b) => b.code)).size).toBe(ISRAELI_BANKS.length);

    fireEvent.change(select, { target: { value: "בנק לאומי" } });
    expect(screen.getByTestId("stored").textContent).toBe("בנק לאומי");
    expect(screen.queryByLabelText("שם הבנק")).toBeNull();
  });

  it("'other' reveals a free-text name field", () => {
    render(<Harness initial="בנק הפועלים" />);
    fireEvent.change(screen.getByLabelText("בנק"), { target: { value: "__other__" } });
    expect(screen.getByTestId("stored").textContent).toBe("");
    fireEvent.change(screen.getByLabelText("שם הבנק"), { target: { value: "בנק קטן" } });
    expect(screen.getByTestId("stored").textContent).toBe("בנק קטן");
  });

  it("keeps an existing value that is not on the list (opens in 'other' mode)", () => {
    render(<Harness initial="בנק ותיק בע״מ" />);
    expect((screen.getByLabelText("בנק") as HTMLSelectElement).value).toBe("__other__");
    expect((screen.getByLabelText("שם הבנק") as HTMLInputElement).value).toBe("בנק ותיק בע״מ");
  });
});
