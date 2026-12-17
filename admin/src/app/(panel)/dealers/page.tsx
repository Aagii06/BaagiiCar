"use client";

import DealerCarsSheet from "@/components/car/DealerCarsSheet";
import { DealerAvatar } from "@/components/car/DealerPicker";
import { inputClass } from "@/components/common/Field";
import {
  EmptyState,
  ErrorState,
  ListSkeleton,
} from "@/components/common/States";
import PageHeader from "@/components/layout/PageHeader";
import { listDealers } from "@/lib/api/admin";
import { getDealerBalances } from "@/lib/api/payments";
import type { Dealer } from "@/lib/api/types";
import { useApi } from "@/lib/useApi";
import { useBackTo, withFrom } from "@/lib/useBackTo";
import { ChevronRight, Plus } from "lucide-react";
import Link from "next/link";
import { Suspense, useState } from "react";
import { tr } from "@/lib/i18n/translations";

/** Dealer registry: showrooms that ads and admin / dealer users belong to. */
export default function DealersPage() {
  return (
    <Suspense
      fallback={
        <ListSkeleton
          avatar="square"
          className="-mx-4 -mt-4 divide-y divide-border border-b border-border bg-white"
        />
      }
    >
      <DealersList />
    </Suspense>
  );
}

function DealersList() {
  // Opened from home (`?from=home`) → back returns there, else to Профайл.
  const { from, back } = useBackTo("/profile");
  const [search, setSearch] = useState("");
  const [q, setQ] = useState("");
  const dealers = useApi(() => listDealers(q), q);
  // Bank top-ups waiting for the admin, per dealer; the list still shows if this fails.
  const balances = useApi(getDealerBalances);
  const pendingOf = new Map(balances.data?.map((b) => [b.id, b.pending]));
  // Dealer whose ads are open in the full-screen sheet.
  const [carsOf, setCarsOf] = useState<Dealer | null>(null);

  return (
    <>
      <PageHeader
        title={tr("Дилерүүд")}
        back={back}
        aside={
          <Link
            href={withFrom("/dealers/new", from)}
            className="flex items-center gap-1 rounded-xl bg-primary px-3 py-2 text-sm font-bold text-white"
          >
            <Plus className="size-4" strokeWidth={2.6} />
            {tr("Бүртгэх")}
          </Link>
        }
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setQ(search);
          }}
        >
          <input
            className={inputClass}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onBlur={() => setQ(search)}
            placeholder={tr("Дилерийн нэр эсвэл утас")}
          />
        </form>
      </PageHeader>

      {dealers.loading && !dealers.data ? (
        <ListSkeleton
          avatar="square"
          className="-mx-4 -mt-4 divide-y divide-border border-b border-border bg-white"
        />
      ) : dealers.error ? (
        <ErrorState message={dealers.error.message} onRetry={dealers.reload} />
      ) : !dealers.data?.rows.length ? (
        <EmptyState
          title={q ? tr("Дилер олдсонгүй") : tr("Бүртгэлтэй дилер алга")}
        />
      ) : (
        // Edge to edge, right under the header (cancels main's px-4 and the header's mb-4).
        <div className="-mx-4 -mt-4 divide-y divide-border border-b border-border bg-white">
          {dealers.data.rows.map((d) => (
            // The row opens the dealer; the right button (outside the link) its ads in a sheet.
            <div key={d.id} className="flex items-center hover:bg-muted/60">
              <Link
                href={withFrom(`/dealers/${d.id}`, from)}
                className="flex min-w-0 flex-1 items-center gap-3 py-3 pl-4"
              >
                <DealerAvatar dealer={d} className="size-10" />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{d.name}</p>
                  <p className="truncate text-xs text-muted-foreground">
                    {[d.phonenumber, d.address].filter(Boolean).join(" · ")}
                  </p>
                  {(pendingOf.get(d.id) ?? 0) > 0 && (
                    <span className="mt-0.5 inline-block rounded-full bg-amber-soft px-2 py-0.5 text-[11px] font-bold text-amber-ink">
                      {tr("{n} хүсэлт хүлээгдэж буй", {
                        n: pendingOf.get(d.id)!,
                      })}
                    </span>
                  )}
                </div>
                {d.status !== "active" && (
                  <span className="text-[10px] font-semibold text-destructive">
                    {tr("Идэвхгүй")}
                  </span>
                )}
              </Link>
              {/* Nothing to show for a dealer without ads, so the button stays inert. */}
              <button
                type="button"
                disabled={d.car_count === 0}
                onClick={() => setCarsOf(d)}
                className="mx-3 flex shrink-0 items-center gap-0.5 rounded-lg bg-muted px-2.5 py-1.5 text-xs font-bold text-foreground hover:bg-border disabled:pointer-events-none disabled:opacity-40"
              >
                {tr("Зарууд")}
                {d.car_count != null && (
                  <span className="ml-0.5 rounded-full bg-primary px-1.5 text-[10px] leading-4 text-white">
                    {d.car_count}
                  </span>
                )}
                <ChevronRight className="size-3.5" strokeWidth={2.6} />
              </button>
            </div>
          ))}
        </div>
      )}

      {carsOf && (
        <DealerCarsSheet
          dealer={carsOf}
          onClose={() => {
            setCarsOf(null);
            // Ads may have been deleted in the sheet, so refresh the counts.
            dealers.reload();
          }}
        />
      )}
    </>
  );
}
