import "server-only";

import type { createClient } from "@/lib/supabase/server";
import { analyzeChangerPhoto, type CounterReading } from "@/lib/changerVision";
import type { ChangerCounter } from "@/lib/supabase/types";

type Supabase = Awaited<ReturnType<typeof createClient>>;

export const COUNTER_LABELS: Record<ChangerCounter, string> = {
  lcd_left: "Left green screen (board 646)",
  lcd_right: "Right green screen (board 766)",
  red: "Red display (board 207)",
};
export const COUNTER_ORDER: ChangerCounter[] = ["lcd_left", "lcd_right", "red"];

/** The displays are 5 digits, so a counter wraps from 99999 back to 0. */
export const COUNTER_MODULUS = 100000;

/**
 * Reads the counters off every collection photo stored for an entry and saves
 * them (never overwriting a reading the owner has edited). Safe to call more
 * than once. Returns how many counters it found, or why it couldn't.
 */
export async function readEntryPhotos(
  supabase: Supabase,
  entryId: string
): Promise<{ found: number; error: string | null }> {
  const { data: photos } = await supabase
    .from("photos")
    .select("storage_path")
    .eq("entry_id", entryId)
    .eq("kind", "other")
    .order("uploaded_at", { ascending: true });
  if (!photos || photos.length === 0) return { found: 0, error: "No photos to read." };

  const best = new Map<ChangerCounter, CounterReading>();
  let unavailable: string | null = null;

  for (const photo of photos) {
    const { data: blob } = await supabase.storage
      .from("entry-photos")
      .download(photo.storage_path);
    if (!blob) continue;

    const mediaType = (blob.type || "image/jpeg") as
      | "image/jpeg"
      | "image/png"
      | "image/webp"
      | "image/gif";
    const base64 = Buffer.from(await blob.arrayBuffer()).toString("base64");

    const result = await analyzeChangerPhoto({ base64, mediaType }, "read");
    if (result.status === "unavailable") {
      unavailable = result.reason;
      continue;
    }
    for (const r of result.readings) {
      const existing = best.get(r.counter);
      // Prefer a confident reading over an unsure one; otherwise keep the first.
      if (!existing || (!existing.confident && r.confident)) best.set(r.counter, r);
    }
  }

  if (best.size === 0) {
    return { found: 0, error: unavailable ?? "Couldn't read any counters from the photos." };
  }

  const { error } = await supabase.rpc("record_changer_readings", {
    p_entry_id: entryId,
    p_readings: [...best.values()],
  });
  if (error) return { found: 0, error: "Couldn't save the readings." };
  return { found: best.size, error: null };
}
