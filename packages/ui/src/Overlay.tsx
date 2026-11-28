import { X } from "lucide-react";
import {
  type ReactNode,
  useEffect,
  useId,
  useRef,
  useState,
  type ButtonHTMLAttributes,
} from "react";
import { createPortal } from "react-dom";
import { cn } from "./cn";

export function Modal({
  open,
  onClose,
  title,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) el.showModal();
    if (!open && el.open) el.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      className="fixed inset-x-0 bottom-0 top-auto m-0 max-h-[90dvh] w-full max-w-none overflow-y-auto rounded-t-[20px] rounded-b-none border border-border bg-bg-2 p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] text-fg shadow-modal backdrop:bg-scrim sm:relative sm:inset-auto sm:m-auto sm:max-w-md sm:rounded-[var(--radius-panel)] sm:p-6"
      onClose={onClose}
    >
      <div className="mb-4 flex items-start justify-between gap-4">
        <h2 id={titleId} className="text-h3 text-fg">
          {title}
        </h2>
        <button
          type="button"
          className="-me-2 -mt-2 inline-flex min-h-12 min-w-12 items-center justify-center rounded-[var(--radius-control)] p-2 text-fg-muted transition-colors duration-[var(--duration-fast)] hover:bg-bg-subtle hover:text-fg focus-visible:outline-2 focus-visible:outline-focus"
          aria-label="סגור"
          onClick={onClose}
        >
          <X className="size-4" aria-hidden />
        </button>
      </div>
      {children}
    </dialog>
  );
}

const FOCUSABLE =
  'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

export function Drawer({
  open,
  onClose,
  title,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
}) {
  const panelRef = useRef<HTMLElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const titleId = useId();
  useEffect(() => {
    if (!open) return;
    const returnTo = document.activeElement as HTMLElement | null;
    panelRef.current?.querySelector<HTMLElement>(FOCUSABLE)?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCloseRef.current();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      returnTo?.focus?.();
    };
  }, [open]);
  if (!open) return null;
  return createPortal(
    <div className="fixed inset-0 z-50">
      <button
        type="button"
        tabIndex={-1}
        className="absolute inset-0 bg-scrim"
        aria-label="סגור תפריט"
        onClick={onClose}
      />
      <aside
        ref={panelRef}
        className="absolute inset-y-0 start-0 flex w-[min(100%,20rem)] flex-col bg-bg-nav pb-[env(safe-area-inset-bottom,0px)] shadow-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <div className="flex items-center justify-between gap-2 border-b border-border py-1 ps-4 pe-1">
          <h2 id={titleId} className="text-h4 text-fg">
            {title}
          </h2>
          <button
            type="button"
            className="inline-flex size-[var(--tap-target)] items-center justify-center rounded-[var(--radius-control)] text-fg-muted transition-colors duration-[var(--duration-fast)] hover:bg-bg-subtle hover:text-fg focus-visible:outline-2 focus-visible:outline-focus"
            aria-label="סגור"
            onClick={onClose}
          >
            <X className="size-4" aria-hidden />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-4">{children}</div>
      </aside>
    </div>,
    document.body,
  );
}

export function Dropdown({
  label,
  menuLabel,
  menuClassName,
  children,
}: {
  label: ReactNode;
  menuLabel?: string;
  menuClassName?: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [coords, setCoords] = useState<{ top: number; left: number; width: number } | null>(null);

  useEffect(() => {
    if (!open) return;
    const place = () => {
      const el = trigger.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const menuWidth = Math.max(176, rect.width);
      const left = Math.min(
        Math.max(8, rect.right - menuWidth),
        window.innerWidth - menuWidth - 8,
      );
      const top = Math.min(rect.bottom + 4, window.innerHeight - 12);
      setCoords({ top, left, width: menuWidth });
    };
    place();
    const onDoc = (e: MouseEvent | TouchEvent) => {
      const t = e.target as Node;
      if (wrap.current?.contains(t)) return;
      if (trigger.current?.contains(t)) return;
      const menu = document.getElementById("ss-dropdown-portal");
      if (menu?.contains(t)) return;
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("touchstart", onDoc);
    window.addEventListener("keydown", onKey);
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("touchstart", onDoc);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open]);

  return (
    <div className="relative" ref={wrap}>
      <button
        ref={trigger}
        type="button"
        className={cn(
          "inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-[var(--radius-control)] px-3 text-sm hover:bg-bg-subtle focus-visible:outline-2 focus-visible:outline-focus",
          open && "bg-bg-subtle ring-2 ring-focus/40",
        )}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label={menuLabel}
        onClick={() => setOpen((v) => !v)}
      >
        {label}
      </button>
      {open && coords && typeof document !== "undefined"
        ? createPortal(
            <div
              id="ss-dropdown-portal"
              role="menu"
              className={cn(
                "fixed z-[80] max-h-[min(70vh,24rem)] overflow-y-auto rounded-[var(--radius-panel)] border border-border bg-bg-2 py-1 shadow-popover",
                menuClassName,
              )}
              style={{ top: coords.top, left: coords.left, minWidth: coords.width }}
            >
              <div onClick={() => setOpen(false)}>{children}</div>
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}

export function DropdownItem(props: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      role="menuitem"
      className="flex min-h-10 w-full items-center gap-2 px-3 py-2 text-start text-body text-fg hover:bg-bg-subtle focus-visible:bg-bg-subtle focus-visible:outline-none disabled:cursor-not-allowed disabled:text-fg-muted max-md:min-h-[var(--tap-target)]"
      {...props}
    />
  );
}

export function Tooltip({
  content,
  children,
}: {
  content: string;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <span className="group relative inline-flex" aria-describedby={id}>
      {children}
      <span
        id={id}
        role="tooltip"
        className="pointer-events-none absolute bottom-full left-1/2 z-30 mb-2 -translate-x-1/2 whitespace-nowrap rounded-[var(--radius-control)] border border-border bg-bg-2 px-2 py-1 text-caption text-fg opacity-0 shadow-popover transition-opacity duration-[var(--duration-fast)] group-hover:opacity-100 group-focus-within:opacity-100"
      >
        {content}
      </span>
    </span>
  );
}

export type ToastTone = "neutral" | "success" | "danger";

const toastAccent: Record<ToastTone, string> = {
  neutral: "border-border",
  success: "border-border border-s-4 border-s-success",
  danger: "border-border border-s-4 border-s-danger",
};

export function ToastViewport({
  toasts,
  onDismiss,
}: {
  toasts: { id: string; message: string; tone?: ToastTone }[];
  onDismiss: (id: string) => void;
}) {
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-[calc(1rem+env(safe-area-inset-bottom,0px))] z-50 flex flex-col items-center gap-2 px-4">
      {toasts.map((t) => (
        <div
          key={t.id}
          className={cn(
            "pointer-events-auto flex max-w-md items-center gap-2 rounded-[var(--radius-panel)] border bg-bg-2 py-1 ps-4 pe-1 text-body text-fg shadow-elevated",
            toastAccent[t.tone ?? "neutral"],
          )}
          role={t.tone === "danger" ? "alert" : "status"}
        >
          <span className="py-2">{t.message}</span>
          <button
            type="button"
            className="inline-flex size-[var(--tap-target)] shrink-0 items-center justify-center rounded-[var(--radius-control)] text-fg-muted hover:text-fg focus-visible:outline-2 focus-visible:outline-focus"
            aria-label="סגור"
            onClick={() => onDismiss(t.id)}
          >
            <X className="size-4" aria-hidden />
          </button>
        </div>
      ))}
    </div>
  );
}
