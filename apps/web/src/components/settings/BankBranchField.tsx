import { cn, Input } from "@site-secure/ui";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { he } from "../../i18n/he";
import {
  branchDetail,
  branchLabel,
  filterBranches,
  loadBankBranches,
  type BankBranch,
} from "../../lib/israeli-bank-branches";
import { bankCodeByName } from "../../lib/israeli-banks";

const MAX_VISIBLE = 60;

/**
 * Branch picker that follows the selected bank: searchable list of that bank's branches
 * (by number, name, city or address). Stores the branch NUMBER as plain text — same field
 * as before. For a bank that is not on the list ("other") it stays a plain text input.
 * ARIA combobox + inline listbox (in flow, so it never clips or overflows on mobile).
 */
export function BankBranchField({
  id,
  bankName,
  value,
  onChange,
}: {
  id: string;
  bankName: string;
  value: string;
  onChange: (branch: string) => void;
}) {
  const bankCode = bankCodeByName(bankName);
  if (!bankCode) {
    return (
      <Input
        id={id}
        label={he.companyBankBranch}
        value={value}
        onChange={(ev) => onChange(ev.target.value)}
        className="ltr-meta"
        inputMode="numeric"
      />
    );
  }
  return <BranchCombobox key={bankCode} id={id} bankCode={bankCode} value={value} onChange={onChange} />;
}

function BranchCombobox({
  id,
  bankCode,
  value,
  onChange,
}: {
  id: string;
  bankCode: string;
  value: string;
  onChange: (branch: string) => void;
}) {
  const listId = useId();
  const [branches, setBranches] = useState<BankBranch[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const listRef = useRef<HTMLUListElement>(null);

  useEffect(() => {
    let alive = true;
    loadBankBranches(bankCode).then(
      (list) => alive && setBranches(list),
      () => alive && setFailed(true),
    );
    return () => {
      alive = false;
    };
  }, [bankCode]);

  const selected = branches?.find((b) => b.code === value.trim());
  const matches = useMemo(() => (branches ? filterBranches(branches, query) : []), [branches, query]);
  const visible = matches.slice(0, MAX_VISIBLE);
  const hasClear = value.trim() !== "";
  // option 0 is "clear" when a value is set; real branches follow
  const offset = hasClear ? 1 : 0;
  const optionCount = visible.length + offset;
  const noResults = branches !== null && query.trim() !== "" && matches.length === 0;

  useEffect(() => {
    setActive(0);
  }, [query, open]);

  useEffect(() => {
    if (!open) return;
    listRef.current?.querySelector<HTMLElement>("[data-active='true']")?.scrollIntoView?.({ block: "nearest" });
  }, [active, open]);

  const close = () => {
    setOpen(false);
    setQuery("");
  };

  const pick = (index: number) => {
    if (hasClear && index === 0) onChange("");
    else {
      const b = visible[index - offset];
      if (b) onChange(b.code);
    }
    close();
  };

  // Plain input fallback if the data chunk could not be loaded.
  if (failed) {
    return (
      <Input
        id={id}
        label={he.companyBankBranch}
        value={value}
        onChange={(ev) => onChange(ev.target.value)}
        className="ltr-meta"
        inputMode="numeric"
      />
    );
  }

  const display = open ? query : selected ? branchLabel(selected) : value;

  return (
    <div className="flex min-w-0 flex-col gap-2">
      <Input
        id={id}
        label={he.companyBankBranch}
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={open && optionCount > 0 ? `${listId}-${active}` : undefined}
        autoComplete="off"
        placeholder={he.companyBranchSearch}
        value={display}
        onFocus={() => setOpen(true)}
        onClick={() => setOpen(true)}
        onChange={(ev) => {
          setOpen(true);
          setQuery(ev.target.value);
        }}
        onBlur={() => {
          // nothing matched: keep what was typed (manual branch number), as before
          if (open && noResults) onChange(query.trim());
          close();
        }}
        onKeyDown={(ev) => {
          if (ev.key === "ArrowDown") {
            ev.preventDefault();
            setOpen(true);
            setActive((a) => Math.min(a + 1, Math.max(optionCount - 1, 0)));
          } else if (ev.key === "ArrowUp") {
            ev.preventDefault();
            setActive((a) => Math.max(a - 1, 0));
          } else if (ev.key === "Enter" && open) {
            ev.preventDefault();
            if (optionCount > 0 && !noResults) pick(active);
            else if (noResults) {
              onChange(query.trim());
              close();
            }
          } else if (ev.key === "Escape" && open) {
            ev.preventDefault();
            close();
          }
        }}
      />
      {open ? (
        <ul
          ref={listRef}
          id={listId}
          role="listbox"
          aria-label={he.companyBankBranch}
          className="max-h-72 overflow-y-auto overscroll-contain rounded-[var(--radius-control)] border border-border bg-bg-1"
        >
          {branches === null ? (
            <li role="presentation" className="px-3 py-3 text-body text-fg-muted">
              {he.companyBranchLoading}
            </li>
          ) : null}
          {hasClear ? (
            <Option id={`${listId}-0`} active={active === 0} onPick={() => pick(0)} muted>
              {he.companyBranchClear}
            </Option>
          ) : null}
          {visible.map((b, i) => {
            const detail = branchDetail(b);
            return (
              <Option
                key={b.code}
                id={`${listId}-${i + offset}`}
                active={active === i + offset}
                selected={b.code === value.trim()}
                onPick={() => pick(i + offset)}
              >
                <span className="block font-medium text-fg">{branchLabel(b)}</span>
                {detail ? <span className="block text-body text-fg-muted">{detail}</span> : null}
              </Option>
            );
          })}
          {noResults ? (
            <li role="presentation" className="px-3 py-3 text-body text-fg-muted">
              {he.companyBranchNoResults}
            </li>
          ) : null}
          {matches.length > MAX_VISIBLE ? (
            <li role="presentation" className="px-3 py-3 text-body text-fg-muted">
              {he.companyBranchMore}
            </li>
          ) : null}
        </ul>
      ) : null}
    </div>
  );
}

function Option({
  id,
  active,
  selected,
  muted,
  onPick,
  children,
}: {
  id: string;
  active: boolean;
  selected?: boolean;
  muted?: boolean;
  onPick: () => void;
  children: React.ReactNode;
}) {
  return (
    <li
      id={id}
      role="option"
      aria-selected={selected ?? false}
      data-active={active}
      // mousedown (not click) + preventDefault keeps focus in the input so blur doesn't close first
      onMouseDown={(ev) => {
        ev.preventDefault();
        onPick();
      }}
      className={cn(
        "min-h-[var(--tap-target)] cursor-pointer border-b border-border px-3 py-2 text-body last:border-b-0",
        muted ? "text-fg-muted" : "text-fg",
        active ? "bg-bg-subtle" : "hover:bg-bg-subtle",
        selected && "bg-action-subtle",
      )}
    >
      {children}
    </li>
  );
}
