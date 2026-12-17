import { z } from "zod";
import type { NextRequest } from "next/server";

export const notificationSchema = z
  .object({
    id: z.uuid(),
    name: z.string().trim().min(1).max(100),
    count: z.number().int().min(0).max(100),
    channels: z
      .array(z.enum(["email", "sms", "whatsapp", "webhook"]))
      .min(1)
      .max(4),
    summary: z.string().trim().max(280).optional(),
    webhookUrl: z.url().max(500).optional(),
  })
  .strict();

export type NotificationJob = z.infer<typeof notificationSchema>;
export type Channel = NotificationJob["channels"][number];
export interface NotificationProvider {
  send(job: NotificationJob): Promise<"accepted" | "development-only">;
}
export interface JobRunner {
  run(provider: NotificationProvider, job: NotificationJob): Promise<string>;
}
// Awaited inside the route so serverless invocations do not lose in-flight work.
// Replace with a durable queue when introducing authenticated SaaS delivery.
export class InlineJobRunner implements JobRunner {
  async run(provider: NotificationProvider, job: NotificationJob) {
    try {
      return await provider.send(job);
    } catch {
      return "failed · check server configuration";
    }
  }
}

const envSchema = z.object({
  APP_ORIGIN: z.url().optional(),
  RESEND_API_KEY: z.string().min(10).optional(),
  EMAIL_FROM: z.email().optional(),
  EMAIL_TO: z.email().optional(),
  TWILIO_ACCOUNT_SID: z
    .string()
    .regex(/^AC[a-fA-F0-9]{32}$/)
    .optional(),
  TWILIO_AUTH_TOKEN: z.string().min(10).optional(),
  TWILIO_SMS_FROM: z
    .string()
    .regex(/^\+[1-9]\d{6,14}$/)
    .optional(),
  TWILIO_SMS_TO: z
    .string()
    .regex(/^\+[1-9]\d{6,14}$/)
    .optional(),
  TWILIO_WHATSAPP_FROM: z
    .string()
    .regex(/^whatsapp:\+[1-9]\d{6,14}$/)
    .optional(),
  TWILIO_WHATSAPP_TO: z
    .string()
    .regex(/^whatsapp:\+[1-9]\d{6,14}$/)
    .optional(),
  TWILIO_CONTENT_SID: z
    .string()
    .regex(/^HX[a-fA-F0-9]{32}$/)
    .optional(),
  WEBHOOK_URL: z.url().optional(),
  UPSTASH_REDIS_REST_URL: z.url().optional(),
  UPSTASH_REDIS_REST_TOKEN: z.string().min(10).optional(),
  NOTIFICATION_MODE: z.enum(["live", "development"]).default("live"),
});

export function serverEnv() {
  const values = Object.fromEntries(
    Object.entries(process.env).filter(([, v]) => v !== ""),
  );
  const result = envSchema.safeParse(values);
  return result.success ? result.data : null;
}

export function sameOrigin(request: NextRequest) {
  const proto =
    request.headers.get("x-forwarded-proto")?.split(",")[0].trim() ||
    request.nextUrl.protocol.replace(":", "");
  const host =
    request.headers.get("x-forwarded-host")?.split(",")[0].trim() ||
    request.headers.get("host");
  const origin = serverEnv()?.APP_ORIGIN ?? `${proto}://${host}`;
  return (
    request.headers.get("origin") === origin &&
    request.headers.get("sec-fetch-site") !== "cross-site"
  );
}

export function validWebhookUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    if (u.protocol !== "https:") return false;
    const h = u.hostname.toLowerCase();
    if (
      h === "localhost" ||
      h === "127.0.0.1" ||
      h === "::1" ||
      h.startsWith("10.") ||
      h.startsWith("192.168.") ||
      h.startsWith("169.254.") ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(h) ||
      h.endsWith(".local") ||
      h.endsWith(".internal")
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function configured() {
  const e = serverEnv();
  if (!e) return { email: false, sms: false, whatsapp: false };
  const safe =
    process.env.NODE_ENV !== "production" ||
    !!(e.APP_ORIGIN && e.UPSTASH_REDIS_REST_URL && e.UPSTASH_REDIS_REST_TOKEN);
  return {
    email: safe && !!(e.RESEND_API_KEY && e.EMAIL_FROM && e.EMAIL_TO),
    sms:
      safe &&
      !!(
        e.TWILIO_ACCOUNT_SID &&
        e.TWILIO_AUTH_TOKEN &&
        e.TWILIO_SMS_FROM &&
        e.TWILIO_SMS_TO
      ),
    whatsapp:
      safe &&
      !!(
        e.TWILIO_ACCOUNT_SID &&
        e.TWILIO_AUTH_TOKEN &&
        e.TWILIO_WHATSAPP_FROM &&
        e.TWILIO_WHATSAPP_TO &&
        e.TWILIO_CONTENT_SID
      ),
  };
}

export function webhookConfigured() {
  const e = serverEnv();
  return Boolean(e?.WEBHOOK_URL && validWebhookUrl(e.WEBHOOK_URL));
}

async function request(url: string, init: RequestInit, retry: boolean) {
  for (let attempt = 0; attempt < (retry ? 3 : 1); attempt++) {
    const response = await fetch(url, {
      ...init,
      signal: AbortSignal.timeout(8000),
    });
    if (response.ok) return;
    if (
      retry &&
      (response.status === 429 || response.status >= 500) &&
      attempt < 2
    ) {
      await new Promise((r) => setTimeout(r, 250 * 2 ** attempt));
      continue;
    }
    throw new Error("Provider rejected message");
  }
}

export class DevelopmentProvider implements NotificationProvider {
  async send() {
    return "development-only" as const;
  }
}

export class ResendProvider implements NotificationProvider {
  async send(job: NotificationJob) {
    const e = serverEnv()!;
    const summaryLine = job.summary ? `\nAI Summary: ${job.summary}` : "";
    await request(
      "https://api.resend.com/emails",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${e.RESEND_API_KEY}`,
          "Content-Type": "application/json",
          "Idempotency-Key": `stillwatch/${job.id}`,
        },
        body: JSON.stringify({
          from: e.EMAIL_FROM,
          to: [e.EMAIL_TO],
          subject: "Stillwatch detection alert",
          text: `Target: ${job.name}\nVisible count: ${job.count}${summaryLine}\nThis is a probabilistic detection. Check your live monitor.`,
        }),
      },
      true,
    );
    return "accepted" as const;
  }
}

export class TwilioProvider implements NotificationProvider {
  constructor(private channel: "sms" | "whatsapp") {}
  async send(job: NotificationJob) {
    const e = serverEnv()!;
    const whatsapp = this.channel === "whatsapp";
    const body = new URLSearchParams({
      From: whatsapp ? e.TWILIO_WHATSAPP_FROM! : e.TWILIO_SMS_FROM!,
      To: whatsapp ? e.TWILIO_WHATSAPP_TO! : e.TWILIO_SMS_TO!,
    });
    if (whatsapp) {
      body.set("ContentSid", e.TWILIO_CONTENT_SID!);
      body.set(
        "ContentVariables",
        JSON.stringify({ "1": job.name, "2": String(job.count) }),
      );
    } else
      body.set(
        "Body",
        `Stillwatch: ${job.name}. ${job.count} in view.${job.summary ? ` ${job.summary}` : ""} Check your monitor.`,
      );
    // Twilio message creation lacks our Resend idempotency guarantee. Never
    // retry ambiguous timeouts automatically: that could duplicate paid messages.
    await request(
      `https://api.twilio.com/2010-04-01/Accounts/${e.TWILIO_ACCOUNT_SID}/Messages.json`,
      {
        method: "POST",
        headers: {
          Authorization: `Basic ${Buffer.from(`${e.TWILIO_ACCOUNT_SID}:${e.TWILIO_AUTH_TOKEN}`).toString("base64")}`,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body,
      },
      false,
    );
    return "accepted" as const;
  }
}

export class WebhookProvider implements NotificationProvider {
  async send(job: NotificationJob) {
    const e = serverEnv();
    const targetUrl = e?.WEBHOOK_URL || job.webhookUrl;
    if (!targetUrl || !validWebhookUrl(targetUrl)) {
      throw new Error("Invalid webhook destination");
    }
    const parsed = new URL(targetUrl);
    const isNtfy =
      parsed.hostname === "ntfy.sh" || parsed.hostname.startsWith("ntfy.");
    const summaryText = job.summary ? ` — ${job.summary}` : "";
    const headline = `Stillwatch alert · ${job.name} (${job.count} in view)${summaryText}`;

    if (isNtfy) {
      const cleanTitle = `Stillwatch: ${job.name}`.replace(/[\r\n]/g, " ");
      const body = `${job.count} in view${summaryText}\nCheck your Stillwatch monitor.`;
      await request(
        targetUrl,
        {
          method: "POST",
          headers: {
            "Content-Type": "text/plain; charset=utf-8",
            Title: cleanTitle,
            Priority: "urgent",
            Tags: "rotating_light,camera",
          },
          body,
        },
        true,
      );
      return "accepted" as const;
    }

    await request(
      targetUrl,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          content: headline,
          text: headline,
          stillwatch: {
            id: job.id,
            target: job.name,
            count: job.count,
            summary: job.summary,
            timestamp: new Date().toISOString(),
          },
        }),
      },
      true,
    );
    return "accepted" as const;
  }
}

export function provider(channel: Channel): NotificationProvider {
  if (serverEnv()?.NOTIFICATION_MODE === "development")
    return new DevelopmentProvider();
  if (channel === "email") return new ResendProvider();
  if (channel === "webhook") return new WebhookProvider();
  return new TwilioProvider(channel);
}

let bucket = { count: 0, expires: 0 };
export async function allowed() {
  const e = serverEnv();
  if (!e) return false;
  if (e.UPSTASH_REDIS_REST_URL && e.UPSTASH_REDIS_REST_TOKEN) {
    try {
      const r = await fetch(e.UPSTASH_REDIS_REST_URL, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${e.UPSTASH_REDIS_REST_TOKEN}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify([
          "EVAL",
          "local n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('EXPIRE',KEYS[1],60) end; return n",
          1,
          "stillwatch:notifications:global",
        ]),
        signal: AbortSignal.timeout(4000),
      });
      if (!r.ok) return false;
      const data = await r.json();
      return typeof data.result === "number" && data.result <= 5;
    } catch {
      return false;
    }
  }
  if (process.env.NODE_ENV === "production") return false;
  if (Date.now() > bucket.expires)
    bucket = { count: 0, expires: Date.now() + 60000 };
  return ++bucket.count <= 5;
}
