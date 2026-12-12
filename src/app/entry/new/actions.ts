"use server";

import { redirect, RedirectType } from "next/navigation";
import { after } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getCurrentProfile } from "@/lib/auth";
import { getCheckedChecklistKeys, buildChecklistSnapshot } from "@/lib/checklist";
import {
  MAX_ENTRY_PHOTOS,
  MIN_ENTRY_PHOTOS,
  collectPhotos,
  uploadEntryPhotos,
} from "@/lib/entryPhotos";
import { readEntryPhotos } from "@/lib/changerReadings";

export interface SubmitEntryState {
  error: string | null;
}

export async function submitEntry(
  _prevState: SubmitEntryState,
  formData: FormData
): Promise<SubmitEntryState> {
  const profile = await getCurrentProfile();
  if (!profile) redirect("/login");

  const supabase = await createClient();

  const locationId = String(formData.get("location_id") ?? "");
  const date = String(formData.get("date") ?? "");
  const daysSinceLastRaw = String(formData.get("days_since_last") ?? "");
  const daysSinceLast = Number(daysSinceLastRaw);

  if (!locationId || !date) {
    return { error: "Missing location or date." };
  }
  if (!daysSinceLastRaw || !Number.isFinite(daysSinceLast) || daysSinceLast <= 0) {
    return {
      error: "Days since last collection must be a positive number.",
    };
  }

  // Photos are required. Checked before anything is saved, and independent of
  // the form's own disabled Submit button (which can't be trusted alone).
  const photoFiles = collectPhotos(formData, MAX_ENTRY_PHOTOS);
  if (photoFiles.length < MIN_ENTRY_PHOTOS) {
    return {
      error: `Please add at least ${MIN_ENTRY_PHOTOS} photos of the inside of the changer before submitting.`,
    };
  }

  // Snapshot the *current* machine groups at submit time.
  const { data: machineGroups, error: mgError } = await supabase
    .from("machine_groups")
    .select("id, qty, price")
    .eq("location_id", locationId)
    .eq("active", true)
    .order("display_order", { ascending: true });

  if (mgError || !machineGroups) {
    return { error: "Could not load machine groups. Try again." };
  }

  // 1. Create the entry.
  const { data: entry, error: entryError } = await supabase
    .from("collection_entries")
    .insert({
      location_id: locationId,
      employee_id: profile.id,
      date,
      days_since_last: daysSinceLast,
    })
    .select("id")
    .single();

  if (entryError || !entry) {
    if (entryError?.code === "23505") {
      return {
        error: `An entry already exists for ${date}. Edit that one instead of creating a new one.`,
      };
    }
    return { error: "Could not save the entry. Try again." };
  }

  const entryId = entry.id;

  // Storage objects aren't removed by the entry delete's cascade, so track
  // what we've uploaded and clean it up if we roll back.
  const uploadedPaths: string[] = [];

  // Everything past this point rolls back the entry (and cascades) on failure.
  try {
    // 2. Per-machine-group quarters -> snapshot rows.
    const snapshotRows = machineGroups.map((mg) => ({
      entry_id: entryId,
      machine_group_id: mg.id,
      qty_at_time: mg.qty,
      price_at_time: mg.price,
      quarters_collected: Number(formData.get(`quarters_${mg.id}`) ?? 0) || 0,
    }));

    const { error: snapError } = await supabase
      .from("entry_group_snapshots")
      .insert(snapshotRows);
    if (snapError) throw new Error("Could not save machine group totals.");

    // 3. Vending — one row per vending machine.
    const { data: vendingMachines } = await supabase
      .from("vending_machines")
      .select("id")
      .eq("location_id", locationId)
      .eq("active", true);

    const vendingRows = (vendingMachines ?? []).map((vm) => ({
      entry_id: entryId,
      vending_machine_id: vm.id,
      cash_collected: Number(formData.get(`vending_cash_${vm.id}`) ?? 0) || 0,
      // Quarters collected, not dollars — coins_collected is computed by a
      // DB trigger from this (quarters * 0.25), never set directly.
      quarters_collected: Number(formData.get(`vending_quarters_${vm.id}`) ?? 0) || 0,
    }));

    if (vendingRows.length > 0) {
      const { error: vendError } = await supabase
        .from("vending_totals")
        .insert(vendingRows);
      if (vendError) throw new Error("Could not save vending totals.");
    }

    // Bank deposit is submitted separately (by whoever ends up taking it to
    // the bank — often a different employee) via /deposits, not here.

    // 3b. Photos (at least MIN_ENTRY_PHOTOS, up to MAX_ENTRY_PHOTOS), same private bucket as
    // deposit slips. Any failure rolls back the whole entry, like the rest.
    const photoResult = await uploadEntryPhotos(supabase, entryId, photoFiles);
    uploadedPaths.push(...photoResult.paths);
    if (photoResult.error) throw new Error(photoResult.error);

    // 4. Checklist completion — snapshot the *current* checklist items at
    // submit time (same reasoning as machine groups' qty/price snapshot
    // above), so editing/retiring/deleting an item later never changes what
    // this entry displays.
    const checkedItems = getCheckedChecklistKeys(formData);

    const { data: checklistItems } = await supabase
      .from("checklist_items")
      .select("key, section, text")
      .eq("location_id", locationId)
      .eq("active", true)
      .order("display_order", { ascending: true });

    const itemsSnapshot = buildChecklistSnapshot(checklistItems ?? [], checkedItems);

    const signedBy = String(formData.get("signed_by") ?? profile.fullName);
    const signedDate = String(formData.get("signed_date") ?? date);

    const { error: checklistError } = await supabase
      .from("checklist_completions")
      .insert({
        entry_id: entryId,
        checked_items: checkedItems,
        items_snapshot: itemsSnapshot,
        signed_by: signedBy,
        signed_date: signedDate,
      });
    if (checklistError) throw new Error("Could not save the checklist.");
  } catch (err) {
    // Roll back — deleting the entry cascades every child row. Photo files go
    // FIRST: storage's delete rule looks up the parent entry, so once the
    // entry is gone the files could no longer be removed.
    if (uploadedPaths.length > 0) {
      await supabase.storage.from("entry-photos").remove(uploadedPaths);
    }
    await supabase.from("collection_entries").delete().eq("id", entryId);
    return {
      error: err instanceof Error ? err.message : "Something went wrong saving the entry.",
    };
  }

  // Read the counters off the photos in the background, after the employee
  // has already been sent to the confirmation page. Owner-only data; failures
  // here never affect the submission (the owner can re-run it from the entry).
  after(async () => {
    try {
      await readEntryPhotos(supabase, entryId);
    } catch (err) {
      console.warn("[changer-readings] background read failed:", err);
    }
  });

  // replace, not push: otherwise Back from the confirmation page lands on
  // this form again with everything still filled in.
  redirect(`/entry/${entryId}`, RedirectType.replace);
}
