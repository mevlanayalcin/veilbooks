import type { ReactNode } from "react";
import { Check, Copy, Eye, Lock, TriangleAlert } from "lucide-react";
import { useState } from "react";
import type { Hex } from "viem";
import { cipherPlaceholder, shortHandle } from "../lib/format";
import type { RevealState } from "../hooks/useReveal";

type Tone = "neutral" | "gold" | "teal" | "rust" | "muted";

const toneClasses: Record<Tone, string> = {
  neutral: "border-ink-600/70 bg-ink-800/60 text-slate-200",
  gold: "border-gold-400/40 bg-gold-400/10 text-gold-400",
  teal: "border-teal-400/40 bg-teal-400/10 text-teal-400",
  rust: "border-rust-400/40 bg-rust-400/10 text-rust-400",
  muted: "border-ink-600/60 bg-ink-900/60 text-slate-veil",
};

export function Panel({
  children,
  className = "",
  tone = "neutral",
}: {
  children: ReactNode;
  className?: string;
  tone?: Tone;
}) {
  return (
    <section className={`rounded-xl border ${toneClasses[tone]} p-5 shadow-[0_1px_0_rgba(255,255,255,0.03)_inset] ${className}`}>
      {children}
    </section>
  );
}

export function SectionHeader({
  step,
  title,
  description,
  aside,
}: {
  step?: string;
  title: string;
  description?: string;
  aside?: ReactNode;
}) {
  return (
    <header className="mb-4 flex items-start justify-between gap-4">
      <div>
        <div className="flex items-center gap-2">
          {step ? (
            <span className="rounded border border-gold-400/30 bg-gold-400/10 px-1.5 py-0.5 font-ledger text-[10px] uppercase tracking-[0.14em] text-gold-400">
              {step}
            </span>
          ) : null}
          <h2 className="text-[15px] font-semibold tracking-tight text-slate-100">{title}</h2>
        </div>
        {description ? <p className="mt-1 max-w-2xl text-[12.5px] leading-relaxed text-slate-veil">{description}</p> : null}
      </div>
      {aside}
    </header>
  );
}

export function Badge({ children, tone = "muted" }: { children: ReactNode; tone?: Tone }) {
  return (
    <span className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 font-ledger text-[10px] uppercase tracking-[0.12em] ${toneClasses[tone]}`}>
      {children}
    </span>
  );
}

type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";

const buttonClasses: Record<ButtonVariant, string> = {
  primary:
    "border-gold-400/70 bg-gold-400 text-ink-950 hover:bg-gold-400/90 disabled:bg-gold-400/30 disabled:text-ink-900/70",
  secondary: "border-ink-600 bg-ink-800 text-slate-100 hover:border-slate-veil/60 hover:bg-ink-700",
  ghost: "border-transparent bg-transparent text-slate-veil hover:border-ink-600 hover:text-slate-100",
  danger: "border-rust-400/50 bg-rust-400/10 text-rust-400 hover:bg-rust-400/20",
};

export function Btn({
  children,
  onClick,
  variant = "secondary",
  disabled = false,
  loading = false,
  type = "button",
  title,
  className = "",
  id,
}: {
  children: ReactNode;
  onClick?: () => void;
  variant?: ButtonVariant;
  disabled?: boolean;
  loading?: boolean;
  type?: "button" | "submit";
  title?: string;
  className?: string;
  id?: string;
}) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled || loading}
      title={title}
      id={id}
      className={`inline-flex items-center justify-center gap-1.5 rounded-md border px-3 py-1.5 text-[12.5px] font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-70 ${buttonClasses[variant]} ${className}`}
    >
      {loading ? <span className="h-3 w-3 animate-spin rounded-full border border-current border-t-transparent" /> : null}
      {children}
    </button>
  );
}

export function Field({
  label,
  hint,
  children,
  className = "",
}: {
  label: string;
  hint?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <label className={`block ${className}`}>
      <span className="mb-1 block font-ledger text-[10.5px] uppercase tracking-[0.14em] text-slate-veil">{label}</span>
      {children}
      {hint ? <span className="mt-1 block text-[11px] leading-snug text-slate-veil/80">{hint}</span> : null}
    </label>
  );
}

export function TextInput({
  value,
  onChange,
  placeholder,
  mono = false,
  disabled = false,
  inputMode,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  mono?: boolean;
  disabled?: boolean;
  inputMode?: "text" | "numeric" | "decimal";
}) {
  return (
    <input
      value={value}
      onChange={(event) => onChange(event.target.value)}
      placeholder={placeholder}
      disabled={disabled}
      inputMode={inputMode}
      spellCheck={false}
      className={`w-full rounded-md border border-ink-600 bg-ink-900/80 px-2.5 py-1.5 text-[13px] text-slate-100 outline-none transition-colors placeholder:text-slate-veil/50 focus:border-gold-400/60 disabled:opacity-60 ${
        mono ? "font-ledger" : ""
      }`}
    />
  );
}

export function Stat({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <div className="rounded-lg border border-ink-700 bg-ink-850/80 px-3 py-2">
      <div className="font-ledger text-[10px] uppercase tracking-[0.14em] text-slate-veil">{label}</div>
      <div className="mt-0.5 font-ledger text-[15px] text-slate-100">{children}</div>
      {hint ? <div className="mt-0.5 text-[10.5px] text-slate-veil/80">{hint}</div> : null}
    </div>
  );
}

export function Note({ children, tone = "muted" }: { children: ReactNode; tone?: Tone }) {
  const icon = tone === "rust" ? <TriangleAlert size={13} /> : null;
  return (
    <p className={`flex items-start gap-1.5 rounded-md border px-2.5 py-2 text-[11.5px] leading-relaxed ${toneClasses[tone]}`}>
      {icon}
      <span>{children}</span>
    </p>
  );
}

export function CopyButton({ value, label }: { value: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      title={`Copy ${label ?? "value"}`}
      onClick={() => {
        void navigator.clipboard?.writeText(value);
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1200);
      }}
      className="inline-flex items-center gap-1 rounded border border-ink-600 px-1 py-0.5 font-ledger text-[10px] text-slate-veil transition-colors hover:border-slate-veil/60 hover:text-slate-100"
    >
      {copied ? <Check size={10} /> : <Copy size={10} />}
      {copied ? "copied" : "copy"}
    </button>
  );
}

export function HandleLine({ handle }: { handle?: Hex }) {
  if (!handle) return <span className="font-ledger text-[11px] text-slate-veil">—</span>;
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className="font-ledger text-[11px] text-slate-veil" title={handle}>
        {shortHandle(handle)}
      </span>
      <CopyButton value={handle} label="handle" />
    </span>
  );
}

/** Masks a ciphertext until the wallet decrypts it, then shows the clear value inline. */
export function Sealed({
  handle,
  state,
  onReveal,
  unit,
  label = "Reveal",
}: {
  handle?: Hex;
  state: RevealState;
  onReveal: () => void;
  unit?: string;
  label?: string;
}) {
  if (state.status === "clear") {
    return (
      <span className="inline-flex items-baseline gap-1">
        <span className="font-ledger text-[15px] text-gold-400">{state.text}</span>
        {unit ? <span className="font-ledger text-[10px] text-slate-veil">{unit}</span> : null}
      </span>
    );
  }
  if (state.status === "decrypting") {
    return <span className="font-ledger text-[12px] text-slate-veil">decrypting…</span>;
  }
  if (state.status === "denied") {
    return (
      <span className="inline-flex items-center gap-1.5 text-rust-400" title={state.detail}>
        <Lock size={11} />
        <span className="text-[11px]">ACL denied</span>
        <button
          type="button"
          onClick={onReveal}
          className="inline-flex items-center rounded border border-ink-600 px-1 py-0.5 font-ledger text-[10px] text-slate-veil transition-colors hover:border-gold-400/50 hover:text-gold-400"
        >
          retry
        </button>
      </span>
    );
  }
  if (state.status === "error") {
    return (
      <span className="inline-flex items-center gap-1.5 text-gold-400" title={state.detail}>
        <TriangleAlert size={11} />
        <span className="max-w-[14rem] truncate text-[11px]">{state.detail || "error"}</span>
        <button
          type="button"
          onClick={onReveal}
          className="inline-flex items-center rounded border border-ink-600 px-1 py-0.5 font-ledger text-[10px] text-slate-veil transition-colors hover:border-gold-400/50 hover:text-gold-400"
        >
          retry
        </button>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-2">
      <span className="cipher font-ledger text-[12px] text-slate-veil/70">
        {handle ? cipherPlaceholder(handle, 18) : "sealed"}
      </span>
      <button
        type="button"
        onClick={onReveal}
        className="inline-flex items-center gap-1 rounded border border-ink-600 px-1 py-0.5 font-ledger text-[10px] text-slate-veil transition-colors hover:border-gold-400/50 hover:text-gold-400"
      >
        <Eye size={10} /> {label}
      </button>
    </span>
  );
}

export function Divider() {
  return <div className="my-4 h-px bg-gradient-to-r from-ink-600/70 via-ink-600/20 to-transparent" />;
}

export function EmptyRow({ children }: { children: ReactNode }) {
  return <p className="rounded-md border border-dashed border-ink-600/70 px-3 py-3 text-[12px] text-slate-veil">{children}</p>;
}
