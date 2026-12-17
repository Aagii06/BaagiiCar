"use client";

import { cn } from "@/lib/utils";
import { Eye, EyeOff } from "lucide-react";
import { createContext, useState } from "react";
import { tr } from "@/lib/i18n/translations";

/** The enclosing Field's label, so a Select can title its sheet with it. */
export const FieldLabelContext = createContext<string | null>(null);

export const inputClass =
  "h-12 w-full rounded-xl border border-input bg-white px-4 text-base outline-none transition placeholder:text-muted-foreground/70 focus:border-primary focus:ring-4 focus:ring-primary/10 disabled:bg-muted";

export function Field({
  label,
  hint,
  error,
  className,
  children,
}: {
  label: string;
  hint?: string;
  error?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <label className={cn("block", className)}>
      <span className="mb-1.5 block text-[13px] font-semibold">{label}</span>
      <FieldLabelContext.Provider value={label}>
        {children}
      </FieldLabelContext.Provider>
      {error ? (
        <span className="mt-1 block text-xs text-destructive">{error}</span>
      ) : hint ? (
        <span className="mt-1 block text-xs text-muted-foreground">{hint}</span>
      ) : null}
    </label>
  );
}

/** Bottom-sheet select (see Select.tsx); kept exported here so forms import every control from one place. */
export { default as Select } from "./Select";

export function PasswordInput({
  className,
  ...props
}: Omit<React.ComponentProps<"input">, "type">) {
  const [visible, setVisible] = useState(false);
  return (
    <span className="relative block">
      <input
        {...props}
        type={visible ? "text" : "password"}
        className={cn(inputClass, "pr-12", className)}
      />
      <button
        type="button"
        onClick={() => setVisible((v) => !v)}
        aria-label={visible ? tr("Нууц үг нуух") : tr("Нууц үг харуулах")}
        className="absolute right-1.5 top-1/2 flex size-9 -translate-y-1/2 items-center justify-center rounded-lg text-muted-foreground hover:text-foreground"
      >
        {visible ? (
          <EyeOff className="size-[18px]" />
        ) : (
          <Eye className="size-[18px]" />
        )}
      </button>
    </span>
  );
}

const PHONE_MASK = "________";

/** 8-digit phone input: `value`/`onChange` carry bare digits; shows a "________" guide while focused. */
export function PhoneInput({
  value,
  onChange,
  className,
  ...props
}: Omit<
  React.InputHTMLAttributes<HTMLInputElement>,
  "value" | "onChange" | "type"
> & { value: string; onChange: (digits: string) => void }) {
  const [focused, setFocused] = useState(false);
  const shown = value.replace(/\D/g, "").slice(0, PHONE_MASK.length);
  return (
    <span className="relative block">
      <input
        {...props}
        type="tel"
        inputMode="numeric"
        maxLength={PHONE_MASK.length}
        value={shown}
        onChange={(e) =>
          onChange(
            e.target.value.replace(/\D/g, "").slice(0, PHONE_MASK.length),
          )
        }
        onFocus={(e) => (setFocused(true), props.onFocus?.(e))}
        onBlur={(e) => (setFocused(false), props.onBlur?.(e))}
        className={cn(
          inputClass,
          "focus:placeholder:text-transparent",
          className,
        )}
      />
      {focused && (
        // Typed part is invisible so the remaining underscores line up right after the caret.
        <span
          aria-hidden
          className="pointer-events-none absolute inset-y-0 left-[17px] flex items-center whitespace-pre text-base text-muted-foreground/70"
        >
          <span className="invisible">{shown}</span>
          {PHONE_MASK.slice(shown.length)}
        </span>
      )}
    </span>
  );
}

export function FormError({ message }: { message?: string | null }) {
  if (!message) return null;
  return (
    <p className="rounded-xl bg-destructive-soft px-4 py-3 text-sm font-medium text-destructive">
      {message}
    </p>
  );
}
