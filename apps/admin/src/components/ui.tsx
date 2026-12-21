"use client";

import clsx from "clsx";
import { Loader2, AlertCircle, RotateCw, Inbox, type LucideIcon } from "lucide-react";
import {
  forwardRef,
  useId,
  useState,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from "react";
import { errorMessage } from "@/lib/query";
import { initials as initialsOf } from "@nav/core";

// ───────────── Buttons ─────────────

type ButtonVariant = "primary" | "secondary" | "ghost" | "danger" | "accent";
type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  size?: "sm" | "md";
  pending?: boolean;
  icon?: LucideIcon;
};

const variantClass: Record<ButtonVariant, string> = {
  primary: "bg-brand text-white hover:bg-brand/90 border-transparent",
  accent: "bg-accent text-brand-ink hover:bg-accent/90 border-transparent",
  secondary: "bg-surface text-fg border-border hover:bg-bg",
  ghost: "bg-transparent text-fg border-transparent hover:bg-fg/5",
  danger: "bg-surface text-danger border-danger/40 hover:bg-danger/10",
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = "secondary", size = "md", pending, icon: Icon, className, children, disabled, type = "button", ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled || pending}
      className={clsx(
        "inline-flex shrink-0 items-center justify-center gap-1.5 rounded-[8px] border font-medium whitespace-nowrap transition-colors disabled:cursor-not-allowed disabled:opacity-55",
        size === "sm" ? "h-7 px-2.5 text-[13px]" : "h-9 px-3.5 text-sm",
        variantClass[variant],
        className,
      )}
      {...rest}
    >
      {pending ? <Loader2 className="size-4 animate-spin" /> : Icon ? <Icon className={size === "sm" ? "size-3.5" : "size-4"} /> : null}
      {children}
    </button>
  );
});

export function IconButton({
  icon: Icon,
  label,
  className,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { icon: LucideIcon; label: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={clsx("inline-flex size-8 items-center justify-center rounded-[8px] text-muted hover:bg-fg/5 hover:text-fg disabled:opacity-50", className)}
      {...rest}
    >
      <Icon className="size-4" />
    </button>
  );
}

// ───────────── Form controls ─────────────

/** Controls fill their container unless a width utility is passed in. */
const widthOf = (className?: string) => (className && /(^|\s)(w-|flex-1|min-w-)/.test(className) ? "" : "w-full");

const controlClass =
  "rounded-[8px] border border-border bg-surface px-2.5 text-sm text-fg placeholder:text-muted/70 focus:border-brand-text focus:outline-none focus:ring-2 focus:ring-brand/20 disabled:opacity-60";

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function Input({ className, ...rest }, ref) {
  return <input ref={ref} className={clsx(controlClass, widthOf(className), "h-9", className)} {...rest} />;
});

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(function Textarea(
  { className, ...rest },
  ref,
) {
  return <textarea ref={ref} className={clsx(controlClass, widthOf(className), "min-h-20 py-2 leading-relaxed", className)} {...rest} />;
});

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(function Select(
  { className, children, ...rest },
  ref,
) {
  return (
    <select ref={ref} className={clsx(controlClass, widthOf(className), "h-9 pr-7", className)} {...rest}>
      {children}
    </select>
  );
});

export function Field({
  label,
  hint,
  error,
  children,
  className,
  required,
}: {
  label: ReactNode;
  hint?: ReactNode;
  error?: string | null;
  children: ReactNode;
  className?: string;
  required?: boolean;
}) {
  return (
    <label className={clsx("flex flex-col gap-1", className)}>
      <span className="text-[13px] font-medium text-fg">
        {label}
        {required && <span className="ml-0.5 text-danger">*</span>}
      </span>
      {children}
      {error ? <span className="text-xs text-danger">{error}</span> : hint ? <span className="text-xs text-muted">{hint}</span> : null}
    </label>
  );
}

export function Checkbox({
  checked,
  onChange,
  label,
  hint,
  disabled,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: ReactNode;
  hint?: ReactNode;
  disabled?: boolean;
}) {
  const id = useId();
  return (
    <div className="flex items-start gap-2">
      <input
        id={id}
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-0.5 size-4 rounded accent-[var(--nav-brand)]"
      />
      <label htmlFor={id} className="text-sm leading-tight">
        <span className="font-medium">{label}</span>
        {hint && <span className="block text-xs text-muted">{hint}</span>}
      </label>
    </div>
  );
}

/** Segmented control for 2–6 options. */
export function Segmented<T extends string>({
  value,
  onChange,
  options,
  size = "md",
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: ReactNode; count?: number }[];
  size?: "sm" | "md";
}) {
  return (
    <div role="tablist" className="inline-flex rounded-[8px] border border-border bg-surface p-0.5">
      {options.map((o) => (
        <button
          key={o.value}
          role="tab"
          aria-selected={value === o.value}
          onClick={() => onChange(o.value)}
          className={clsx(
            "inline-flex items-center gap-1.5 rounded-[6px] font-medium whitespace-nowrap transition-colors",
            size === "sm" ? "h-6 px-2 text-xs" : "h-7 px-2.5 text-[13px]",
            value === o.value ? "bg-brand text-white" : "text-muted hover:text-fg",
          )}
        >
          {o.label}
          {o.count != null && (
            <span className={clsx("rounded px-1 text-[11px] tabular-nums", value === o.value ? "bg-white/20" : "bg-fg/5")}>{o.count}</span>
          )}
        </button>
      ))}
    </div>
  );
}

// ───────────── Surfaces ─────────────

export function Card({ className, children, ...rest }: { className?: string; children: ReactNode } & React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={clsx("rounded-[10px] border border-border bg-surface", className)} {...rest}>
      {children}
    </div>
  );
}

export function CardHeader({ title, actions, sub }: { title: ReactNode; actions?: ReactNode; sub?: ReactNode }) {
  return (
    <div className="flex items-center gap-3 border-b border-border px-4 py-2.5">
      <div className="min-w-0 flex-1">
        <h2 className="truncate text-sm font-semibold">{title}</h2>
        {sub && <p className="truncate text-xs text-muted">{sub}</p>}
      </div>
      {actions}
    </div>
  );
}

export function PageHeader({
  title,
  description,
  actions,
  back,
}: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  back?: ReactNode;
}) {
  return (
    <div className="mb-5 flex flex-wrap items-end gap-x-4 gap-y-3">
      <div className="min-w-0 flex-1">
        {back && <div className="mb-1.5 text-[13px]">{back}</div>}
        <h1 className="text-[22px] leading-tight font-semibold tracking-[-0.01em]">{title}</h1>
        {description && <p className="mt-1 max-w-3xl text-[13px] text-muted">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Toolbar({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={clsx("mb-3 flex flex-wrap items-center gap-2", className)}>{children}</div>;
}

// ───────────── Status ─────────────

export type Tone = "neutral" | "brand" | "success" | "warning" | "danger" | "accent";

const toneClass: Record<Tone, string> = {
  neutral: "bg-fg/[0.06] text-muted",
  brand: "bg-brand/10 text-brand-text",
  success: "bg-success/12 text-success",
  warning: "bg-warning/12 text-warning",
  danger: "bg-danger/12 text-danger",
  accent: "bg-accent/18 text-[#9a5b00] dark:text-accent",
};

const STATUS_TONES: Record<string, Tone> = {
  active: "success",
  disabled: "neutral",
  open: "brand",
  draft: "neutral",
  published: "success",
  cancelled: "neutral",
  closed: "neutral",
  shortlisting: "accent",
  interviewing: "accent",
  completed: "success",
  applied: "brand",
  shortlisted: "accent",
  selected: "success",
  rejected: "danger",
  withdrawn: "neutral",
  submitted: "brand",
  in_review: "accent",
  approved: "success",
  issued: "success",
  in_progress: "accent",
  resolved: "success",
  responded: "success",
  actioned: "success",
  dismissed: "neutral",
  pending: "accent",
  indexed: "success",
  failed: "danger",
  safe: "success",
  borderline: "warning",
  danger: "danger",
  no_data: "neutral",
  going: "success",
  interested: "brand",
  not_going: "neutral",
  retired: "neutral",
  withdrawn_notice: "danger",
};

export function Pill({ tone = "neutral", children, className }: { tone?: Tone; children: ReactNode; className?: string }) {
  return (
    <span
      className={clsx(
        "inline-flex h-5 items-center gap-1 rounded-full px-2 text-[11.5px] font-medium whitespace-nowrap",
        toneClass[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

/** Status pill with a tone chosen from the status value. */
export function StatusPill({ status, label, tone }: { status: string; label?: string; tone?: Tone }) {
  const t = tone ?? STATUS_TONES[status] ?? "neutral";
  const text = label ?? status.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());
  return (
    <Pill tone={t}>
      <span className="size-1.5 rounded-full bg-current opacity-80" />
      {text}
    </Pill>
  );
}

export function Spinner({ className }: { className?: string }) {
  return <Loader2 className={clsx("size-4 animate-spin text-muted", className)} />;
}

export function LoadingBlock({ label = "Loading…", className }: { label?: string; className?: string }) {
  return (
    <div className={clsx("flex items-center justify-center gap-2 py-12 text-sm text-muted", className)}>
      <Spinner /> {label}
    </div>
  );
}

export function EmptyState({
  icon: Icon = Inbox,
  title,
  body,
  action,
  compact,
}: {
  icon?: LucideIcon;
  title: ReactNode;
  body?: ReactNode;
  action?: ReactNode;
  compact?: boolean;
}) {
  return (
    <div className={clsx("flex flex-col items-center justify-center px-6 text-center", compact ? "py-8" : "py-14")}>
      <div className="mb-3 flex size-10 items-center justify-center rounded-full bg-fg/[0.05]">
        <Icon className="size-5 text-muted" />
      </div>
      <p className="text-sm font-semibold">{title}</p>
      {body && <p className="mt-1 max-w-sm text-[13px] text-muted">{body}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ErrorState({ error, onRetry, compact }: { error: unknown; onRetry?: () => void; compact?: boolean }) {
  const forbidden = (error as { code?: string } | null)?.code === "forbidden";
  return (
    <div className={clsx("flex flex-col items-center justify-center px-6 text-center", compact ? "py-8" : "py-14")} role="alert">
      <div className="mb-3 flex size-10 items-center justify-center rounded-full bg-danger/10">
        <AlertCircle className="size-5 text-danger" />
      </div>
      <p className="text-sm font-semibold">{forbidden ? "You don't have access to this" : "Couldn't load this"}</p>
      <p className="mt-1 max-w-md text-[13px] text-muted">{errorMessage(error)}</p>
      {onRetry && !forbidden && (
        <Button size="sm" className="mt-4" icon={RotateCw} onClick={onRetry}>
          Try again
        </Button>
      )}
    </div>
  );
}

export function InlineError({ error }: { error: unknown }) {
  if (!error) return null;
  return (
    <div role="alert" className="flex items-start gap-2 rounded-[8px] border border-danger/30 bg-danger/[0.06] px-3 py-2 text-[13px] text-danger">
      <AlertCircle className="mt-0.5 size-4 shrink-0" />
      <span>{errorMessage(error)}</span>
    </div>
  );
}

/** Renders loading / error / content for a TanStack query. */
export function QueryState<T>({
  query,
  children,
  loading,
  compact,
}: {
  query: { data: T | undefined; isPending: boolean; isError: boolean; error: unknown; refetch: () => unknown };
  children: (data: T) => ReactNode;
  loading?: ReactNode;
  compact?: boolean;
}) {
  if (query.isPending) return <>{loading ?? <LoadingBlock className={compact ? "py-6" : undefined} />}</>;
  if (query.isError) return <ErrorState error={query.error} onRetry={() => void query.refetch()} compact={compact} />;
  return <>{children(query.data as T)}</>;
}

// ───────────── Misc ─────────────

export function Avatar({ name, url, size = 28 }: { name: string; url?: string | null; size?: number }) {
  const initials = initialsOf(name);
  if (url)
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={url} alt="" width={size} height={size} className="shrink-0 rounded-full object-cover" style={{ width: size, height: size }} />;
  return (
    <span
      aria-hidden
      className="inline-flex shrink-0 items-center justify-center rounded-full bg-brand/12 font-semibold text-brand-text"
      style={{ width: size, height: size, fontSize: size * 0.38 }}
    >
      {initials}
    </span>
  );
}

export function UserCell({ name, sub, url }: { name: string; sub?: string | null; url?: string | null }) {
  return (
    <div className="flex min-w-0 items-center gap-2.5">
      <Avatar name={name} url={url} />
      <div className="min-w-0">
        <div className="truncate font-medium">{name}</div>
        {sub && <div className="truncate text-xs text-muted">{sub}</div>}
      </div>
    </div>
  );
}

export function KeyValue({ items }: { items: [ReactNode, ReactNode][] }) {
  return (
    <dl className="grid grid-cols-[minmax(110px,auto)_1fr] gap-x-4 gap-y-2 text-[13px]">
      {items.map(([k, v], i) => (
        <div key={i} className="contents">
          <dt className="text-muted">{k}</dt>
          <dd className="min-w-0 break-words">{v ?? "—"}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Copyable({ text, display, className }: { text: string; display?: ReactNode; className?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className={clsx("inline-flex max-w-full items-center gap-1.5 text-left hover:text-brand-text", className)}
      onClick={() => {
        void navigator.clipboard?.writeText(text).then(() => {
          setCopied(true);
          window.setTimeout(() => setCopied(false), 1400);
        });
      }}
      title="Copy"
    >
      <span className="truncate">{display ?? text}</span>
      <span className="shrink-0 text-[11px] text-muted">{copied ? "Copied" : "Copy"}</span>
    </button>
  );
}

export function SectionTitle({ children, actions }: { children: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-2 flex items-center gap-2">
      <h3 className="flex-1 text-[13px] font-semibold">{children}</h3>
      {actions}
    </div>
  );
}
