import { z } from "zod";
export const notificationSchema = z
  .object({
    id: z.uuid(),
    name: z.string().trim().min(1).max(100),
    count: z.number().int().min(0).max(100),
    channels: z
      .array(z.enum(["email", "sms", "whatsapp"]))
      .min(1)
      .max(3),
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
          text: `Target: ${job.name}\nVisible count: ${job.count}\nThis is a probabilistic detection. Check your live monitor.`,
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
        `Stillwatch: ${job.name}. ${job.count} in view. Check your monitor.`,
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
export function provider(channel: Channel): NotificationProvider {
  if (serverEnv()?.NOTIFICATION_MODE === "development")
    return new DevelopmentProvider();
  return channel === "email"
    ? new ResendProvider()
    : new TwilioProvider(channel);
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
