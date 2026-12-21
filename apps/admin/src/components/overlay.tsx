"use client";

import clsx from "clsx";
import { X, type LucideIcon } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Button } from "./ui";

function useEscape(open: boolean, onClose: () => void) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);
}

function Portal({ children }: { children: ReactNode }) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  return mounted ? createPortal(children, document.body) : null;
}

/** Focus the first field (or the panel) when an overlay opens. */
function useInitialFocus(open: boolean) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open || !ref.current) return;
    const first = ref.current.querySelector<HTMLElement>("input:not([type=hidden]),textarea,select");
    (first ?? ref.current).focus();
  }, [open]);
  return ref;
}

export function Dialog({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  size = "md",
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  description?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  size?: "sm" | "md" | "lg" | "xl";
}) {
  useEscape(open, onClose);
  const ref = useInitialFocus(open);
  if (!open) return null;
  return (
    <Portal>
      <div className="fixed inset-0 z-[60] flex items-start justify-center overflow-y-auto bg-brand-ink/45 p-4 pt-[8vh] backdrop-blur-[2px]" onMouseDown={onClose}>
        <div
          ref={ref}
          tabIndex={-1}
          role="dialog"
          aria-modal="true"
          onMouseDown={(e) => e.stopPropagation()}
          className={clsx(
            "anim-pop flex max-h-[84vh] w-full flex-col rounded-[12px] border border-border bg-surface shadow-2xl shadow-black/25 outline-none",
            { sm: "max-w-md", md: "max-w-xl", lg: "max-w-3xl", xl: "max-w-5xl" }[size],
          )}
        >
          <div className="flex items-start gap-3 border-b border-border px-5 py-3.5">
            <div className="min-w-0 flex-1">
              <h2 className="text-[15px] font-semibold">{title}</h2>
              {description && <p className="mt-0.5 text-[13px] text-muted">{description}</p>}
            </div>
            <button onClick={onClose} aria-label="Close" className="-mr-1 rounded p-1 text-muted hover:bg-fg/5 hover:text-fg">
              <X className="size-4" />
            </button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>
          {footer && <div className="flex items-center justify-end gap-2 border-t border-border px-5 py-3">{footer}</div>}
        </div>
      </div>
    </Portal>
  );
}

export function Drawer({
  open,
  onClose,
  title,
  sub,
  children,
  footer,
  width = 560,
  actions,
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  sub?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  width?: number;
  actions?: ReactNode;
}) {
  useEscape(open, onClose);
  const ref = useInitialFocus(open);
  if (!open) return null;
  return (
    <Portal>
      <div className="fixed inset-0 z-[55] bg-brand-ink/30" onMouseDown={onClose} />
      <aside
        ref={ref}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        className="anim-drawer fixed top-0 right-0 bottom-0 z-[56] flex w-full flex-col border-l border-border bg-surface shadow-2xl shadow-black/20 outline-none"
        style={{ maxWidth: width }}
      >
        <div className="flex items-start gap-3 border-b border-border px-5 py-3.5">
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-[15px] font-semibold">{title}</h2>
            {sub && <div className="mt-0.5 truncate text-[13px] text-muted">{sub}</div>}
          </div>
          {actions}
          <button onClick={onClose} aria-label="Close" className="-mr-1 rounded p-1 text-muted hover:bg-fg/5 hover:text-fg">
            <X className="size-4" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {footer && <div className="flex items-center justify-end gap-2 border-t border-border px-5 py-3">{footer}</div>}
      </aside>
    </Portal>
  );
}

/**
 * A button that asks for confirmation in a small popover before running `onConfirm`.
 * Use for destructive or hard-to-undo actions.
 */
export function ConfirmButton({
  children,
  onConfirm,
  confirmLabel = "Confirm",
  message,
  variant = "danger",
  size = "md",
  icon,
  pending,
  disabled,
}: {
  children: ReactNode;
  onConfirm: () => void;
  confirmLabel?: string;
  message: ReactNode;
  variant?: "danger" | "primary" | "secondary" | "ghost";
  size?: "sm" | "md";
  icon?: LucideIcon;
  pending?: boolean;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (wrap.current && !wrap.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);
  return (
    <span ref={wrap} className="relative inline-flex">
      <Button variant={variant} size={size} icon={icon} pending={pending} disabled={disabled} onClick={() => setOpen((o) => !o)}>
        {children}
      </Button>
      {open && (
        <div className="anim-pop absolute top-full right-0 z-[70] mt-1.5 w-64 rounded-[10px] border border-border bg-surface p-3 text-[13px] shadow-xl shadow-black/15">
          <p className="mb-3 text-fg">{message}</p>
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="ghost" onClick={() => setOpen(false)}>
              Keep
            </Button>
            <Button
              size="sm"
              variant={variant === "danger" ? "danger" : "primary"}
              onClick={() => {
                setOpen(false);
                onConfirm();
              }}
            >
              {confirmLabel}
            </Button>
          </div>
        </div>
      )}
    </span>
  );
}

/** Simple dropdown menu anchored to a trigger. */
export function Menu({ trigger, children, align = "right" }: { trigger: (toggle: () => void) => ReactNode; children: (close: () => void) => ReactNode; align?: "left" | "right" }) {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (wrap.current && !wrap.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);
  return (
    <div ref={wrap} className="relative">
      {trigger(() => setOpen((o) => !o))}
      {open && (
        <div
          className={clsx(
            "anim-pop absolute top-full z-[70] mt-1.5 min-w-52 rounded-[10px] border border-border bg-surface p-1 shadow-xl shadow-black/15",
            align === "right" ? "right-0" : "left-0",
          )}
        >
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  );
}

export function MenuItem({ icon: Icon, children, onClick, danger }: { icon?: LucideIcon; children: ReactNode; onClick: () => void; danger?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={clsx("flex w-full items-center gap-2 rounded-[6px] px-2.5 py-1.5 text-left text-[13px] hover:bg-fg/5", danger && "text-danger")}
    >
      {Icon && <Icon className="size-4 opacity-70" />}
      {children}
    </button>
  );
}
