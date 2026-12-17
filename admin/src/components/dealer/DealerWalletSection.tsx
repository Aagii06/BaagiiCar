"use client";

import { usePrompt, useConfirm } from "@/components/common/Confirm";
import { ErrorState, ListSkeleton } from "@/components/common/States";
import { errorMessage, useToast } from "@/components/common/Toast";
import QpayPanel from "@/components/payment/QpayPanel";
import TransactionRow from "@/components/payment/TransactionRow";
import {
  adjustBalance,
  approveTopup,
  getDealerBalances,
  getPaymentInfo,
  listTransactions,
  rejectTopup,
  type Transaction,
} from "@/lib/api/payments";
import { tr } from "@/lib/i18n/translations";
import { useApi } from "@/lib/useApi";
import { formatMoney } from "@/lib/utils";
import {
  ArrowDownLeft,
  ArrowUpRight,
  Check,
  History,
  Plus,
  QrCode,
  Wallet,
} from "lucide-react";
import { useState } from "react";
import TransactionHistorySheet from "./TransactionHistorySheet";

/** Admin: a dealer's balance, manual adjustment, bank top-ups to confirm and transaction history. */
export default function DealerWalletSection({
  dealerId,
  dealerName,
}: {
  dealerId: number;
  dealerName: string;
}) {
  const toast = useToast();
  const confirm = useConfirm();
  const prompt = usePrompt();
  const [version, setVersion] = useState(0);
  const balances = useApi(getDealerBalances, String(version));
  const txs = useApi(
    () => listTransactions({ dealer_id: dealerId, limit: 100 }),
    `${dealerId}:${version}`,
  );
  const info = useApi(getPaymentInfo);
  const totals = balances.data?.find((d) => d.id === dealerId);
  const balance = totals?.balance ?? 0;
  // An open QPay invoice for this dealer: its amount.
  const [qpayAmount, setQpayAmount] = useState<number | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  const refresh = () => setVersion((v) => v + 1);

  const run = async (action: () => Promise<void>, done: string) => {
    try {
      await action();
      toast(done);
      refresh();
    } catch (err) {
      toast(errorMessage(err), "error");
    }
  };

  const approve = async (tx: Transaction) => {
    const ok = await confirm({
      title: tr("Шилжүүлэг орсныг баталгаажуулах уу?"),
      message: tr(
        "{dealer} дилерийн дансанд {amount} нэмэгдэнэ. Банкны хуулгаасаа шалгасан эсэхээ нягтална уу.",
        { dealer: dealerName, amount: formatMoney(tx.amount) },
      ),
      confirmLabel: tr("Батлах"),
      tone: "success",
      icon: Check,
    });
    if (ok)
      await run(
        () => approveTopup(tx.id),
        tr("Баталгаажууллаа, дилерийн дансанд орлоо"),
      );
  };

  const reject = async (tx: Transaction) => {
    const reason = await prompt({
      title: tr("Хүсэлтийг буцаах уу?"),
      label: tr("Шалтгаан"),
      placeholder: tr("Жишээ нь: шилжүүлэг ороогүй"),
      confirmLabel: tr("Буцаах"),
      tone: "danger",
    });
    if (reason) await run(() => rejectTopup(tx.id, reason), tr("Буцаалаа"));
  };

  /** Admin adds money by hand (cash, a transfer checked outside the panel…); always positive. */
  const add = async () => {
    const raw = await prompt({
      title: tr("{dealer} — дансанд нэмэх", { dealer: dealerName }),
      message: tr("Одоогийн үлдэгдэл {balance}.", {
        balance: formatMoney(balance),
      }),
      label: tr("Дүн (₮)"),
      placeholder: "50,000",
      confirmLabel: tr("Үргэлжлүүлэх"),
      icon: Plus,
      money: true,
    });
    if (!raw) return;
    const amount = Number(raw);
    if (!Number.isInteger(amount) || amount <= 0)
      return toast(tr("Дүн буруу байна"), "error");
    const note = await prompt({
      title: tr("Тайлбар"),
      label: tr("Хаанаас орсон бэ?"),
      placeholder: tr("Жишээ нь: бэлнээр төлсөн"),
      confirmLabel: tr("Нэмэх"),
    });
    if (note)
      await run(() => adjustBalance(dealerId, amount, note), tr("Хадгаллаа"));
  };

  const qpay = async () => {
    const raw = await prompt({
      title: tr("{dealer} — QPay нэхэмжлэх", { dealer: dealerName }),
      message: tr("Төлөгдмөгц дилерийн дансанд автоматаар орно."),
      label: tr("Дүн (₮)"),
      placeholder: "50,000",
      confirmLabel: tr("Нэхэмжлэх үүсгэх"),
      icon: QrCode,
      money: true,
    });
    if (!raw) return;
    const amount = Number(raw);
    if (!Number.isInteger(amount) || amount < 100)
      return toast(tr("Дүн буруу байна"), "error");
    setQpayAmount(amount);
  };

  const onPaid = () => {
    setQpayAmount(null);
    toast(tr("Төлбөр орлоо, дилерийн дансанд нэмэгдлээ"));
    refresh();
  };

  if ((balances.loading && !balances.data) || (txs.loading && !txs.data))
    return <ListSkeleton />;
  const error = balances.error ?? txs.error;
  if (error) return <ErrorState message={error.message} onRetry={refresh} />;
  const rows = txs.data?.rows ?? [];
  const pending = rows.filter((t) => t.status === "pending");
  const history = rows.filter((t) => t.status !== "pending");

  return (
    <div>
      <section className="flex items-start gap-3 rounded-2xl bg-linear-to-br from-primary to-orange-500 p-5 text-white shadow-md shadow-primary/30">
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-2 text-sm font-semibold text-white/80">
            <Wallet className="size-4" />
            {tr("Дансны үлдэгдэл")}
          </p>
          <p className="mt-1 font-display text-3xl font-bold">
            {formatMoney(balance)}
          </p>
          {/* Үлдэгдэл = орсон − зарцуулсан */}
          <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
            <div className="rounded-xl bg-white/15 px-2.5 py-2">
              <p className="flex items-center gap-1 font-semibold text-white/80">
                <ArrowDownLeft className="size-3.5" />
                {tr("Орсон")}
              </p>
              <p className="mt-0.5 text-sm font-bold">
                +{formatMoney(totals?.total_in ?? 0)}
              </p>
            </div>
            <div className="rounded-xl bg-white/15 px-2.5 py-2">
              <p className="flex items-center gap-1 font-semibold text-white/80">
                <ArrowUpRight className="size-3.5" />
                {tr("Зарцуулсан")}
              </p>
              <p className="mt-0.5 text-sm font-bold">
                −{formatMoney(totals?.total_out ?? 0)}
              </p>
            </div>
          </div>
        </div>
        <div className="flex shrink-0 flex-col gap-2">
          <button
            type="button"
            onClick={add}
            className="flex items-center gap-1.5 rounded-xl bg-white px-3 py-2 text-sm font-bold text-primary"
          >
            <Plus className="size-4" strokeWidth={2.6} />
            {tr("Нэмэх")}
          </button>
          <button
            type="button"
            onClick={() => setShowHistory(true)}
            className="flex items-center gap-1.5 rounded-xl bg-white/20 px-3 py-2 text-sm font-bold text-white hover:bg-white/30"
          >
            <History className="size-4" />
            {tr("Түүх")}
          </button>
          {info.data?.qpay && (
            <button
              type="button"
              onClick={qpay}
              className="flex items-center gap-1.5 rounded-xl bg-white/20 px-3 py-2 text-sm font-bold text-white hover:bg-white/30"
            >
              <QrCode className="size-4" />
              QPay
            </button>
          )}
        </div>
      </section>

      {qpayAmount && (
        <div className="mt-4">
          <QpayPanel
            key={qpayAmount}
            amount={qpayAmount}
            dealerId={dealerId}
            onPaid={onPaid}
            onClose={() => setQpayAmount(null)}
          />
        </div>
      )}

      {pending.length > 0 && (
        <>
          <h2 className="mb-2 mt-6 font-bold">
            {tr("{n} хүсэлт хүлээгдэж буй", { n: pending.length })}
          </h2>
          <div className="divide-y divide-border overflow-hidden rounded-2xl bg-card">
            {pending.map((tx) => (
              <TransactionRow
                key={tx.id}
                tx={tx}
                onApprove={() => approve(tx)}
                onReject={() => reject(tx)}
              />
            ))}
          </div>
        </>
      )}

      {showHistory && (
        <TransactionHistorySheet
          dealerName={dealerName}
          rows={history}
          onClose={() => setShowHistory(false)}
        />
      )}
    </div>
  );
}
