import type { CustomerOut, SiteOut } from "@site-secure/api-client";
import { Button, Input, Status, Table, TBody, TD, TH, THead, TR } from "@site-secure/ui";
import { Link } from "@tanstack/react-router";
import { ChevronLeft, Plus, Search, X } from "lucide-react";
import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react";
import { he } from "../../i18n/he";
import type { PlanQuotaNotice } from "../../lib/plan-quota";
import { PlanQuotaAlert } from "../billing/PlanQuotaAlert";
import {
  activeFilterCount,
  customerInitials,
  customerStatusLabel,
  customerStatusTone,
  customerTypeLabel,
  filterDirectoryByQuery,
  filterDirectoryRows,
  formatCustomerMeta,
  summarizeDirectory,
  type CustomerDirectoryFilter,
  type CustomerDirectoryRow,
  type CustomerDirectorySummary,
} from "../../lib/customer-directory";

function useDebounced<T>(value: T, delay = 280): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const id = window.setTimeout(() => setDebounced(value), delay);
    return () => window.clearTimeout(id);
  }, [value, delay]);
  return debounced;
}

export function CustomerDirectoryHeader({
  summary,
}: {
  summary?: CustomerDirectorySummary | null;
}) {
  return (
    <header className="customer-dir-header">
      <div className="min-w-0">
        <h1 className="customer-dir-title">{he.customersTitle}</h1>
        <p className="customer-dir-lead">{he.customersLead}</p>
        {summary ? (
          <p className="customer-dir-count" data-testid="customers-count">
            {he.customerDirectoryCount(summary.total)}
          </p>
        ) : null}
      </div>
    </header>
  );
}

export function CustomerDirectoryMetrics({ summary }: { summary: CustomerDirectorySummary }) {
  const cards = [
    { id: "active", label: he.customerDirectoryActive, value: summary.active },
    { id: "leads", label: he.customerDirectoryLeadAttention, value: summary.leadsNeedingAttention },
  ];
  return (
    <div className="customer-dir-metrics" role="group" aria-label={he.customerDirectoryMetrics}>
      {cards.map((card) => (
        <div key={card.id} className="customer-dir-metric">
          <p className="customer-dir-metric-value tabular-nums">{card.value}</p>
          <p className="customer-dir-metric-label">{card.label}</p>
        </div>
      ))}
    </div>
  );
}

export function CustomerDirectoryToolbar({
  query,
  onQueryChange,
  onClearSearch,
  filter,
  onFilterChange,
  canCreate,
  creating,
  onToggleCreate,
  canExport = false,
  exportBusy = false,
  onExport,
  canImport = false,
  importBusy = false,
  onImportFile,
}: {
  query: string;
  onQueryChange: (value: string) => void;
  onClearSearch: () => void;
  filter: CustomerDirectoryFilter;
  onFilterChange: (next: CustomerDirectoryFilter) => void;
  canCreate: boolean;
  creating: boolean;
  onToggleCreate: () => void;
  canExport?: boolean;
  exportBusy?: boolean;
  onExport?: () => void;
  canImport?: boolean;
  importBusy?: boolean;
  onImportFile?: (file: File) => void;
}) {
  return (
    <div className="customer-dir-toolbar">
      <CustomerDirectorySearch value={query} onChange={onQueryChange} onClear={onClearSearch} />
      <CustomerDirectoryFilters filter={filter} onChange={onFilterChange} />
      {canExport && onExport ? (
        <Button
          type="button"
          variant="secondary"
          data-testid="customers-export"
          aria-label={he.exportCsvCustomers}
          disabled={exportBusy}
          loading={exportBusy}
          onClick={onExport}
        >
          {he.exportCsv}
        </Button>
      ) : null}
      {canImport && onImportFile ? (
        <label className="inline-flex min-h-11 cursor-pointer items-center rounded-[var(--radius-control)] border border-border px-3 text-sm text-fg">
          {importBusy ? he.loading : he.customersImport}
          <input
            type="file"
            accept=".csv,text/csv"
            className="sr-only"
            data-testid="customers-import"
            disabled={importBusy}
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) onImportFile(file);
            }}
          />
        </label>
      ) : null}
      {canCreate ? (
        <Button
          type="button"
          variant={creating ? "secondary" : "primary"}
          data-testid="customers-create-toggle"
          onClick={onToggleCreate}
        >
          {creating ? (
            he.cancel
          ) : (
            <>
              <Plus aria-hidden />
              {he.customersCreate}
            </>
          )}
        </Button>
      ) : null}
    </div>
  );
}

export function CustomerDirectorySearch({
  value,
  onChange,
  onClear,
}: {
  value: string;
  onChange: (value: string) => void;
  onClear: () => void;
}) {
  return (
    <div className="customer-dir-search">
      <Search className="customer-dir-search-icon" aria-hidden />
      <input
        id="customer-directory-search"
        data-testid="customers-search"
        className="customer-dir-search-input"
        value={value}
        onChange={(ev) => onChange(ev.target.value)}
        placeholder={he.customerDirectorySearchPlaceholder}
        aria-label={he.customerDirectorySearchPlaceholder}
        autoComplete="off"
      />
      {value ? (
        <button type="button" className="customer-dir-search-clear" onClick={onClear} aria-label={he.customerDirectoryClearSearch}>
          <X className="size-4" aria-hidden />
        </button>
      ) : null}
    </div>
  );
}

export function CustomerDirectoryFilters({
  filter,
  onChange,
}: {
  filter: CustomerDirectoryFilter;
  onChange: (next: CustomerDirectoryFilter) => void;
}) {
  const [open, setOpen] = useState(false);
  const count = activeFilterCount(filter);

  return (
    <div className="customer-dir-filters">
      <Button type="button" variant="secondary" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
        {he.customerDirectoryFilter}
        {count > 0 ? <span className="customer-dir-filter-badge">{count}</span> : null}
      </Button>
      {open ? (
        <div className="customer-dir-filter-panel">
          <label className="customer-dir-filter-row">
            <span>{he.status}</span>
            <select
              value={filter.status ?? ""}
              onChange={(ev) => onChange({ ...filter, status: ev.target.value || undefined })}
            >
              <option value="">{he.all}</option>
              <option value="active">{he.customer360StatusActive}</option>
              <option value="archived">{he.customer360StatusArchived}</option>
              <option value="inactive">{he.customer360StatusInactive}</option>
            </select>
          </label>
          <label className="customer-dir-filter-row">
            <span>{he.customer360CustomerType}</span>
            <select value={filter.type ?? ""} onChange={(ev) => onChange({ ...filter, type: ev.target.value || undefined })}>
              <option value="">{he.all}</option>
              <option value="private">{he.customer360TypePrivate}</option>
              <option value="business">{he.customer360TypeBusiness}</option>
            </select>
          </label>
          <label className="customer-dir-check">
            <input
              type="checkbox"
              checked={Boolean(filter.hasSites)}
              onChange={(ev) => onChange({ ...filter, hasSites: ev.target.checked || undefined })}
            />
            {he.customerDirectoryFilterHasSites}
          </label>
          <label className="customer-dir-check">
            <input
              type="checkbox"
              checked={Boolean(filter.hasOpenQuotes)}
              onChange={(ev) => onChange({ ...filter, hasOpenQuotes: ev.target.checked || undefined })}
            />
            {he.customerDirectoryFilterHasQuotes}
          </label>
          <label className="customer-dir-check">
            <input
              type="checkbox"
              checked={Boolean(filter.hasProjects)}
              onChange={(ev) => onChange({ ...filter, hasProjects: ev.target.checked || undefined })}
            />
            {he.customerDirectoryFilterHasProjects}
          </label>
          <label className="customer-dir-check">
            <input
              type="checkbox"
              checked={Boolean(filter.hasService)}
              onChange={(ev) => onChange({ ...filter, hasService: ev.target.checked || undefined })}
            />
            {he.customerDirectoryFilterHasService}
          </label>
          <label className="customer-dir-check">
            <input
              type="checkbox"
              checked={Boolean(filter.hasLeadAttention)}
              onChange={(ev) => onChange({ ...filter, hasLeadAttention: ev.target.checked || undefined })}
            />
            {he.customerDirectoryFilterHasLeadAttention}
          </label>
          {count > 0 ? (
            <Button type="button" variant="ghost" onClick={() => onChange({})}>
              {he.customerDirectoryClearFilters}
            </Button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

export function CustomerAvatar({ name }: { name: string }) {
  return (
    <span className="customer-dir-avatar is-sm" aria-hidden>
      {customerInitials(name)}
    </span>
  );
}

function customerContactLine(customer: CustomerDirectoryRow): ReactNode {
  const parts: ReactNode[] = [];
  parts.push(<span key="type">{customerTypeLabel(customer.type)}</span>);
  if (customer.phone) {
    parts.push(
      <span key="phone" className="ltr-meta" dir="ltr">
        {customer.phone}
      </span>,
    );
  }
  if (customer.email) {
    parts.push(
      <span key="email" className="ltr-meta" dir="ltr">
        {customer.email}
      </span>,
    );
  }
  return (
    <span className="customer-dir-row-contact-inline">
      {parts.map((part, index) => (
        <span key={index} className="customer-dir-row-contact-part">
          {index > 0 ? <span aria-hidden> · </span> : null}
          {part}
        </span>
      ))}
    </span>
  );
}

export function CustomerRow({ customer }: { customer: CustomerDirectoryRow }) {
  const meta = formatCustomerMeta(customer.counts);
  return (
    <Link
      to="/app/customers/$customerId"
      params={{ customerId: customer.id }}
      className="customer-dir-row"
      data-testid="customer-open"
    >
      <CustomerAvatar name={customer.display_name} />
      <div className="customer-dir-row-main">
        <div className="customer-dir-row-top">
          <span className="customer-dir-row-name">{customer.display_name}</span>
          <Status label={customerStatusLabel(customer.status)} tone={customerStatusTone(customer.status)} />
        </div>
        <p className="customer-dir-row-sub">
          {customerContactLine(customer)}
          {meta ? (
            <>
              <span aria-hidden> · </span>
              <span>{meta}</span>
            </>
          ) : null}
        </p>
        {customer.counts.leadsNeedingAttention > 0 ? (
          <p className="customer-dir-row-lead">
            {he.customerDirectoryLeadNeedsAttention(customer.counts.leadsNeedingAttention)}
          </p>
        ) : null}
      </div>
      <ChevronLeft className="customer-dir-row-chevron" aria-hidden />
    </Link>
  );
}

export function CustomerMobileCard({ customer }: { customer: CustomerOut }) {
  return (
    <article className="customer-dir-mobile-card">
      <CustomerAvatar name={customer.display_name} />
      <p>{customer.display_name}</p>
      {customer.phone ? (
        <p className="ltr-meta" dir="ltr">
          {customer.phone}
        </p>
      ) : null}
      <Link
        to="/app/customers/$customerId"
        params={{ customerId: customer.id }}
        data-testid="customer-open"
      >
        {he.customerDirectoryOpen}
      </Link>
    </article>
  );
}

export function CustomerDirectoryDesktopTable({ rows }: { rows: CustomerDirectoryRow[] }) {
  return (
    <div className="customer-dir-desktop-table" data-testid="customers-desktop-table">
      <Table>
        <THead>
          <TR>
            <TH>{he.name}</TH>
            <TH>{he.phone}</TH>
            <TH>{he.email}</TH>
            <TH>{he.status}</TH>
            <TH>{he.overviewTitle}</TH>
          </TR>
        </THead>
        <TBody>
          {rows.map((customer) => (
            <TR key={customer.id}>
              <TD>
                <Link
                  to="/app/customers/$customerId"
                  params={{ customerId: customer.id }}
                  className="font-medium text-fg hover:underline"
                  data-testid="customer-open"
                >
                  {customer.display_name}
                </Link>
                <p className="mt-0.5 text-xs text-fg-muted">{customerTypeLabel(customer.type)}</p>
              </TD>
              <TD>
                {customer.phone ? (
                  <span className="ltr-meta" dir="ltr">
                    {customer.phone}
                  </span>
                ) : (
                  "—"
                )}
              </TD>
              <TD>
                {customer.email ? (
                  <span className="ltr-meta" dir="ltr">
                    {customer.email}
                  </span>
                ) : (
                  "—"
                )}
              </TD>
              <TD>
                <Status label={customerStatusLabel(customer.status)} tone={customerStatusTone(customer.status)} />
              </TD>
              <TD>
                <span className="text-xs text-fg-muted">{formatCustomerMeta(customer.counts)}</span>
              </TD>
            </TR>
          ))}
        </TBody>
      </Table>
    </div>
  );
}

export function CustomerDirectorySkeleton() {
  return (
    <div className="customer-dir-list" aria-busy="true" aria-label={he.loading} data-testid="customers-loading">
      {Array.from({ length: 4 }).map((_, index) => (
        <div key={index} className="customer-dir-skeleton-row">
          <span className="customer-dir-skeleton-avatar" />
          <div className="customer-dir-skeleton-lines">
            <span className="customer-dir-skeleton-line is-lg" />
            <span className="customer-dir-skeleton-line is-md" />
            <span className="customer-dir-skeleton-line is-sm" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function CustomerDirectoryEmpty({
  canCreate,
  onCreate,
}: {
  canCreate: boolean;
  onCreate: () => void;
}) {
  return (
    <div className="customer-dir-empty" data-testid="customers-empty">
      <p className="customer-dir-empty-title">{he.customerDirectoryEmptyTitle}</p>
      <p className="customer-dir-empty-body">{he.customerDirectoryEmptyBody}</p>
      {canCreate ? (
        <Button type="button" className="mt-4" data-testid="customers-empty-create" onClick={onCreate}>
          <Plus aria-hidden />
          {he.customersCreate}
        </Button>
      ) : null}
    </div>
  );
}

export function CustomerDirectorySearchEmpty({ onClear }: { onClear: () => void }) {
  return (
    <div className="customer-dir-empty" data-testid="customers-filtered-empty">
      <p className="customer-dir-empty-title">{he.customerDirectorySearchEmptyTitle}</p>
      <p className="customer-dir-empty-body">{he.customerDirectorySearchEmptyBody}</p>
      <Button type="button" variant="secondary" className="mt-4" onClick={onClear}>
        {he.customerDirectoryClearSearchAndFilters}
      </Button>
    </div>
  );
}

export function CustomerCreateForm({
  open,
  pending,
  error,
  quotaNotice,
  workspaceId,
  name,
  email,
  phone,
  onName,
  onEmail,
  onPhone,
  onSubmit,
}: {
  open: boolean;
  pending: boolean;
  error: string | null;
  quotaNotice?: PlanQuotaNotice | null;
  workspaceId?: string | null;
  name: string;
  email: string;
  phone: string;
  onName: (v: string) => void;
  onEmail: (v: string) => void;
  onPhone: (v: string) => void;
  onSubmit: (ev: FormEvent) => void;
}) {
  if (!open) return null;
  return (
    <form className="customer-dir-create ops-card p-4" data-testid="customers-create-form" onSubmit={onSubmit}>
      <div className="grid gap-3 sm:grid-cols-3">
        <Input id="customer-name" label={he.name} value={name} onChange={(ev) => onName(ev.target.value)} required data-autofocus />
        <Input id="customer-email" label={he.email} value={email} onChange={(ev) => onEmail(ev.target.value)} />
        <Input id="customer-phone" label={he.phone} value={phone} onChange={(ev) => onPhone(ev.target.value)} />
      </div>
      <PlanQuotaAlert
        notice={quotaNotice}
        fallbackError={error}
        workspaceId={workspaceId}
        className="mt-3"
      />
      <div className="mt-4 flex justify-end">
        <Button type="submit" loading={pending} disabled={!name.trim() || pending}>
          {he.save}
        </Button>
      </div>
    </form>
  );
}

export function CustomerDirectoryList({
  rows,
  loading,
  query,
  filter,
  canCreate,
  onCreate,
  onClearSearch,
}: {
  rows: CustomerDirectoryRow[];
  loading: boolean;
  query: string;
  filter: CustomerDirectoryFilter;
  canCreate: boolean;
  onCreate: () => void;
  onClearSearch: () => void;
}) {
  if (loading) return <CustomerDirectorySkeleton />;
  if (!rows.length && (query.trim() || activeFilterCount(filter) > 0)) {
    return <CustomerDirectorySearchEmpty onClear={onClearSearch} />;
  }
  if (!rows.length) return <CustomerDirectoryEmpty canCreate={canCreate} onCreate={onCreate} />;
  return (
    <div className="customer-dir-results">
      <div className="customer-dir-list" data-testid="customers-mobile-list">
        {rows.map((customer) => (
          <CustomerRow key={customer.id} customer={customer} />
        ))}
      </div>
      <CustomerDirectoryDesktopTable rows={rows} />
    </div>
  );
}

export function useCustomerDirectorySearch(initial = "") {
  const [query, setQuery] = useState(initial);
  const debounced = useDebounced(query);
  return { query, setQuery, debouncedQuery: debounced };
}

export function useCustomerDirectoryView(
  rows: CustomerDirectoryRow[],
  filter: CustomerDirectoryFilter,
  opts: { query?: string; sites?: SiteOut[] } = {},
) {
  const filtered = useMemo(() => {
    const byFilter = filterDirectoryRows(rows, filter);
    return filterDirectoryByQuery(byFilter, opts.query ?? "", opts.sites ?? []);
  }, [rows, filter, opts.query, opts.sites]);
  const summary = useMemo(() => summarizeDirectory(rows), [rows]);
  return { filtered, summary };
}

export type { CustomerOut };
