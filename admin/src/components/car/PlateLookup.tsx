"use client";

import Select from "@/components/common/Select";
import { vehicleLookup, type VehicleInfo } from "@/lib/api/cars";
import { cn } from "@/lib/utils";
import { Loader2, Search } from "lucide-react";
import { useState } from "react";
import { tr } from "@/lib/i18n/translations";

type SearchType = "plate" | "vin";

/** УБ / Орон нутаг isn't asked here: the form picks it from the found plate (plateTypeOf). */
const TYPES: Record<
  SearchType,
  { label: string; short: string; check: RegExp; error: string }
> = {
  plate: {
    get label() {
      return tr("Улсын дугаар");
    },
    get short() {
      return tr("Улсын");
    },
    check: /^\d{4}[А-ЯЁӨҮ]{3}$/,
    get error() {
      return tr("Улсын дугаарын формат буруу байна (жш: 1234 УБА)");
    },
  },
  vin: {
    get label() {
      return tr("Арлын дугаар");
    },
    get short() {
      return tr("Арлын");
    },
    check: /^[A-HJ-NPR-Z0-9-]{6,17}$/,
    get error() {
      return tr("Арлын дугаарын формат буруу байна");
    },
  },
};

/** "1698 уао" → "1698УАО" */
const normalize = (v: string) => v.replace(/\s+/g, "").toUpperCase();

/**
 * Search the vehicle registry (autobox.mn via the backend) by plate or chassis number;
 * the result is handed to the form to fill itself.
 */
export default function PlateLookup({
  onFound,
}: {
  onFound: (info: VehicleInfo) => string | null;
}) {
  const [type, setType] = useState<SearchType>("plate");
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{
    tone: "ok" | "error";
    text: string;
  } | null>(null);
  const q = normalize(value);
  const t = TYPES[type];
  // The search button stays off until the number has the right format.
  const valid = t.check.test(q);

  const search = async () => {
    if (!valid || busy) return;
    setBusy(true);
    setNote(null);
    try {
      const found = await vehicleLookup({ [type]: q });
      // The registry may leave the plate out; the searched plate still tells УБ / Орон нутаг.
      const info = {
        ...found,
        plate: found.plate || (type === "plate" ? q : null),
      };
      setNote({ tone: "ok", text: onFound(info) ?? tr("Мэдээлэл бөглөгдлөө") });
    } catch (err) {
      setNote({
        tone: "error",
        text:
          err instanceof Error ? err.message : tr("Машины мэдээлэл олдсонгүй"),
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="rounded-2xl bg-card p-4">
      <h2 className="text-lg font-bold">{tr("Машины мэдээлэл хайх")}</h2>
      <p className="mb-3 text-xs text-muted-foreground">
        {tr(
          "Бүртгэлээс үйлдвэр, загвар, он, хөдөлгүүр, гүйлт зэргийг автоматаар бөглөнө",
        )}
      </p>
      {/* Not a <form>: this sits inside the car form, Enter must search instead of submitting it. */}
      <div className="flex h-12 overflow-hidden rounded-xl border border-input bg-white transition focus-within:border-primary focus-within:ring-4 focus-within:ring-primary/10">
        <span className="relative shrink-0 border-r border-input bg-primary-soft">
          <Select
            bare
            title={tr("Хайх төрөл")}
            value={type}
            // Short on the field, full name in the sheet.
            valueLabel={t.short}
            onChange={(e) => {
              setType(e.target.value as SearchType);
              setNote(null);
            }}
            aria-label={tr("Хайх төрөл")}
            className="cursor-pointer bg-transparent pl-3 pr-7 text-[13px] font-semibold text-primary"
            chevronClassName="right-2 size-3.5 text-primary"
          >
            {(Object.keys(TYPES) as SearchType[]).map((k) => (
              <option key={k} value={k}>
                {TYPES[k].label}
              </option>
            ))}
          </Select>
        </span>
        <input
          className="min-w-0 flex-1 bg-transparent px-3 text-base font-semibold uppercase tracking-wide outline-none placeholder:font-normal placeholder:normal-case placeholder:tracking-normal placeholder:text-muted-foreground/70"
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            setNote(null);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              search();
            }
          }}
          placeholder={t.label}
          maxLength={20}
          autoComplete="off"
        />
        <button
          type="button"
          onClick={search}
          disabled={busy || !valid}
          aria-label={tr("Хайх")}
          className="grid w-14 shrink-0 place-items-center bg-primary text-white hover:bg-primary-hover disabled:opacity-60"
        >
          {busy ? (
            <Loader2 className="size-5 animate-spin" />
          ) : (
            <Search className="size-5" />
          )}
        </button>
      </div>
      {/* Explains the disabled button while the typed number doesn't match yet. */}
      {!note && q && !valid && (
        <p className="mt-2 text-xs font-semibold text-destructive">{t.error}</p>
      )}
      {note && (
        <p
          className={cn(
            "mt-2 text-xs font-semibold",
            note.tone === "ok" ? "text-success" : "text-destructive",
          )}
        >
          {note.text}
        </p>
      )}
    </section>
  );
}
