"use client";

import {
  CustomerAvatar,
  customerName,
} from "@/components/customer/CustomerAvatar";
import {
  Field,
  FormError,
  inputClass,
  PhoneInput,
  Select,
} from "@/components/common/Field";
import {
  EmptyState,
  ErrorState,
  FormSkeleton,
} from "@/components/common/States";
import { useConfirm } from "@/components/common/Confirm";
import { errorMessage, useToast } from "@/components/common/Toast";
import { DetailHeader } from "@/components/layout/PageHeader";
import {
  deleteCustomer,
  getCustomer,
  updateCustomer,
  type CustomerInput,
} from "@/lib/api/admin";
import type { Customer } from "@/lib/api/types";
import { useApi } from "@/lib/useApi";
import { useBackTo, withFrom } from "@/lib/useBackTo";
import { useRouteId } from "@/lib/useRouteId";
import { timeAgo } from "@/lib/utils";
import { Trash2, Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { Suspense, useState } from "react";
import { tr } from "@/lib/i18n/translations";
import { useDirty } from "@/lib/useDirty";

/** `listHref`: the list to return to after save / delete (keeps `?from=`). */
function CustomerForm({
  customer,
  listHref,
}: {
  customer: Customer;
  listHref: string;
}) {
  const router = useRouter();
  const toast = useToast();
  const confirm = useConfirm();
  const [f, setF] = useState({
    lastname: customer.lastname ?? "",
    firstname: customer.firstname ?? "",
    phonenumber: customer.phonenumber ?? "",
    email: customer.email ?? "",
    status:
      customer.status === "inactive" || customer.status === "blocked"
        ? customer.status
        : "active",
  });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // "Хадгалах" stays off until something changes.
  const { dirty } = useDirty(f);
  const set =
    (k: keyof typeof f) =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
      setF({ ...f, [k]: e.target.value });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy || !dirty) return;
    // They sign in with one of these, so at least one has to stay.
    if (!f.phonenumber && !f.email.trim())
      return setError(tr("Утас эсвэл и-мэйлийн аль нэгийг оруулна уу"));
    setBusy(true);
    setError(null);
    const body: CustomerInput = {
      lastname: f.lastname.trim() || null,
      firstname: f.firstname.trim() || null,
      phonenumber: f.phonenumber || null,
      email: f.email.trim() || null,
      status: f.status as CustomerInput["status"],
    };
    try {
      await updateCustomer(customer.id, body);
      toast(tr("Хадгаллаа"));
      router.push(listHref);
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };

  const [removing, setRemoving] = useState(false);
  const remove = async () => {
    const ok = await confirm({
      title: tr("Хэрэглэгчийг устгах уу?"),
      message: tr("{name} — дахин нэвтэрч чадахгүй болно.", {
        name: customerName(customer),
      }),
      confirmLabel: tr("Устгах"),
      tone: "danger",
      icon: Trash2,
    });
    if (!ok) return;
    setRemoving(true);
    try {
      await deleteCustomer(customer.id);
      toast(tr("Устгалаа"));
      router.push(listHref);
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setRemoving(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <section className="flex items-center gap-3 rounded-2xl bg-card p-4">
        <CustomerAvatar customer={customer} className="size-14" />
        <div className="min-w-0 text-xs text-muted-foreground">
          <p>
            {tr("Бүртгүүлсэн")}: {customer.created_at?.slice(0, 10) ?? "—"}
          </p>
          <p>
            {tr("Сүүлд нэвтэрсэн")}:{" "}
            {customer.last_login_at ? timeAgo(customer.last_login_at) : "—"}
          </p>
        </div>
      </section>

      <section className="space-y-4 rounded-2xl bg-card p-4">
        <div className="grid grid-cols-2 gap-3">
          <Field label={tr("Овог")}>
            <input
              className={inputClass}
              value={f.lastname}
              onChange={set("lastname")}
            />
          </Field>
          <Field label={tr("Нэр")}>
            <input
              className={inputClass}
              value={f.firstname}
              onChange={set("firstname")}
            />
          </Field>
        </div>
        <Field label={tr("Утасны дугаар")}>
          <PhoneInput
            autoComplete="off"
            placeholder="00000000"
            value={f.phonenumber}
            onChange={(phonenumber) => setF({ ...f, phonenumber })}
          />
        </Field>
        <Field label={tr("И-мэйл")}>
          <input
            className={inputClass}
            type="email"
            value={f.email}
            onChange={set("email")}
          />
        </Field>
        <Field
          label={tr("Төлөв")}
          hint={tr("Идэвхгүй хэрэглэгч вэб дээр нэвтэрч чадахгүй")}
        >
          <Select value={f.status} onChange={set("status")}>
            <option value="active">{tr("Идэвхтэй")}</option>
            <option value="inactive">{tr("Идэвхгүй")}</option>
            {/* Set by the backend when another account verified this customer's number by code. */}
            {customer.status === "blocked" && (
              <option value="blocked">{tr("Блоклогдсон")}</option>
            )}
          </Select>
        </Field>
      </section>

      <FormError message={error} />
      <button
        disabled={busy || !dirty}
        className="h-12 w-full rounded-xl bg-primary font-bold text-white disabled:opacity-60"
      >
        {busy ? tr("Хадгалж байна…") : tr("Хадгалах")}
      </button>
      <button
        type="button"
        onClick={remove}
        disabled={removing}
        className="inline-flex items-center justify-center gap-2 disabled:opacity-60 w-full rounded-xl bg-destructive-soft py-3 text-sm font-bold text-destructive"
      >
        {removing && <Loader2 className="size-4 animate-spin" />}
        {tr("Устгах")}
      </button>
    </form>
  );
}

export default function CustomerPage() {
  return (
    <Suspense fallback={<FormSkeleton />}>
      <CustomerDetail />
    </Suspense>
  );
}

function CustomerDetail() {
  const listHref = withFrom("/customers", useBackTo("/customers").from);
  const id = useRouteId();
  const data = useApi(() => getCustomer(id), id);

  return (
    <>
      <DetailHeader
        title={data.data ? customerName(data.data) : tr("Хэрэглэгч")}
        back={listHref}
      />
      {data.loading && !data.data ? (
        <FormSkeleton />
      ) : data.error ? (
        <ErrorState message={data.error.message} onRetry={data.reload} />
      ) : !data.data || data.data.status === "deleted" ? (
        <EmptyState title={tr("Хэрэглэгч олдсонгүй")} />
      ) : (
        <CustomerForm
          key={data.data.id}
          customer={data.data}
          listHref={listHref}
        />
      )}
    </>
  );
}
