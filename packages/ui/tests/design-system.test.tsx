import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { Button, IconButton } from "../src/Button";
import { cn } from "../src/cn";
import { Badge } from "../src/Display";
import { Alert, Spinner } from "../src/Feedback";
import { Input } from "../src/Field";
import { Breadcrumbs, Pagination } from "../src/Navigation";
import { Drawer } from "../src/Overlay";
import { Tabs } from "../src/TabsHeader";

describe("cn with design-system scales", () => {
  it("keeps a type-scale size next to a text color", () => {
    expect(cn("text-label text-action-fg")).toBe("text-label text-action-fg");
    expect(cn("text-body text-fg-muted")).toBe("text-body text-fg-muted");
  });

  it("still lets a later size override an earlier one", () => {
    expect(cn("text-body", "text-base")).toBe("text-base");
  });
});

describe("Button sizes", () => {
  it("uses the shared tap-target token for the default size", () => {
    render(<Button>שמירה</Button>);
    const btn = screen.getByRole("button", { name: "שמירה" });
    expect(btn.className).toContain("min-h-[var(--tap-target)]");
    expect(btn.className).toContain("text-label");
    expect(btn.className).toContain("text-action-fg");
  });
});

describe("Button link variant", () => {
  it("uses the action-text token (not the raw action fill colour)", () => {
    render(<Button variant="link">צפייה</Button>);
    const btn = screen.getByRole("button", { name: "צפייה" });
    expect(btn.className).toContain("text-action-text");
    expect(btn.className).not.toMatch(/(^|\s)text-action(\s|$)/);
    expect(btn.className).not.toContain("text-action-fg");
    expect(btn.className).toContain("bg-transparent");
    expect(btn.className).toContain("hover:bg-action-subtle");
  });

  it("keeps the tap target, is compact horizontally and keeps the focus ring", () => {
    render(<Button variant="link">צפייה</Button>);
    const btn = screen.getByRole("button", { name: "צפייה" });
    expect(btn.className).toContain("min-h-[var(--tap-target)]");
    expect(btn.className).toContain("min-w-0");
    expect(btn.className).not.toContain("min-w-24");
    expect(btn.className).toContain("focus-visible:outline-focus");
  });

  it("looks muted and inert when disabled", () => {
    render(
      <Button variant="link" disabled>
        צפייה
      </Button>,
    );
    const btn = screen.getByRole("button", { name: "צפייה" });
    expect(btn).toBeDisabled();
    expect(btn.className).toContain("text-fg-muted");
    expect(btn.className).not.toContain("text-action-text");
  });

  it("shows a busy state without changing the link colour when loading", () => {
    render(
      <Button variant="link" loading>
        צפייה
      </Button>,
    );
    const btn = screen.getByRole("button", { name: "צפייה" });
    expect(btn).toHaveAttribute("aria-busy", "true");
    expect(btn).toBeDisabled();
    expect(btn.className).toContain("text-action-text");
  });

  it("does not change the other variants", () => {
    const { rerender } = render(<Button variant="primary">א</Button>);
    expect(screen.getByRole("button", { name: "א" }).className).toContain("bg-action");
    expect(screen.getByRole("button", { name: "א" }).className).not.toContain("text-action-text");
    rerender(<Button variant="secondary">א</Button>);
    expect(screen.getByRole("button", { name: "א" }).className).toContain("min-w-24");
    rerender(<Button variant="ghost">א</Button>);
    expect(screen.getByRole("button", { name: "א" }).className).not.toContain("text-action-text");
  });
});

describe("Spinner (branded SiteSecureLoader)", () => {
  it("renders the branded loader as a decorative mark by default", () => {
    const { container } = render(<Spinner />);
    const svg = container.querySelector("svg");
    expect(svg?.getAttribute("class")).toContain("ss-loader");
    expect(svg?.getAttribute("class")).toContain("size-5");
    expect(svg).toHaveAttribute("aria-hidden", "true");
    expect(container.querySelector("[role='status']")).toBeNull();
  });

  it("keeps the sm / md / lg size API", () => {
    const { container, rerender } = render(<Spinner size="sm" />);
    expect(container.querySelector("svg")?.getAttribute("class")).toContain("size-4");
    rerender(<Spinner size="lg" />);
    expect(container.querySelector("svg")?.getAttribute("class")).toContain("size-8");
  });

  it("stays announced (once) when labelled", () => {
    render(<Spinner label="טוען נתונים" />);
    expect(screen.getByRole("status")).toHaveTextContent("טוען נתונים");
    expect(screen.getAllByRole("status")).toHaveLength(1);
    expect(screen.getByRole("status").querySelector("svg")).toHaveAttribute("aria-hidden", "true");
  });

  it("uses the same branded loader for Button and IconButton loading", () => {
    const { container, rerender } = render(<Button loading>שמירה</Button>);
    expect(container.querySelector("svg")?.getAttribute("class")).toContain("ss-loader");
    rerender(<Button loading loadingLabel="שומר…">שמירה</Button>);
    expect(container.querySelector("svg")?.getAttribute("class")).toContain("ss-loader");
    rerender(<IconButton label="רענון" icon={<svg />} loading />);
    expect(container.querySelector("svg")?.getAttribute("class")).toContain("ss-loader");
    expect(container.querySelectorAll("svg")).toHaveLength(1);
    expect(container.querySelector("button")).toHaveAttribute("aria-busy", "true");
  });
});

describe("IconButton", () => {
  it("is named by its label", () => {
    render(<IconButton label="מחיקת שורה" icon={<svg />} />);
    expect(screen.getByRole("button", { name: "מחיקת שורה" })).toBeInTheDocument();
  });
});

describe("Badge", () => {
  it("defaults to neutral and supports semantic tones", () => {
    const { rerender } = render(<Badge>טיוטה</Badge>);
    expect(screen.getByText("טיוטה").className).toContain("bg-bg-subtle");
    rerender(<Badge tone="success">אושרה</Badge>);
    expect(screen.getByText("אושרה").className).toContain("bg-success-subtle");
  });
});

describe("Alert", () => {
  it("announces danger immediately and info politely", () => {
    const { rerender } = render(<Alert tone="danger" title="השמירה נכשלה" />);
    expect(screen.getByRole("alert")).toHaveTextContent("השמירה נכשלה");
    rerender(<Alert tone="info" title="נשמר כטיוטה" />);
    expect(screen.getByRole("status")).toHaveTextContent("נשמר כטיוטה");
  });

  it("offers a labelled dismiss control only when dismissible", () => {
    let dismissed = false;
    render(<Alert tone="warning" onDismiss={() => (dismissed = true)}>מכסה כמעט מלאה</Alert>);
    fireEvent.click(screen.getByRole("button", { name: "סגור" }));
    expect(dismissed).toBe(true);
  });
});

describe("Input error state", () => {
  it("links the error message and marks the field invalid", () => {
    render(<Input id="phone" label="טלפון" error="מספר לא תקין" />);
    const field = screen.getByLabelText("טלפון");
    expect(field).toHaveAttribute("aria-invalid", "true");
    expect(field).toHaveAttribute("aria-describedby", "phone-error");
    expect(screen.getByRole("alert")).toHaveTextContent("מספר לא תקין");
  });
});

function TabsHarness() {
  const [value, setValue] = useState("a");
  return (
    <div dir="rtl">
      <Tabs
        value={value}
        onChange={setValue}
        tabs={[
          { id: "a", label: "פתוחות" },
          { id: "b", label: "בביצוע" },
          { id: "c", label: "הושלמו" },
        ]}
      />
    </div>
  );
}

describe("Tabs keyboard", () => {
  it("moves forward with ArrowLeft in RTL and keeps one tab in the tab order", () => {
    render(<TabsHarness />);
    const list = screen.getByRole("tablist");
    const tabs = screen.getAllByRole("tab");
    expect(tabs.map((t) => t.tabIndex)).toEqual([0, -1, -1]);
    fireEvent.keyDown(list, { key: "ArrowLeft" });
    expect(screen.getByRole("tab", { name: "בביצוע" })).toHaveAttribute("aria-selected", "true");
    expect(document.activeElement).toBe(screen.getByRole("tab", { name: "בביצוע" }));
    fireEvent.keyDown(list, { key: "End" });
    expect(screen.getByRole("tab", { name: "הושלמו" })).toHaveAttribute("aria-selected", "true");
  });
});

function DrawerHarness() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        תפריט
      </button>
      <Drawer open={open} onClose={() => setOpen(false)} title="ניווט">
        <a href="/app">בית</a>
      </Drawer>
    </>
  );
}

describe("Drawer focus", () => {
  it("moves focus inside on open and back to the trigger on close", () => {
    render(<DrawerHarness />);
    const trigger = screen.getByRole("button", { name: "תפריט" });
    trigger.focus();
    fireEvent.click(trigger);
    expect(screen.getByRole("dialog", { name: "ניווט" })).toContainElement(document.activeElement as HTMLElement);
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(document.activeElement).toBe(trigger);
  });
});

describe("Pagination", () => {
  it("disables previous on the first page and reports position", () => {
    const pages: number[] = [];
    render(<Pagination page={1} pageCount={3} onPageChange={(p) => pages.push(p)} />);
    expect(screen.getByRole("button", { name: "הקודם" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "הבא" }));
    expect(pages).toEqual([2]);
    expect(screen.getByText("עמוד 1 מתוך 3")).toBeInTheDocument();
  });

  it("renders nothing for a single page", () => {
    const { container } = render(<Pagination page={1} pageCount={1} onPageChange={() => {}} />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe("Breadcrumbs", () => {
  it("marks the last crumb as the current page", () => {
    render(<Breadcrumbs items={[{ label: "לקוחות", href: "/app/customers" }, { label: "משפחת כהן" }]} />);
    expect(screen.getByRole("link", { name: "לקוחות" })).toHaveAttribute("href", "/app/customers");
    expect(screen.getByText("משפחת כהן")).toHaveAttribute("aria-current", "page");
  });
});
