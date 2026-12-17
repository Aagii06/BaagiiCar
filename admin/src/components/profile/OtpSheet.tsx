"use client";

import { Loader2 } from "lucide-react";
import { FormError } from "@/components/common/Field";
import { errorMessage } from "@/components/common/Toast";
import type { User } from "@/lib/api/types";
import { useEffect, useRef, useState } from "react";
import { tr } from "@/lib/i18n/translations";

/**
 * Bottom sheet for a one-time code that was already sent (e-mail or SMS) when it opens.
 * Calls `onVerified` with the verify result (usually the updated user) once the server has accepted the code.
 */
export default function OtpSheet<T = User>({
  icon,
  title,
  target,
  length: CODE_LENGTH,
  resendIn: initialResendIn,
  resend: sendAgain,
  onResent,
  verify: check,
  onVerified,
  onClose,
}: {
  icon: React.ReactNode;
  title: string;
  /** Where the code went (address or phone number), shown in the prompt. */
  target: string;
  length: number;
  /** Seconds until another code may be requested (from the send response). */
  resendIn: number;
  resend: () => Promise<{ resend_in: number } | undefined>;
  /** Told about each resend's new wait, so the page behind can show the same countdown. */
  onResent?: (seconds: number) => void;
  verify: (code: string) => Promise<T>;
  onVerified: (result: T) => void;
  onClose: () => void;
}) {
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [resendIn, setResendIn] = useState(initialResendIn);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  useEffect(() => {
    if (resendIn <= 0) return;
    const timer = setTimeout(() => setResendIn((s) => s - 1), 1000);
    return () => clearTimeout(timer);
  }, [resendIn]);

  const verify = async (value: string) => {
    if (value.length !== CODE_LENGTH || busy) return;
    setBusy(true);
    setError(null);
    try {
      onVerified(await check(value));
    } catch (err) {
      setError(errorMessage(err));
      setCode("");
      setBusy(false);
      inputRef.current?.focus();
    }
  };

  const [resending, setResending] = useState(false);
  const resend = async () => {
    setError(null);
    setResending(true);
    try {
      const sent = await sendAgain();
      setResendIn(sent?.resend_in ?? 60);
      onResent?.(sent?.resend_in ?? 60);
      setCode("");
      inputRef.current?.focus();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setResending(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50">
      <div
        className="absolute inset-0 animate-fade-in bg-dark/50 backdrop-blur-[2px]"
        onClick={onClose}
      />
      <form
        role="dialog"
        aria-modal="true"
        aria-labelledby="otp-sheet-title"
        onSubmit={(e) => {
          e.preventDefault();
          verify(code);
        }}
        className="absolute inset-x-0 bottom-0 mx-auto max-w-md animate-sheet-up rounded-t-3xl bg-white px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-3 shadow-2xl"
      >
        <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-border" />
        <div className="flex flex-col items-center text-center">
          <span className="grid size-14 place-items-center rounded-full bg-primary-soft text-primary">
            {icon}
          </span>
          <h2 id="otp-sheet-title" className="mt-3 text-lg font-bold">
            {title}
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {tr("{target} руу илгээсэн {n} оронтой кодыг оруулна уу", {
              target: "\u0000",
              n: CODE_LENGTH,
            })
              .split("\u0000")
              .flatMap((part, i) =>
                i
                  ? [
                      <span key={i} className="font-semibold text-foreground">
                        {target}
                      </span>,
                      part,
                    ]
                  : [part],
              )}
          </p>
        </div>

        <input
          ref={inputRef}
          value={code}
          onChange={(e) => {
            const next = e.target.value
              .replace(/\D/g, "")
              .slice(0, CODE_LENGTH);
            setCode(next);
            // Submit as soon as the last digit is typed (or a code is pasted).
            if (next.length === CODE_LENGTH) verify(next);
          }}
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={CODE_LENGTH}
          placeholder={"0".repeat(CODE_LENGTH)}
          aria-label={tr("Баталгаажуулах код")}
          disabled={busy}
          className="mt-5 h-14 w-full rounded-xl border border-input bg-white text-center font-display text-2xl tracking-[0.5em] outline-none transition placeholder:text-muted-foreground/40 focus:border-primary focus:ring-4 focus:ring-primary/10 disabled:bg-muted"
        />
        <div className="mt-3">
          <FormError message={error} />
        </div>
        <p className="mt-2 text-center text-xs text-muted-foreground">
          {resendIn > 0 ? (
            tr("Дахин код авах: {n} сек", { n: resendIn })
          ) : (
            <button
              type="button"
              onClick={resend}
              disabled={resending}
              className="inline-flex items-center gap-1.5 font-bold text-primary hover:underline disabled:opacity-60"
            >
              {resending && <Loader2 className="size-3.5 animate-spin" />}
              {tr("Код дахин илгээх")}
            </button>
          )}
        </p>

        <div className="mt-5 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={onClose}
            className="h-12 rounded-xl bg-muted font-bold hover:bg-border"
          >
            {tr("Болих")}
          </button>
          <button
            disabled={busy || code.length !== CODE_LENGTH}
            className="h-12 rounded-xl bg-primary font-bold text-white hover:bg-primary-hover disabled:opacity-60"
          >
            {busy ? tr("Шалгаж байна…") : tr("Баталгаажуулах")}
          </button>
        </div>
      </form>
    </div>
  );
}
