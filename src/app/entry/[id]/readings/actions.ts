"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getCurrentProfile } from "@/lib/auth";
import { readEntryPhotos } from "@/lib/changerReadings";
import { visionConfigured } from "@/lib/changerVision";
import type { ChangerCounter } from "@/lib/supabase/types";

export interface ReadingState {
  error: string | null;
}

const COUNTERS: ChangerCounter[] = ["lcd_left", "lcd_right", "red"];

/** Owner-only: (re)read the counters from this entry's photos. */
export async function readPhotosNow(
  entryId: string,
  _prev: ReadingState
): Promise<ReadingState> {
  const profile = await getCurrentProfile();
  if (!profile || profile.role !== "owner") return { error: "Owner only." };
  if (!visionConfigured()) {
    return {
      error:
        "Photo reading isn't switched on yet. It needs the ANTHROPIC_API_KEY setting in Vercel.",
    };
  }

  const supabase = await createClient();
  const result = await readEntryPhotos(supabase, entryId);
  if (result.error) return { error: result.error };

  revalidatePath(`/entry/${entryId}`);
  return { error: null };
}

/** Owner-only: correct a misread counter. Marks it as owner-edited. */
export async function saveReading(
  _prev: ReadingState,
  formData: FormData
): Promise<ReadingState> {
  const profile = await getCurrentProfile();
  if (!profile || profile.role !== "owner") return { error: "Owner only." };

  const entryId = String(formData.get("entry_id") ?? "");
  const counter = String(formData.get("counter") ?? "") as ChangerCounter;
  const raw = String(formData.get("value") ?? "").trim();
  const value = Number(raw);

  if (!entryId || !COUNTERS.includes(counter)) return { error: "Unknown counter." };
  if (!/^\d{1,5}$/.test(raw) || !Number.isInteger(value)) {
    return { error: "Enter the whole number shown on the display (up to 5 digits)." };
  }

  const supabase = await createClient();
  const { error } = await supabase.from("changer_readings").upsert(
    {
      entry_id: entryId,
      counter,
      value,
      source: "owner",
      confident: true,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "entry_id,counter" }
  );
  if (error) return { error: "Couldn't save that reading." };

  revalidatePath(`/entry/${entryId}`);
  return { error: null };
}
