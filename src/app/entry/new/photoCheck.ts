"use server";

import { getCurrentProfile } from "@/lib/auth";
import { analyzeChangerPhoto, type PhotoView } from "@/lib/changerVision";

export interface PhotoCheckResult {
  ok: boolean;
  /** True when the reader actually looked at it; false if it was waved through. */
  checked: boolean;
  /** Plain-language reason shown to the employee when ok is false. */
  message?: string;
}

const VIEW_NAMES: Record<PhotoView, string> = {
  lcd_pair: "the two green LCD screens",
  red_display: "the red 5-digit display",
};

/**
 * Quality gate run the moment an employee takes or picks a changer photo.
 * Rejects photos that are the wrong view or not clear enough to read.
 *
 * Fails OPEN on purpose: if the reader isn't set up or is unreachable the
 * photo is accepted unchecked, so a service outage can never stop someone
 * finishing a collection at the machine.
 */
export async function checkChangerPhoto(
  expected: PhotoView | "any",
  formData: FormData
): Promise<PhotoCheckResult> {
  const profile = await getCurrentProfile();
  if (!profile) return { ok: true, checked: false };

  const file = formData.get("photo");
  if (!(file instanceof File) || file.size === 0 || !file.type.startsWith("image/")) {
    return { ok: false, checked: true, message: "That file isn't a photo. Please try again." };
  }

  const mediaType = file.type as "image/jpeg" | "image/png" | "image/webp" | "image/gif";
  const base64 = Buffer.from(await file.arrayBuffer()).toString("base64");

  const result = await analyzeChangerPhoto({ base64, mediaType }, "guard", expected === "any" ? undefined : expected);
  if (result.status === "unavailable") {
    console.warn("[photo-check] reader unavailable, accepting unchecked:", result.reason);
    return { ok: true, checked: false };
  }

  console.info(
    `[photo-check] view=${result.view} readable=${result.readable} message=${JSON.stringify(result.message)}`
  );

  if (expected === "any" ? result.view === "other" : result.view !== expected) {
    const saw =
      result.view === "other" ? "neither of the counters" : VIEW_NAMES[result.view];
    const needs =
      expected === "any"
        ? "Take a clear picture of the two green screens or the red display."
        : `This slot needs ${VIEW_NAMES[expected]}.`;
    return { ok: false, checked: true, message: `This photo shows ${saw}. ${needs}` };
  }
  if (!result.readable) {
    return {
      ok: false,
      checked: true,
      message:
        result.message || "The numbers aren't clear enough to read. Please retake the photo.",
    };
  }
  return { ok: true, checked: true };
}
