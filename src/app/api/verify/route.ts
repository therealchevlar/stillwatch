import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { geminiConfigured, verifyDetectionFrame } from "@/lib/gemini";
import { allowed, sameOrigin } from "@/lib/providers";

export const runtime = "nodejs";

const verifySchema = z
  .object({
    imageBase64: z.string().min(32).max(1_600_000),
    mimeType: z.enum(["image/jpeg", "image/png", "image/webp"]),
    ruleName: z.string().trim().min(1).max(100),
    targetObject: z.string().trim().min(1).max(60),
    semanticQuery: z.string().trim().max(240).optional(),
    count: z.number().int().min(0).max(100),
  })
  .strict();

export function GET() {
  return NextResponse.json(
    { configured: geminiConfigured() },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export async function POST(request: NextRequest) {
  if (!sameOrigin(request)) {
    return NextResponse.json(
      { error: "Same-origin requests required." },
      { status: 403 },
    );
  }
  if (!request.headers.get("content-type")?.startsWith("application/json")) {
    return NextResponse.json({ error: "JSON required." }, { status: 415 });
  }
  if (!geminiConfigured()) {
    return NextResponse.json(
      { error: "AI verification is not configured on this server." },
      { status: 503 },
    );
  }
  if (!(await allowed())) {
    return NextResponse.json(
      { error: "Verification rate limit reached. Try again shortly." },
      { status: 429, headers: { "Retry-After": "60" } },
    );
  }
  let parsed;
  try {
    const raw = await request.text();
    if (raw.length > 1_800_000) {
      return NextResponse.json({ error: "Image too large." }, { status: 413 });
    }
    parsed = verifySchema.safeParse(JSON.parse(raw));
  } catch {
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  }
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid verification payload." },
      { status: 400 },
    );
  }
  try {
    const result = await verifyDetectionFrame(parsed.data);
    return NextResponse.json(result, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "AI verification failed.";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
