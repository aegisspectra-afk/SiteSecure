import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { BankBranchField } from "../src/components/settings/BankBranchField";
import { filterBranches, loadBankBranches } from "../src/lib/israeli-bank-branches";
import { ISRAELI_BANKS } from "../src/lib/israeli-banks";

function Harness({ bank, initial = "" }: { bank: string; initial?: string }) {
  const [v, setV] = useState(initial);
  return (
    <>
      <BankBranchField id="co-branch" bankName={bank} value={v} onChange={setV} />
      <output data-testid="stored">{v}</output>
    </>
  );
}

describe("bank branch data", () => {
  it("has at least one branch for every listed bank, with unique branch numbers", async () => {
    for (const bank of ISRAELI_BANKS) {
      const list = await loadBankBranches(bank.code);
      expect(list.length, bank.name).toBeGreaterThan(0);
      expect(new Set(list.map((b) => b.code)).size).toBe(list.length);
    }
  });

  it("filters by number, name, city and multiple tokens", async () => {
    const leumi = await loadBankBranches("10");
    expect(leumi.length).toBeGreaterThan(100);
    const byCity = filterBranches(leumi, "באר שבע");
    expect(byCity.length).toBeGreaterThan(0);
    expect(byCity.every((b) => `${b.code} ${b.name} ${b.city} ${b.address}`.includes("באר"))).toBe(true);
    const sample = leumi[5]!;
    expect(filterBranches(leumi, sample.code).some((b) => b.code === sample.code)).toBe(true);
    expect(filterBranches(leumi, "zzzz-no-such")).toEqual([]);
    expect(filterBranches(leumi, "")).toHaveLength(leumi.length);
  });
});

describe("BankBranchField", () => {
  it("shows only the selected bank's branches, searchable, and stores the branch number", async () => {
    render(<Harness bank="בנק לאומי" />);
    const input = screen.getByRole("combobox", { name: "סניף" });
    fireEvent.focus(input);
    await waitFor(() => expect(screen.getAllByRole("option").length).toBeGreaterThan(5));

    const leumi = await loadBankBranches("10");
    const target = leumi.find((b) => b.city.includes("חיפה")) ?? leumi[0]!;
    fireEvent.change(input, { target: { value: target.city } });
    const options = screen.getAllByRole("option");
    expect(options.length).toBeGreaterThan(0);
    expect(options.length).toBeLessThan(leumi.length);

    fireEvent.mouseDown(screen.getAllByRole("option")[0]!);
    expect(screen.getByTestId("stored").textContent).toMatch(/^\d+$/);
    expect(screen.queryByRole("listbox")).toBeNull();
    expect((input as HTMLInputElement).value).toMatch(/^\d+ · /);
  });

  it("uses a different branch list for a different bank", async () => {
    const { rerender } = render(<BankBranchField id="b" bankName="בנק לאומי" value="" onChange={() => {}} />);
    fireEvent.focus(screen.getByRole("combobox"));
    await waitFor(() => expect(screen.getAllByRole("option").length).toBeGreaterThan(5));
    const leumiFirst = screen.getAllByRole("option")[0]!.textContent;
    rerender(<BankBranchField id="b" bankName="בנק הפועלים" value="" onChange={() => {}} />);
    fireEvent.focus(screen.getByRole("combobox"));
    await waitFor(() => expect(screen.getAllByRole("option")[0]!.textContent).not.toBe(leumiFirst));
  });

  it("supports keyboard selection and clearing", async () => {
    render(<Harness bank="בנק הפועלים" />);
    const input = screen.getByRole("combobox");
    fireEvent.focus(input);
    await waitFor(() => expect(screen.getAllByRole("option").length).toBeGreaterThan(5));
    fireEvent.keyDown(input, { key: "ArrowDown" });
    fireEvent.keyDown(input, { key: "Enter" });
    const stored = screen.getByTestId("stored").textContent;
    expect(stored).toMatch(/^\d+$/);

    fireEvent.focus(input);
    fireEvent.mouseDown(await screen.findByText("נקה בחירה"));
    expect(screen.getByTestId("stored").textContent).toBe("");
  });

  it("keeps typed text when nothing matches (manual branch number)", async () => {
    render(<Harness bank="בנק לאומי" />);
    const input = screen.getByRole("combobox");
    fireEvent.focus(input);
    await waitFor(() => expect(screen.getAllByRole("option").length).toBeGreaterThan(5));
    fireEvent.change(input, { target: { value: "zzz999" } });
    expect(screen.queryAllByRole("option")).toHaveLength(0);
    fireEvent.blur(input);
    expect(screen.getByTestId("stored").textContent).toBe("zzz999");
  });

  it("is a plain text input for an unlisted bank or no bank", () => {
    render(<Harness bank="" initial="123" />);
    expect(screen.queryByRole("combobox")).toBeNull();
    expect((screen.getByLabelText("סניף") as HTMLInputElement).value).toBe("123");
  });
});
