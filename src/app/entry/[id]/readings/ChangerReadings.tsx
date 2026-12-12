import { createClient } from "@/lib/supabase/server";
import { formatMoney } from "@/lib/formatMoney";
import {
  COUNTER_LABELS,
  COUNTER_MODULUS,
  COUNTER_ORDER,
} from "@/lib/changerReadings";
import type { ChangerCounter } from "@/lib/supabase/types";
import { ReadPhotosButton, ReadingEditor } from "./ReadingControls";

interface Reading {
  value: number;
  source: "auto" | "owner";
  confident: boolean;
}

/**
 * OWNER-ONLY block shown inside the "Inside of Changer Photo" box: what each
 * counter reads in this collection's photos, what it read last time, and the
 * dollars that went in between (= this collection's total), checked against
 * the bank deposit. Employees never get this component.
 */
export async function ChangerReadings({
  entryId,
  entryDate,
  locationId,
  depositAmount,
}: {
  entryId: string;
  entryDate: string;
  locationId: string;
  depositAmount: number | null;
}) {
  const supabase = await createClient();

  const [{ data: currentRows }, { data: earlierEntries }] = await Promise.all([
    supabase
      .from("changer_readings")
      .select("counter, value, source, confident")
      .eq("entry_id", entryId),
    supabase
      .from("collection_entries")
      .select("id, date")
      .eq("location_id", locationId)
      .lt("date", entryDate)
      .order("date", { ascending: false })
      .limit(12),
  ]);

  const current = new Map<ChangerCounter, Reading>();
  for (const r of currentRows ?? []) {
    current.set(r.counter, { value: r.value, source: r.source, confident: r.confident });
  }

  // Most recent EARLIER collection that has a reading, per counter.
  const earlierIds = (earlierEntries ?? []).map((e) => e.id);
  const dateById = new Map((earlierEntries ?? []).map((e) => [e.id, e.date]));
  const { data: earlierRows } = earlierIds.length
    ? await supabase
        .from("changer_readings")
        .select("entry_id, counter, value")
        .in("entry_id", earlierIds)
    : { data: [] };

  const previous = new Map<ChangerCounter, { value: number; date: string }>();
  for (const e of earlierEntries ?? []) {
    for (const r of earlierRows ?? []) {
      if (r.entry_id === e.id && !previous.has(r.counter)) {
        previous.set(r.counter, { value: r.value, date: dateById.get(e.id) ?? "" });
      }
    }
  }

  const rows = COUNTER_ORDER.map((counter) => {
    const cur = current.get(counter);
    const prev = previous.get(counter);
    let diff: number | null = null;
    let rolledOver = false;
    if (cur && prev) {
      diff = cur.value - prev.value;
      if (diff < 0) {
        // The counter wrapped past 99999 since last time (or a digit was
        // misread) - assume a wrap and flag it for a look.
        diff += COUNTER_MODULUS;
        rolledOver = true;
      }
    }
    return { counter, cur, prev, diff, rolledOver };
  });
  const counted = rows.filter((r) => r.diff !== null).length;
  const total = rows.reduce((sum, r) => sum + (r.diff ?? 0), 0);
  const anyRollover = rows.some((r) => r.rolledOver);
  const anyUnsure = rows.some((r) => r.cur && !r.cur.confident && r.cur.source === "auto");

  const haveAny = current.size > 0;
  const complete = counted === COUNTER_ORDER.length;
  const mismatch =
    complete && depositAmount !== null ? Math.round((total - depositAmount) * 100) / 100 : null;

  return (
    <div className="mt-4 border-t border-neutral-100 pt-3">
      <h3 className="mb-1 text-sm font-semibold text-neutral-900">Changer counters</h3>

      {!haveAny ? (
        <>
          <p className="text-sm text-neutral-500">
            The numbers on these photos haven&apos;t been read yet.
          </p>
          <ReadPhotosButton entryId={entryId} />
        </>
      ) : (
        <>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[340px] text-sm">
              <thead>
                <tr className="text-left text-neutral-500">
                  <th className="pb-1 pr-2 font-medium">Counter</th>
                  <th className="border-l border-neutral-200 pb-1 pl-2 font-medium">Now</th>
                  <th className="border-l border-neutral-200 pb-1 pl-2 font-medium">Last time</th>
                  <th className="border-l border-neutral-200 pb-1 pl-2 font-medium">$ in</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.counter} className="border-t border-neutral-100 align-top">
                    <td className="py-1.5 pr-2 text-neutral-800">{COUNTER_LABELS[r.counter]}</td>
                    <td className="border-l border-neutral-200 py-1.5 pl-2 text-neutral-700">
                      {r.cur ? (
                        <>
                          <ReadingEditor
                            entryId={entryId}
                            counter={r.counter}
                            value={r.cur.value}
                          />
                          <div className="text-xs">
                            {r.cur.source === "owner" ? (
                              <span className="text-neutral-400">edited by you</span>
                            ) : r.cur.confident ? (
                              <span className="text-neutral-400">auto-read</span>
                            ) : (
                              <span className="text-amber-700">unsure - check the photo</span>
                            )}
                          </div>
                        </>
                      ) : (
                        <span className="text-neutral-400">not read</span>
                      )}
                    </td>
                    <td className="border-l border-neutral-200 py-1.5 pl-2 whitespace-nowrap text-neutral-600">
                      {r.prev ? (
                        <>
                          {r.prev.value}
                          <div className="text-xs text-neutral-400">{r.prev.date}</div>
                        </>
                      ) : (
                        <span className="text-neutral-400">none</span>
                      )}
                    </td>
                    <td className="border-l border-neutral-200 py-1.5 pl-2 whitespace-nowrap text-neutral-800">
                      {r.diff !== null ? (
                        <>
                          {formatMoney(r.diff)}
                          {r.rolledOver && (
                            <div className="text-xs text-amber-700">counter wrapped?</div>
                          )}
                        </>
                      ) : (
                        <span className="text-neutral-400">-</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {complete ? (
            <div className="mt-3 rounded-lg bg-blue-50 p-3 text-sm">
              <p className="font-semibold text-blue-900">
                Total collected from the changer: {formatMoney(total)}
              </p>
              {depositAmount === null ? (
                <p className="mt-1 text-xs text-blue-700">
                  No bank deposit recorded yet to compare with.
                </p>
              ) : mismatch === 0 ? (
                <p className="mt-1 text-xs text-green-700">
                  ✓ Matches the bank deposit ({formatMoney(depositAmount)}).
                </p>
              ) : (
                <p className="mt-1 text-xs text-amber-700">
                  Differs from the bank deposit ({formatMoney(depositAmount)}) by{" "}
                  {formatMoney(Math.abs(mismatch ?? 0))}
                  {(mismatch ?? 0) > 0 ? " (counters are higher)" : " (deposit is higher)"}.
                </p>
              )}
              {(anyRollover || anyUnsure) && (
                <p className="mt-1 text-xs text-amber-700">
                  {anyRollover && "A counter looks like it wrapped past 99999 - confirm that. "}
                  {anyUnsure && "A reading was marked unsure - compare it with the photo."}
                </p>
              )}
            </div>
          ) : (
            <p className="mt-3 text-sm text-neutral-500">
              {counted === 0 && previous.size === 0
                ? "This is the first collection with readings, so there's nothing to compare with yet. The total will appear from the next collection."
                : "The total needs all three counters read in both this collection and the one before."}
            </p>
          )}

          {current.size < COUNTER_ORDER.length && (
            <ReadPhotosButton entryId={entryId} label="Read the photos again" />
          )}
        </>
      )}
    </div>
  );
}
