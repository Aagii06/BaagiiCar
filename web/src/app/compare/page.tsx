"use client";

import ComparePicker from "@/components/car/ComparePicker";
import CompareTable, { DiffToggle } from "@/components/car/CompareTable";
import Container from "@/components/common/Container";
import PageBanner from "@/components/common/PageBanner";
import { ErrorState } from "@/components/common/States";
import { getCarsByIds } from "@/lib/api/cars";
import type { Car } from "@/lib/api/types";
import { COMPARE_MAX, useCompare } from "@/lib/compare/CompareProvider";
import { useI18n } from "@/lib/i18n/I18nProvider";
import { useApi } from "@/lib/useApi";
import { cn } from "@/lib/utils";
import { X } from "lucide-react";
import { useCallback, useState } from "react";

export default function ComparePage() {
  const { ids, ready, remove, clear } = useCompare();
  const { t } = useI18n();
  const [diffOnly, setDiffOnly] = useState(false);
  const [picking, setPicking] = useState(false);
  const closePicker = useCallback(() => setPicking(false), []);

  const key = ready ? [...ids].sort((a, b) => a - b).join(",") : "";
  const cars = useApi(
    () => (ready && ids.length ? getCarsByIds(ids) : Promise.resolve([])),
    key,
  );
  // Keep the order cars were added in.
  const byId = new Map((cars.data ?? []).map((c) => [c.id, c]));
  const rows = ids.map((id) => byId.get(id)).filter((c): c is Car => !!c);
  const loading = !ready || (cars.loading && !cars.data);

  return (
    <>
      <PageBanner
        title={t("Харьцуулалт")}
        image="car-lot"
        imagePosition="object-center"
        aside={loading ? "…" : t("{n} машин", { n: rows.length })}
        asideLoading={loading}
      />
      <Container className="pt-4 md:pt-8">
        <div className="flex flex-wrap items-end justify-end gap-4">
          {rows.length > 1 && (
            // Phones: its own full-width row under the title, "Цэвэрлэх" on the right.
            <div className="flex w-full items-center justify-between gap-4 sm:w-auto sm:justify-start">
              <DiffToggle checked={diffOnly} onChange={setDiffOnly} />
              <button
                type="button"
                onClick={() => {
                  // Back to the page as on first visit.
                  clear();
                  setDiffOnly(false);
                }}
                className="flex h-8 shrink-0 items-center gap-1 rounded-full bg-muted px-3 text-sm font-semibold text-muted-foreground transition hover:bg-destructive-soft hover:text-destructive"
              >
                <X className="size-3.5" />
                {t("Цэвэрлэх")}
              </button>
            </div>
          )}
        </div>

        <div className="mt-4 md:mt-8">
          {loading ? (
            // Grey car headers and spec rows shaped like the table while it loads.
            <div className="animate-pulse rounded-2xl bg-card p-3" aria-hidden>
              <div className="grid grid-cols-[80px_1fr_1fr] gap-3 md:grid-cols-[160px_1fr_1fr_1fr]">
                <div />
                {Array.from({ length: 3 }, (_, i) => (
                  <div
                    key={i}
                    className={cn("space-y-2", i === 2 && "hidden md:block")}
                  >
                    <div className="aspect-[4/3] rounded-xl bg-muted" />
                    <div className="h-4 w-3/4 rounded bg-muted" />
                  </div>
                ))}
              </div>
              <div className="mt-4 space-y-2">
                {Array.from({ length: 6 }, (_, i) => (
                  <div key={i} className="h-9 rounded-lg bg-muted" />
                ))}
              </div>
            </div>
          ) : cars.error ? (
            <ErrorState message={cars.error.message} onRetry={cars.reload} />
          ) : (
            <>
              {!rows.length && (
                <p className="mb-4 text-sm text-muted-foreground">
                  {t(
                    "Машины карт дээрх харьцуулах товчийг дарж {n} хүртэл машин нэмнэ үү.",
                    { n: COMPARE_MAX },
                  )}
                </p>
              )}
              <div className="no-scrollbar -mx-4 overflow-x-auto px-4 md:mx-0 md:px-0">
                <CompareTable
                  cars={rows}
                  diffOnly={diffOnly}
                  onRemove={remove}
                  onAdd={
                    rows.length < COMPARE_MAX
                      ? () => setPicking(true)
                      : undefined
                  }
                />
              </div>
            </>
          )}
        </div>

        {picking && <ComparePicker onClose={closePicker} />}
      </Container>
    </>
  );
}
