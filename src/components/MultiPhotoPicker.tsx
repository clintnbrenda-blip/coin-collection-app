"use client";

import { useEffect, useRef, useState } from "react";
import { PhotoPickerInput } from "@/components/PhotoPickerInput";
import { deletePhotoDraft, loadPhotoDrafts, savePhotoDraft } from "@/lib/photoDraft";

/**
 * A short list of photo slots, each one a normal PhotoPickerInput (choose or
 * take photo). Starts with one slot; "Add another photo" appends more up to
 * `max`. Each slot submits under `${name}_${n}` — the server action collects
 * every field whose name starts with `${name}_`. Empty slots submit nothing.
 *
 * `persistScope` turns on draft saving: photos are kept in this device's
 * IndexedDB as they're picked and restored when the form is opened again
 * (see lib/photoDraft.ts). Pass the same scope string the text draft uses so
 * both go stale together. Leave it off (e.g. the edit form) for no drafts.
 * Clearing saved photos after a successful submit is done elsewhere
 * (clearDraftIfJustSubmitted in lib/entryDraft.ts).
 */
export function MultiPhotoPicker({
  name,
  max = 4,
  persistScope,
  onFilledCountChange,
  minSlots = 1,
  slotChecks,
}: {
  name: string;
  max?: number;
  /** How many slots to show from the start (and never fewer than). */
  minSlots?: number;
  /**
   * Per-slot label and quality check for the first slots (by position): e.g.
   * slot 1 must be the LCD screens, slot 2 the red display. Slots beyond the
   * list are plain, unchecked extras.
   */
  slotChecks?: {
    label: string;
    validate: (file: File) => Promise<{ ok: boolean; message?: string }>;
  }[];
  persistScope?: string;
  /** Called with how many slots currently hold a photo (restored ones included). */
  onFilledCountChange?: (count: number) => void;
}) {
  // Stable ids (not array indexes) so removing/adding never remounts a slot
  // that already holds a photo.
  const [slots, setSlots] = useState<number[]>(() =>
    Array.from({ length: minSlots }, (_, i) => i)
  );
  const [nextId, setNextId] = useState(minSlots);
  const [restored, setRestored] = useState<Record<number, File>>({});
  // Once the user touches the picker, a late-arriving restore must not
  // overwrite what they just did.
  const touched = useRef(false);
  // Which slots currently hold a photo, so the form can require a minimum.
  const [filled, setFilled] = useState<Record<number, boolean>>({});

  const filledCount = slots.filter((id) => filled[id]).length;
  useEffect(() => {
    onFilledCountChange?.(filledCount);
  }, [filledCount, onFilledCountChange]);

  useEffect(() => {
    if (!persistScope) return;
    let cancelled = false;
    loadPhotoDrafts(persistScope).then((saved) => {
      if (cancelled || touched.current || saved.length === 0) return;
      setRestored(Object.fromEntries(saved.map((r) => [r.id, r.file])));
      setFilled(Object.fromEntries(saved.map((r) => [r.id, true])));
      // Restored slots keep their ids; pad with fresh empty ones up to minSlots.
      const ids = saved.map((r) => r.id);
      let next = Math.max(...ids) + 1;
      while (ids.length < minSlots) ids.push(next++);
      setSlots(ids);
      setNextId(next);
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [persistScope]);

  function handleFileChange(id: number, file: File | null) {
    touched.current = true;
    setFilled((f) => ({ ...f, [id]: file !== null }));
    if (!persistScope) return;
    if (file) void savePhotoDraft(id, persistScope, file);
    else void deletePhotoDraft(id);
  }

  function removeSlot(id: number) {
    touched.current = true;
    setSlots((s) => s.filter((x) => x !== id));
    if (persistScope) void deletePhotoDraft(id);
  }

  return (
    <div className="space-y-4">
      {slots.map((id, i) => (
        // A slot that gets a restored photo remounts (new key) so the picker
        // can pre-fill itself from it on mount.
        <div key={restored[id] ? `restored-${id}` : id}>
          <PhotoPickerInput
            name={`${name}_${id}`}
            label={slotChecks?.[i]?.label ?? (slots.length > 1 ? `Photo ${i + 1}` : undefined)}
            validate={slotChecks?.[i]?.validate}
            initialFile={restored[id] ?? null}
            onFileChange={(file) => handleFileChange(id, file)}
          />
          {slots.length > minSlots && (
            <button
              type="button"
              onClick={() => removeSlot(id)}
              className="mt-1 text-xs text-neutral-500 underline"
            >
              Remove this slot
            </button>
          )}
        </div>
      ))}

      {slots.length < max && (
        <button
          type="button"
          onClick={() => {
            touched.current = true;
            setSlots((s) => [...s, nextId]);
            setNextId((n) => n + 1);
          }}
          className="w-full rounded-lg border border-dashed border-neutral-300 px-3 py-2 text-sm font-medium text-neutral-600 hover:bg-neutral-100"
        >
          + Add another photo
        </button>
      )}
    </div>
  );
}
