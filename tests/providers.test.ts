import { afterEach, describe, expect, it, vi } from "vitest";
import {
  configured,
  notificationSchema,
  DevelopmentProvider,
  InlineJobRunner,
  ResendProvider,
  TwilioProvider,
} from "../src/lib/providers";
const job = {
  id: "a1a9a398-bfc8-4a54-a1e9-dfbdf1784ae6",
  name: "Person in view",
  count: 1,
  channels: ["email"] as ["email"],
};
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});
describe("notification boundary", () => {
  it("validates and disallows arbitrary recipients or oversized rule names", () => {
    expect(notificationSchema.safeParse(job).success).toBe(true);
    expect(
      notificationSchema.safeParse({ ...job, to: "someone@example.com" })
        .success,
    ).toBe(false);
    expect(
      notificationSchema.safeParse({ ...job, name: "x".repeat(101) }).success,
    ).toBe(false);
    expect(notificationSchema.safeParse({ ...job, count: -1 }).success).toBe(
      false,
    );
  });
  it("disables channels with no credentials", () => {
    vi.stubEnv("RESEND_API_KEY", "");
    vi.stubEnv("TWILIO_ACCOUNT_SID", "");
    expect(configured()).toEqual({ email: false, sms: false, whatsapp: false });
  });
  it("development adapter explicitly reports no live delivery", async () =>
    expect(await new DevelopmentProvider().send()).toBe("development-only"));
  it("reports provider failure without leaking secrets", async () =>
    expect(
      await new InlineJobRunner().run(
        {
          send: async () => {
            throw new Error("secret-token");
          },
        },
        job,
      ),
    ).toBe("failed · check server configuration"));
  it("retries transient email failures with one idempotency key", async () => {
    vi.stubEnv("RESEND_API_KEY", "test-secret-key");
    vi.stubEnv("EMAIL_FROM", "alerts@example.com");
    vi.stubEnv("EMAIL_TO", "owner@example.com");
    const f = vi
      .fn()
      .mockResolvedValueOnce(new Response("", { status: 503 }))
      .mockResolvedValue(new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", f);
    expect(await new ResendProvider().send(job)).toBe("accepted");
    expect(f).toHaveBeenCalledTimes(2);
    expect(f.mock.calls[0][1].headers["Idempotency-Key"]).toContain(job.id);
  });
  it("does not retry ambiguous paid Twilio sends", async () => {
    vi.stubEnv("TWILIO_ACCOUNT_SID", "AC" + "a".repeat(32));
    vi.stubEnv("TWILIO_AUTH_TOKEN", "test-secret-token");
    vi.stubEnv("TWILIO_SMS_FROM", "+15551234567");
    vi.stubEnv("TWILIO_SMS_TO", "+15557654321");
    const f = vi.fn().mockRejectedValue(new Error("timeout"));
    vi.stubGlobal("fetch", f);
    await expect(new TwilioProvider("sms").send(job)).rejects.toThrow();
    expect(f).toHaveBeenCalledTimes(1);
  });
});
