"use client";

import { useActionState, useState } from "react";
import { format, parseISO, subDays } from "date-fns";
import Link from "next/link";
import { AppHeader } from "@/components/AppHeader";
import { MultiPhotoPicker } from "@/components/MultiPhotoPicker";
import { groupChecklistItems, type ChecklistItem } from "@/lib/checklist";
import { MAX_ENTRY_PHOTOS, MIN_ENTRY_PHOTOS } from "@/lib/entryPhotos";
import { focusNextFieldOnEnter } from "@/lib/formKeyNav";
import { daysBetween } from "@/lib/dateMath";
import { formatMoney } from "@/lib/formatMoney";
import { updateEntry, type EditEntryState } from "./actions";

interface MachineGroupField {
  machineGroupId: string;
  name: string;
  qty: number;
  price: number;
  storeNumbers: string | null;
  quartersCollected: number;
}

interface VendingMachineField {
  vendingMachineId: string;
  name: string;
  cashCollected: number;
  quartersCollected: number;
}

const initialState: EditEntryState = { error: null };

export function EditEntryForm({
  entryId,
  employeeName,
  role,
  date: initialDate,
  daysSinceLast,
  previousEntryDate,
  machineGroups,
  vendingMachines,
  existingPhotos,
  depositAmount,
  checklistItems,
  checkedItems,
  signedBy,
  signedDate,
}: {
  entryId: string;
  employeeName: string;
  role: "owner" | "employee";
  date: string;
  daysSinceLast: string;
  previousEntryDate: string | null;
  machineGroups: MachineGroupField[];
  vendingMachines: VendingMachineField[];
  existingPhotos: { id: string; url: string | null }[];
  depositAmount: string;
  checklistItems: ChecklistItem[];
  checkedItems: string[];
  signedBy: string;
  signedDate: string;
}) {
  const boundAction = updateEntry.bind(null, entryId);
  const [state, formAction, pending] = useActionState(boundAction, initialState);

  const isOwner = role === "owner";
  const [date, setDate] = useState(initialDate);
  const [manualDays, setManualDays] = useState(daysSinceLast);

  // Owner only: the date the days are counted from. It starts out matching the
  // saved day count, and can be moved (e.g. forward one day to leave out a free
  // day) without touching the earlier collection itself.
  const [lastDate, setLastDate] = useState(() =>
    format(subDays(parseISO(initialDate), Math.round(Number(daysSinceLast))), "yyyy-MM-dd")
  );
  const [ownerDays, setOwnerDays] = useState(daysSinceLast);

  function changeDate(value: string) {
    setDate(value);
    if (value && lastDate) setOwnerDays(String(daysBetween(value, lastDate)));
  }
  function changeLastDate(value: string) {
    setLastDate(value);
    if (value && date) setOwnerDays(String(daysBetween(date, value)));
  }

  // Keep the saved count unless the date is actually changed, so saving some
  // other edit never undoes an adjustment the owner made.
  const employeeDays = !previousEntryDate
    ? manualDays
    : date === initialDate
      ? daysSinceLast
      : String(daysBetween(date, previousEntryDate));
  const effectiveDays = isOwner ? ownerDays : employeeDays;
  const daysLocked = isOwner || !!previousEntryDate;

  return (
    <div className="min-h-screen bg-neutral-50 pb-24">
      <AppHeader
        title="Edit Collection Entry"
        fullName={employeeName}
        role={role}
        activeTab="collection"
      />

      <form
        action={formAction}
        onKeyDown={focusNextFieldOnEnter}
        className="mx-auto max-w-2xl space-y-6 p-4"
      >
        <section className="rounded-xl border border-neutral-200 bg-white p-4">
          <h2 className="mb-3 font-semibold text-neutral-900">Visit details</h2>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-sm font-medium text-neutral-700">
                Date
              </label>
              <input
                type="date"
                name="date"
                value={date}
                onChange={(e) => changeDate(e.target.value)}
                required
                className="w-full rounded-lg border border-neutral-300 px-3 py-2.5 text-base"
              />
            </div>
            {isOwner && (
              <div>
                <label
                  htmlFor="last_collection_date"
                  className="mb-1 block text-sm font-medium text-neutral-700"
                >
                  Last collection date
                </label>
                <input
                  id="last_collection_date"
                  type="date"
                  value={lastDate}
                  max={date ? format(subDays(parseISO(date), 1), "yyyy-MM-dd") : undefined}
                  onChange={(e) => changeLastDate(e.target.value)}
                  required
                  className="w-full rounded-lg border border-neutral-300 px-3 py-2.5 text-base"
                />
              </div>
            )}
            <div>
              <label className="mb-1 block text-sm font-medium text-neutral-700">
                Days since last
              </label>
              <input
                type="number"
                step="0.5"
                min="0.5"
                name="days_since_last"
                value={effectiveDays}
                onChange={(e) => setManualDays(e.target.value)}
                readOnly={daysLocked}
                required
                className={`w-full rounded-lg border px-3 py-2.5 text-base ${
                  daysLocked
                    ? "border-neutral-200 bg-neutral-100 text-neutral-600"
                    : "border-neutral-300"
                }`}
              />
            </div>
          </div>
          <p className="mt-2 text-xs text-neutral-500">
            {isOwner
              ? `Days are counted from the last collection date. To leave out a free day, move that date forward one day.${
                  previousEntryDate ? ` (The previous visit was ${previousEntryDate}.)` : ""
                }`
              : previousEntryDate
              ? `Calculated automatically from the date above (previous visit was ${previousEntryDate}).`
              : "No previous entry found before this one — enter the days manually."}
          </p>
        </section>

        <section className="rounded-xl border border-neutral-200 bg-white p-4">
          <h2 className="mb-3 font-semibold text-neutral-900">Quarters collected</h2>
          <div className="space-y-3">
            {machineGroups.map((mg) => (
              <div key={mg.machineGroupId} className="flex items-center justify-between gap-3">
                <label
                  htmlFor={`quarters_${mg.machineGroupId}`}
                  className="text-sm text-neutral-700"
                >
                  {mg.storeNumbers && (
                    <span className="font-semibold text-neutral-900">#{mg.storeNumbers} · </span>
                  )}
                  {mg.name}
                  <span className="ml-1 text-xs text-neutral-400">
                    (qty {mg.qty} · {formatMoney(mg.price)})
                  </span>
                </label>
                <input
                  id={`quarters_${mg.machineGroupId}`}
                  name={`quarters_${mg.machineGroupId}`}
                  type="number"
                  inputMode="numeric"
                  min="0"
                  step="1"
                  placeholder="0"
                  defaultValue={mg.quartersCollected || undefined}
                  className="w-24 rounded-lg border border-neutral-300 px-3 py-2 text-right text-base"
                />
              </div>
            ))}
          </div>
        </section>

        <section className="rounded-xl border border-neutral-200 bg-white p-4">
          <h2 className="mb-3 font-semibold text-neutral-900">Vending</h2>
          <div className="space-y-4">
            {vendingMachines.map((vm) => (
              <div key={vm.vendingMachineId}>
                <p className="mb-1.5 text-sm font-medium text-neutral-700">{vm.name}</p>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block text-xs text-neutral-500">
                      Cash collected
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      name={`vending_cash_${vm.vendingMachineId}`}
                      placeholder="0"
                      defaultValue={vm.cashCollected || undefined}
                      className="w-full rounded-lg border border-neutral-300 px-3 py-2.5 text-base"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs text-neutral-500">
                      Quarters collected
                    </label>
                    <input
                      type="number"
                      step="1"
                      min="0"
                      name={`vending_quarters_${vm.vendingMachineId}`}
                      placeholder="0"
                      defaultValue={vm.quartersCollected || undefined}
                      className="w-full rounded-lg border border-neutral-300 px-3 py-2.5 text-base"
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="rounded-xl border border-neutral-200 bg-white p-4">
          <h2 className="mb-1 font-semibold text-neutral-900">Inside of Changer Photo</h2>
          <p className="mb-3 text-xs text-neutral-400">
            An entry needs at least {MIN_ENTRY_PHOTOS} photos.
          </p>
          {existingPhotos.length > 0 && (
            <div className="mb-4 grid grid-cols-2 gap-3">
              {existingPhotos.map((photo, i) => (
                <div key={photo.id}>
                  {photo.url ? (
                    // eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL, not worth Next's Image pipeline
                    <img
                      src={photo.url}
                      alt={`Collection photo ${i + 1}`}
                      className="h-32 w-full rounded-lg border border-neutral-200 object-cover"
                    />
                  ) : (
                    <div className="flex h-32 items-center justify-center rounded-lg border border-neutral-200 text-xs text-neutral-400">
                      Couldn&apos;t load
                    </div>
                  )}
                  <label className="mt-1 flex items-center gap-2 text-xs text-neutral-600">
                    <input
                      type="checkbox"
                      name="remove_photo"
                      value={photo.id}
                      className="h-4 w-4 rounded border-neutral-300"
                    />
                    Remove this photo
                  </label>
                </div>
              ))}
            </div>
          )}
          {existingPhotos.length < MAX_ENTRY_PHOTOS ? (
            <MultiPhotoPicker
              name="collection_photo"
              max={MAX_ENTRY_PHOTOS - existingPhotos.length}
            />
          ) : (
            <p className="text-xs text-neutral-500">
              This entry has the maximum of {MAX_ENTRY_PHOTOS} photos. Remove one to add another.
            </p>
          )}
        </section>

        <section className="rounded-xl border border-neutral-200 bg-white p-4">
          <h2 className="mb-1 font-semibold text-neutral-900">Bank deposit</h2>
          <p className="text-sm text-neutral-600">
            {depositAmount !== "0"
              ? `Currently recorded: ${formatMoney(Number(depositAmount))}.`
              : "Not recorded yet."}
          </p>
          <Link
            href={`/deposits/${entryId}`}
            className="mt-2 inline-block text-sm text-blue-600 hover:underline"
          >
            {depositAmount !== "0" ? "Update deposit" : "Submit deposit"} →
          </Link>
        </section>

        <section className="rounded-xl border border-neutral-200 bg-white p-4">
          <h2 className="mb-3 font-semibold text-neutral-900">Checklist</h2>
          {groupChecklistItems(checklistItems).map(([section, items]) => (
            <div key={section} className="mb-4 last:mb-0">
              <h3 className="mb-2 text-sm font-medium text-neutral-500">{section}</h3>
              <div className="space-y-2">
                {items.map((item) => (
                  <label key={item.key} className="flex items-start gap-2 text-sm text-neutral-800">
                    <input
                      type="checkbox"
                      name={`checklist_${item.key}`}
                      defaultChecked={checkedItems.includes(item.key)}
                      className="mt-0.5 h-4 w-4 rounded border-neutral-300"
                    />
                    {item.text}
                  </label>
                ))}
              </div>
            </div>
          ))}

          <div className="mt-4 grid grid-cols-2 gap-3 border-t border-neutral-100 pt-4">
            <div>
              <label className="mb-1 block text-sm font-medium text-neutral-700">
                Signed by
              </label>
              <input
                type="text"
                name="signed_by"
                defaultValue={signedBy}
                required
                className="w-full rounded-lg border border-neutral-300 px-3 py-2.5 text-base"
              />
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium text-neutral-700">
                Date
              </label>
              <input
                type="date"
                name="signed_date"
                defaultValue={signedDate}
                required
                className="w-full rounded-lg border border-neutral-300 px-3 py-2.5 text-base"
              />
            </div>
          </div>
        </section>

        {state.error && (
          <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">
            {state.error}
          </p>
        )}

        <button
          type="submit"
          disabled={pending}
          className="w-full rounded-lg bg-blue-600 px-4 py-3 text-base font-medium text-white transition hover:bg-blue-700 disabled:opacity-60"
        >
          {pending ? "Saving…" : "Save changes"}
        </button>
      </form>
    </div>
  );
}
