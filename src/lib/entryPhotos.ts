// Server-side helpers for photos attached to a collection entry (stored in the
// private `entry-photos` bucket, one row per photo in `photos`, kind "other" —
// deposit slips use kind "deposit_slip" and are handled separately).

import type { createClient } from "@/lib/supabase/server";

type Supabase = Awaited<ReturnType<typeof createClient>>;

export const MAX_ENTRY_PHOTOS = 4;
/** A collection can't be submitted with fewer photos than this. */
export const MIN_ENTRY_PHOTOS = 2;
const FIELD_PREFIX = "collection_photo_";

/** A submitted photo plus the note the form attached to it, if any. */
export interface CollectedPhoto {
  file: File;
  /** Set when the employee used a photo the quality check had rejected. */
  note: string | null;
}

/**
 * Image files submitted under collection_photo_* fields, capped at `limit`.
 * A photo's optional note travels in a sibling field named `<field>__note`.
 */
export function collectPhotos(formData: FormData, limit: number): CollectedPhoto[] {
  if (limit <= 0) return [];
  const out: CollectedPhoto[] = [];
  for (const [key, value] of formData.entries()) {
    if (!key.startsWith(FIELD_PREFIX) || key.endsWith("__note")) continue;
    if (!(value instanceof File) || value.size === 0 || !value.type.startsWith("image/")) continue;
    const note = formData.get(`${key}__note`);
    out.push({ file: value, note: typeof note === "string" && note ? note : null });
  }
  return out.slice(0, limit);
}

/** Just the files, for callers that don't care about notes. */
export function collectPhotoFiles(formData: FormData, limit: number): File[] {
  return collectPhotos(formData, limit).map((p) => p.file);
}

/**
 * Uploads files and records them. Stops at the first failure. Always returns
 * the storage paths that DID get uploaded so the caller can clean them up
 * (discardUploadedPhotos) if it decides to abandon the operation.
 */
export async function uploadEntryPhotos(
  supabase: Supabase,
  entryId: string,
  items: (File | CollectedPhoto)[]
): Promise<{ paths: string[]; error: string | null }> {
  const paths: string[] = [];
  for (const [i, item] of items.entries()) {
    const photo = item instanceof File ? item : item.file;
    const note = item instanceof File ? null : item.note;
    const ext =
      (photo.name.split(".").pop() || "jpg").replace(/[^a-z0-9]/gi, "").slice(0, 5) || "jpg";
    const path = `${entryId}/collection-${Date.now()}-${i}.${ext}`;

    const { error: uploadError } = await supabase.storage
      .from("entry-photos")
      .upload(path, photo, { contentType: photo.type });
    if (uploadError) return { paths, error: "Could not upload a photo. Try again." };
    paths.push(path);

    const { error: rowError } = await supabase
      .from("photos")
      .insert({ entry_id: entryId, storage_path: path, kind: "other", check_note: note });
    if (rowError) return { paths, error: "Could not save a photo. Try again." };
  }
  return { paths, error: null };
}

/** Removes uploaded files and their rows (e.g. after a failed save). */
export async function discardUploadedPhotos(supabase: Supabase, paths: string[]) {
  if (paths.length === 0) return;
  await supabase.from("photos").delete().in("storage_path", paths);
  await supabase.storage.from("entry-photos").remove(paths);
}

/** Collection photos for an entry, with short-lived signed URLs (null if signing failed). */
export async function getEntryPhotos(
  supabase: Supabase,
  entryId: string
): Promise<{ id: string; url: string | null }[]> {
  const { data: rows } = await supabase
    .from("photos")
    .select("id, storage_path")
    .eq("entry_id", entryId)
    .eq("kind", "other")
    .order("uploaded_at", { ascending: true });
  if (!rows || rows.length === 0) return [];

  const { data: signed } = await supabase.storage
    .from("entry-photos")
    .createSignedUrls(
      rows.map((r) => r.storage_path),
      3600
    );
  return rows.map((r) => ({
    id: r.id,
    url: signed?.find((s) => s.path === r.storage_path)?.signedUrl ?? null,
  }));
}
