import { NextRequest, NextResponse } from "next/server";
import {
  allowed,
  configured,
  InlineJobRunner,
  notificationSchema,
  provider,
  serverEnv,
} from "@/lib/providers";
export const runtime = "nodejs";
export function GET() {
  return NextResponse.json(configured(), {
    headers: { "Cache-Control": "no-store" },
  });
}
export async function POST(request: NextRequest) {
  // Standalone servers bind to 0.0.0.0; the browser-facing Host determines the
  // local origin. Production live providers additionally require APP_ORIGIN.
  const origin =
    serverEnv()?.APP_ORIGIN ??
    `${request.nextUrl.protocol}//${request.headers.get("host")}`;
  if (
    request.headers.get("origin") !== origin ||
    request.headers.get("sec-fetch-site") === "cross-site"
  )
    return NextResponse.json(
      { error: "Same-origin requests required." },
      { status: 403 },
    );
  if (!request.headers.get("content-type")?.startsWith("application/json"))
    return NextResponse.json({ error: "JSON required." }, { status: 415 });
  if (Number(request.headers.get("content-length") ?? 0) > 2048)
    return NextResponse.json({ error: "Request too large." }, { status: 413 });
  // Bound reads even when Content-Length is absent or dishonest.
  let body = "";
  try {
    const reader = request.body?.getReader();
    if (!reader) throw new Error();
    let bytes = 0;
    const decoder = new TextDecoder();
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      bytes += chunk.value.byteLength;
      if (bytes > 2048) {
        await reader.cancel();
        return NextResponse.json(
          { error: "Request too large." },
          { status: 413 },
        );
      }
      body += decoder.decode(chunk.value, { stream: true });
    }
    body += decoder.decode();
  } catch {
    return NextResponse.json({ error: "Invalid body." }, { status: 400 });
  }
  let data;
  try {
    data = notificationSchema.safeParse(JSON.parse(body));
  } catch {
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  }
  if (!data.success)
    return NextResponse.json(
      { error: "Invalid notification payload." },
      { status: 400 },
    );
  if (!(await allowed()))
    return NextResponse.json(
      {
        error:
          "Notifications are rate limited or the rate limiter is not configured.",
      },
      { status: 429, headers: { "Retry-After": "60" } },
    );
  const availability = configured(),
    runner = new InlineJobRunner();
  const statuses: Record<string, string> = {};
  await Promise.all(
    [...new Set(data.data.channels)].map(async (channel) => {
      statuses[channel] = availability[channel]
        ? await runner.run(provider(channel), data.data)
        : "unavailable · provider not configured";
    }),
  );
  return NextResponse.json(
    { statuses },
    { headers: { "Cache-Control": "no-store" } },
  );
}
