"use client";

import { useActionState, useState } from "react";
import { readPhotosNow, saveReading, type ReadingState } from "./actions";

const initial: ReadingState = { error: null };

export function ReadPhotosButton({
  entryId,
  label = "Read the photos",
}: {
  entryId: string;
  label?: string;
}) {
  const [state, action, pending] = useActionState(readPhotosNow.bind(null, entryId), initial);
  return (
    <form action={action} className="mt-2">
      <button
        type="submit"
        disabled={pending}
        className="rounded-lg border border-neutral-300 px-3 py-1.5 text-sm font-medium text-neutral-700 hover:bg-neutral-100 disabled:opacity-60"
      >
        {pending ? "Reading the photos…" : label}
      </button>
      {state.error && <p className="mt-1 text-xs text-red-600">{state.error}</p>}
    </form>
  );
}

export function ReadingEditor({
  entryId,
  counter,
  value,
}: {
  entryId: string;
  counter: string;
  value: number;
}) {
  const [editing, setEditing] = useState(false);
  const [state, action, pending] = useActionState(async (prev: ReadingState, fd: FormData) => {
    const result = await saveReading(prev, fd);
    if (!result.error) setEditing(false);
    return result;
  }, initial);

  if (!editing) {
    return (
      <span className="whitespace-nowrap">
        {value}{" "}
        <button
          type="button"
          onClick={() => setEditing(true)}
          className="text-xs text-blue-600 underline"
        >
          edit
        </button>
      </span>
    );
  }

  return (
    <form action={action} className="flex flex-wrap items-center gap-1">
      <input type="hidden" name="entry_id" value={entryId} />
      <input type="hidden" name="counter" value={counter} />
      <input
        name="value"
        type="number"
        inputMode="numeric"
        min="0"
        max="99999"
        step="1"
        defaultValue={value}
        required
        className="w-20 rounded border border-neutral-300 px-2 py-1 text-sm"
      />
      <button
        type="submit"
        disabled={pending}
        className="rounded bg-blue-600 px-2 py-1 text-xs font-medium text-white disabled:opacity-60"
      >
        {pending ? "Saving…" : "Save"}
      </button>
      <button
        type="button"
        onClick={() => setEditing(false)}
        className="text-xs text-neutral-500 underline"
      >
        cancel
      </button>
      {state.error && <p className="w-full text-xs text-red-600">{state.error}</p>}
    </form>
  );
}
