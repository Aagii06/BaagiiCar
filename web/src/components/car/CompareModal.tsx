"use client";

import { getCarsByIds, searchCars } from "@/lib/api/cars";
import type { Car } from "@/lib/api/types";
import { COMPARE_MAX, useCompare } from "@/lib/compare/CompareProvider";
import { useI18n } from "@/lib/i18n/I18nProvider";
import { useApi } from "@/lib/useApi";
import { cn, formatNumber, formatPriceShort } from "@/lib/utils";
import { ArrowRight, Check, Plus, Search, X } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { carTitle } from "./CarCard";
import CarImage from "./CarImage";
import ComparePicker from "./ComparePicker";
import CompareTable, { DiffToggle } from "./CompareTable";

const SIMILAR_COUNT = 12;

/** Same model first, then the same body type (or brand when the body type is unknown). */
async function similarTo(car: Car) {
  const [sameModel, sameKind] = await Promise.all([
    car.car_model_id
      ? searchCars({ modelId: car.car_model_id, pageSize: SIMILAR_COUNT + 1 })
      : null,
    searchCars({
      bodyTypeId: car.body_type_id ?? undefined,
      brandIds: car.body_type_id ? undefined : [car.brand_id],
      pageSize: SIMILAR_COUNT + 1,
    }),
  ]);
  const seen = new Set([car.id]);
  return [...(sameModel?.rows ?? []), ...sameKind.rows]
    .filter((c) => !seen.has(c.id) && !!seen.add(c.id))
    .slice(0, SIMILAR_COUNT);
}

/**
 * Opened from a car's page: the compare table on top, similar cars below to tick in and out of it.
 * Full screen on phones, a large dialog from `sm` up.
 */
export default function CompareModal({
  car,
  onClose,
}: {
  car: Car;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const { ids, ready, full, isCompared, toggle, remove } = useCompare();
  const [diffOnly, setDiffOnly] = useState(false);
  const [picking, setPicking] = useState(false);
  const closePicker = useCallback(() => setPicking(false), []);

  useEffect(() => {
    // The search picker on top handles its own Escape.
    const onKey = (e: KeyboardEvent) =>
      e.key === "Escape" && !picking && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, picking]);

  useEffect(() => {
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = overflow;
    };
  }, []);

  const similar = useApi(() => similarTo(car), String(car.id));
  const key = ready ? [...ids].sort((a, b) => a - b).join(",") : "";
  const fetched = useApi(
    () => (ready && ids.length ? getCarsByIds(ids) : Promise.resolve([])),
    key,
  );
  // Cars already on hand show at once; the fetch fills in ones added elsewhere.
  const byId = new Map<number, Car>();
  for (const c of [...(fetched.data ?? []), ...(similar.data ?? []), car])
    byId.set(c.id, c);
  const rows = ids.map((id) => byId.get(id)).filter((c): c is Car => !!c);
  const waiting = !ready || (fetched.loading && rows.length < ids.length);
  const inList = isCompared(car.id);

  return (
    <div
      className="fixed inset-0 z-[60] flex items-stretch justify-center bg-black/50 sm:items-center sm:p-6"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="compare-modal-title"
        onClick={(e) => e.stopPropagation()}
        className="flex h-dvh w-full flex-col overflow-hidden bg-white shadow-2xl sm:h-[90vh] sm:max-w-6xl sm:rounded-2xl"
      >
        <header className="flex items-center gap-3 border-b border-border px-4 pb-3 pt-[calc(0.75rem+env(safe-area-inset-top))] sm:px-6 sm:py-4">
          <h2
            id="compare-modal-title"
            className="font-display text-xl font-bold tracking-tight"
          >
            {t("Харьцуулалт")}
          </h2>
          <span className="text-sm font-semibold text-muted-foreground">
            {ids.length} / {COMPARE_MAX}
          </span>
          {rows.length > 1 && (
            <Link
              href="/compare"
              onClick={onClose}
              className="ml-auto hidden h-9 items-center gap-1.5 rounded-xl px-3 text-sm font-bold text-primary hover:bg-primary-soft sm:flex"
            >
              {t("Бүтэн хуудсаар харах")}
              <ArrowRight className="size-4" />
            </Link>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label={t("Хаах")}
            className={cn(
              "grid size-9 shrink-0 place-items-center rounded-xl text-muted-foreground hover:bg-muted hover:text-foreground",
              rows.length > 1 ? "ml-auto sm:ml-0" : "ml-auto",
            )}
          >
            <X className="size-5" />
          </button>
        </header>

        <div className="flex-1 overflow-y-auto px-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))] pt-4 sm:px-6">
          {!inList && (
            <div className="mb-4 flex flex-wrap items-center gap-3 rounded-xl bg-amber-soft px-4 py-3 text-sm text-amber-ink">
              <span className="flex-1 font-semibold">
                {full
                  ? t(
                      "Хамгийн ихдээ {n} машин харьцуулна. Энэ машиныг нэмэхийн тулд нэгийг хасна уу.",
                      { n: COMPARE_MAX },
                    )
                  : t("Энэ машин харьцуулалтад ороогүй байна.")}
              </span>
              <button
                type="button"
                disabled={full}
                onClick={() => toggle(car.id)}
                className="flex h-9 items-center gap-1.5 rounded-xl bg-dark px-3.5 font-bold text-white disabled:opacity-40"
              >
                <Plus className="size-4" />
                {t("Нэмэх")}
              </button>
            </div>
          )}

          {rows.length > 1 && (
            <div className="mb-3 flex justify-end">
              <DiffToggle checked={diffOnly} onChange={setDiffOnly} />
            </div>
          )}

          {waiting && !rows.length ? (
            <div className="h-64 animate-pulse rounded-2xl bg-muted" />
          ) : (
            <div className="no-scrollbar -mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
              <CompareTable
                cars={rows}
                diffOnly={diffOnly}
                onRemove={remove}
                onAdd={full ? undefined : () => setPicking(true)}
                currentId={car.id}
                colWidth="minmax(150px, 220px)"
              />
            </div>
          )}
          {rows.length === 1 && (
            <p className="mt-3 text-sm text-muted-foreground">
              {t("Доорх төстэй машинуудаас сонгоод харьцуулна уу.")}
            </p>
          )}

          <section className="mt-8">
            <div className="flex items-end justify-between gap-3">
              <h3 className="text-lg font-bold">{t("Төстэй машинууд")}</h3>
              <button
                type="button"
                onClick={() => setPicking(true)}
                disabled={full}
                className="flex h-9 items-center gap-1.5 rounded-xl px-3 text-sm font-bold text-primary hover:bg-primary-soft disabled:opacity-40"
              >
                <Search className="size-4" />
                {t("Бусад машин хайх")}
              </button>
            </div>
            {similar.loading && !similar.data ? (
              <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4">
                {Array.from({ length: 4 }, (_, i) => (
                  <div
                    key={i}
                    className="aspect-[4/5] animate-pulse rounded-xl bg-muted"
                  />
                ))}
              </div>
            ) : !similar.data?.length ? (
              <p className="mt-3 text-sm text-muted-foreground">
                {t("Тохирох зар олдсонгүй")}
              </p>
            ) : (
              <ul className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4">
                {similar.data.map((c) => {
                  const on = isCompared(c.id);
                  const blocked = full && !on;
                  return (
                    <li key={c.id}>
                      <button
                        type="button"
                        aria-pressed={on}
                        disabled={blocked}
                        title={
                          blocked
                            ? t("Хамгийн ихдээ {n} машин", { n: COMPARE_MAX })
                            : undefined
                        }
                        onClick={() => toggle(c.id)}
                        className={cn(
                          "group relative flex w-full flex-col overflow-hidden rounded-xl border-2 bg-white p-1.5 text-left transition disabled:cursor-not-allowed disabled:opacity-50",
                          on
                            ? "border-primary"
                            : "border-border hover:border-foreground/40",
                        )}
                      >
                        <CarImage
                          id={c.id}
                          image={c.image}
                          bodyType={c.body_type_name}
                          size="thumb"
                          className="aspect-[4/3] w-full rounded-lg"
                        />
                        <span
                          className={cn(
                            "absolute right-3 top-3 grid size-8 place-items-center rounded-full shadow-sm",
                            on
                              ? "bg-primary text-white"
                              : "bg-white text-primary",
                          )}
                        >
                          {on ? (
                            <Check className="size-4" />
                          ) : (
                            <Plus className="size-4" />
                          )}
                        </span>
                        <span className="mt-2 block truncate px-1 text-sm font-semibold">
                          {carTitle(c, t)}
                          {c.manufactured_year ? (
                            <span className="font-normal text-muted-foreground">
                              {" "}
                              · {c.manufactured_year}
                            </span>
                          ) : null}
                        </span>
                        <span className="mb-1 mt-0.5 block truncate px-1 text-xs text-muted-foreground">
                          <span className="font-bold text-primary">
                            {formatPriceShort(c.price, t)}
                          </span>
                          {c.mileage != null &&
                            ` · ${t("{n} км", { n: formatNumber(c.mileage) })}`}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {rows.length > 1 && (
            <Link
              href="/compare"
              onClick={onClose}
              className="mt-6 flex h-12 items-center justify-center gap-2 rounded-xl bg-primary font-bold text-white hover:bg-primary-hover sm:hidden"
            >
              {t("Бүтэн хуудсаар харах")}
              <ArrowRight className="size-4" />
            </Link>
          )}
        </div>
        {/* Inside the dialog so its clicks don't reach the backdrop and close this modal too. */}
        {picking && <ComparePicker onClose={closePicker} />}
      </div>
    </div>
  );
}
