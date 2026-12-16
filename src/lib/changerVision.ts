import "server-only";

import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";

// Reads the change machine's counters from a photo, and judges whether the
// photo is clear enough to read. Uses Claude's image understanding: free OCR
// (tested on real photos from this machine) misread the green LCD digits and
// failed the red 7-segment display entirely, and this is money.
//
// Needs ANTHROPIC_API_KEY set in the hosting environment (Vercel). When the
// key is missing or the service is unreachable, every function here reports
// "unavailable" and callers let things through unchecked rather than blocking
// an employee at the machine.

export type PhotoView = "lcd_pair" | "red_display";
export type CounterKey = "lcd_left" | "lcd_right" | "red";

const Analysis = z.object({
  view: z.enum(["lcd_pair", "red_display", "other"]),
  readable: z.boolean(),
  problem: z.enum([
    "none",
    "blurry",
    "glare",
    "too_dark",
    "cut_off",
    "too_far",
    "wrong_subject",
    "digits_unclear",
  ]),
  message: z.string(),
  counters: z.array(
    z.object({
      counter: z.enum(["lcd_left", "lcd_right", "red"]),
      value: z.number().nullable(),
      confident: z.boolean(),
    }),
  ),
});

export interface CounterReading {
  counter: CounterKey;
  value: number;
  confident: boolean;
}

export type AnalysisResult =
  | {
      status: "ok";
      view: "lcd_pair" | "red_display" | "other";
      readable: boolean;
      message: string;
      readings: CounterReading[];
    }
  | { status: "unavailable"; reason: string };

const MODEL = "claude-opus-5-5";

const EQUIPMENT = `These photos are taken inside a coin change machine (it turns dollars into quarters). Each collection, staff photograph the machine's dollar counters. There are two kinds of photo:

1. "lcd_pair": two small green character-LCD screens side by side on circuit boards, each showing a 5-digit number (for example 19056 and 19171). The LEFT screen is counter "lcd_left", the RIGHT screen is counter "lcd_right".
2. "red_display": a row of red 7-segment LED digits showing a 5-digit number (for example 16672). This is counter "red".

Anything else (random circuitry, a hand, a blank screen, a different machine) is view "other".`;

function promptFor(mode: "guard" | "read", expected?: PhotoView): string {
  if (mode === "guard") {
    const want =
      expected === "lcd_pair"
        ? `The employee was asked for the "lcd_pair" photo: BOTH green LCD screens fully in frame.`
        : expected === "red_display"
          ? `The employee was asked for the "red_display" photo: ALL FIVE red digits fully in frame.`
          : `The employee may submit either kind of photo here: "lcd_pair" (BOTH green LCD screens fully in frame) or "red_display" (ALL FIVE red digits fully in frame). Either is fine; only "other" is wrong.`;
    return `${EQUIPMENT}

${want}

Judge this photo for quality control. Set "view" to what the photo actually shows. Set "readable" to true ONLY if every digit of every counter you are expected to see is clear enough that you would stake money on reading it: not blurred, not washed out by glare, not too dark, not cut off, and no digit that could be mistaken for another (for example a 1 versus 7, or a 6 versus 8, on a dim or partly lit segment). When in doubt, set readable to false: a retake costs the employee seconds, a misread costs the owner money. If the photo is not readable, set "problem" to the best fit and write "message": one short plain sentence (under 18 words) telling the employee exactly how to fix it, for example "Glare on the right screen - tilt the phone a little and retake." Use an empty message when readable. Also return the counters you can see, with your reading of each (value null if you cannot read it).`;
  }
  return `${EQUIPMENT}

Read every counter you can see in this photo. For each, give the 5-digit number as an integer. Do not guess silently: if any digit of a counter is uncertain (glare, blur, dim segment, partly cut off), still give your best reading but set "confident" to false for that counter. If a counter is not visible or cannot be read at all, leave it out. Set "view" to what the photo shows. Set "readable" to true if all counters you returned are confident. "problem" and "message" can describe any issue; use "none" and an empty string if there is none.`;
}

let client: Anthropic | null = null;
function getClient(): Anthropic | null {
  if (!process.env.ANTHROPIC_API_KEY) return null;
  client ??= new Anthropic({ timeout: 30_000, maxRetries: 1 });
  return client;
}

export function visionConfigured(): boolean {
  return !!process.env.ANTHROPIC_API_KEY;
}

export async function analyzeChangerPhoto(
  image: {
    base64: string;
    mediaType: "image/jpeg" | "image/png" | "image/webp" | "image/gif";
  },
  mode: "guard" | "read",
  expected?: PhotoView,
): Promise<AnalysisResult> {
  const c = getClient();
  if (!c)
    return { status: "unavailable", reason: "ANTHROPIC_API_KEY is not set" };

  try {
    const response = await c.messages.parse(
      {
        model: MODEL,
        max_tokens: 2000,
        output_config: {
          // Quick judgement on one small image; low effort keeps the check fast
          // enough to feel immediate right after the photo is taken.
          effort: mode === "guard" ? "low" : "medium",
          format: zodOutputFormat(Analysis),
        },
        messages: [
          {
            role: "user",
            content: [
              {
                type: "image",
                source: {
                  type: "base64",
                  media_type: image.mediaType,
                  data: image.base64,
                },
              },
              { type: "text", text: promptFor(mode, expected) },
            ],
          },
        ],
      },
      // The capture-time check has someone standing at the machine waiting on
      // it: give up quickly (the photo is then accepted unchecked) rather than
      // retrying for a minute. The after-submit reading can take its time.
      mode === "guard" ? { timeout: 20_000, maxRetries: 0 } : undefined,
    );

    const parsed = response.parsed_output;
    if (response.stop_reason === "refusal" || !parsed) {
      return {
        status: "unavailable",
        reason: "no usable answer from the reader",
      };
    }

    const readings: CounterReading[] = [];
    for (const r of parsed.counters) {
      if (r.value === null) continue;
      const value = Math.round(r.value);
      // Counters are 5-digit displays.
      if (!Number.isFinite(value) || value < 0 || value > 99999) continue;
      readings.push({ counter: r.counter, value, confident: r.confident });
    }

    return {
      status: "ok",
      view: parsed.view,
      readable: parsed.readable,
      message: parsed.message.trim(),
      readings,
    };
  } catch (err) {
    const reason = err instanceof Error ? err.message : "unknown error";
    return { status: "unavailable", reason };
  }
}
