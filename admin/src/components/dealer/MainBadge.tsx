import { tr } from "@/lib/i18n/translations";

/** Marks the main (first) item of a dealer's list on the form, when it has several. */
export default function MainBadge() {
  return (
    <span className="shrink-0 rounded-md bg-primary px-2 py-1 text-[11px] font-bold text-white">
      {tr("Үндсэн")}
    </span>
  );
}
