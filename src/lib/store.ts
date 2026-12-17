import { openDB } from "idb";
import { defaultRule, type Rule } from "./vision";

export type InferenceBackend = "auto" | "webgl" | "wasm" | "cpu";

export type Settings = {
  sound: boolean;
  volume: number;
  tone: "bell" | "pulse" | "chime" | "siren" | "klaxon" | "intruder";
  notifications: boolean;
  screenshots: boolean;
  annotatedScreenshots: boolean;
  clips: boolean;
  clipSeconds: number;
  retention: number;
  fps: number;
  lowPower: boolean;
  backend: InferenceBackend;
  motionGate: boolean;
  wakeLock: boolean;
  armed: boolean;
  smartVerify: boolean;
  email: boolean;
  sms: boolean;
  whatsapp: boolean;
  webhook: boolean;
  webhookUrl: string;
};

export const defaultSettings: Settings = {
  sound: true,
  volume: 0.65,
  tone: "bell",
  notifications: false,
  screenshots: false,
  annotatedScreenshots: true,
  clips: false,
  clipSeconds: 5,
  retention: 7,
  fps: 4,
  lowPower: false,
  backend: "auto",
  motionGate: false,
  wakeLock: true,
  armed: true,
  smartVerify: false,
  email: false,
  sms: false,
  whatsapp: false,
  webhook: false,
  webhookUrl: "",
};

export type LocalEvent = {
  id: string;
  ruleId?: string;
  at: number;
  name: string;
  kind: string;
  count: number;
  confidence: number;
  trackIds: number[];
  rule: Rule;
  screenshot?: Blob;
  clip?: Blob;
  deliveries?: Record<string, string>;
  aiSummary?: string;
  aiVerified?: boolean;
  aiVerdict?: "confirmed" | "uncertain" | "dismissed";
};

const db = () =>
  openDB("stillwatch", 2, {
    blocking(_current, _next, event) {
      (event.target as IDBDatabase).close();
    },
    upgrade(db) {
      if (!db.objectStoreNames.contains("events"))
        db.createObjectStore("events", { keyPath: "id" });
      if (!db.objectStoreNames.contains("settings"))
        db.createObjectStore("settings");
      if (!db.objectStoreNames.contains("subjects"))
        db.createObjectStore("subjects", { keyPath: "id" });
    },
  });

let dataEpoch = 0;
const deletedEvents = new Set<string>();

export async function preferences() {
  const d = await db();
  const savedRule = {
    ...defaultRule,
    ...(await d.get("settings", "rule")),
  };
  const savedRulesRaw = (await d.get("settings", "rules")) as Rule[] | undefined;
  const rules =
    Array.isArray(savedRulesRaw) && savedRulesRaw.length
      ? savedRulesRaw.map((r, i) => ({
          ...defaultRule,
          ...r,
          id: r.id ?? `rule-${i + 1}`,
          enabled: r.enabled !== false,
        }))
      : [savedRule];
  return {
    rule: savedRule,
    rules,
    settings: { ...defaultSettings, ...(await d.get("settings", "settings")) },
  };
}

export async function savePreferences(rule: Rule, settings: Settings) {
  const d = await db();
  const tx = d.transaction("settings", "readwrite");
  await tx.store.put(rule, "rule");
  await tx.store.put(settings, "settings");
  await tx.done;
}

export async function saveWorkspacePreferences(
  rules: Rule[],
  settings: Settings,
) {
  const d = await db();
  const tx = d.transaction("settings", "readwrite");
  await tx.store.put(rules[0] ?? defaultRule, "rule");
  await tx.store.put(rules, "rules");
  await tx.store.put(settings, "settings");
  await tx.done;
}

export async function saveEvent(event: LocalEvent) {
  const epoch = dataEpoch;
  if (deletedEvents.has(event.id)) return;
  const d = await db();
  if (epoch !== dataEpoch || deletedEvents.has(event.id)) return;
  const tx = d.transaction("events", "readwrite");
  const previous: LocalEvent | undefined = await tx.store.get(event.id);
  if (epoch !== dataEpoch || deletedEvents.has(event.id)) {
    await tx.done;
    return;
  }
  await tx.store.put({
    ...previous,
    ...event,
    screenshot: event.screenshot ?? previous?.screenshot,
    clip: event.clip ?? previous?.clip,
  });
  await tx.done;
}

export async function events(retention: number) {
  const d = await db();
  const all: LocalEvent[] = await d.getAll("events");
  const cutoff = Date.now() - retention * 86400000;
  for (const e of all) if (e.at < cutoff) await d.delete("events", e.id);
  return all.filter((e) => e.at >= cutoff).sort((a, b) => b.at - a.at);
}

export async function deleteEvent(id: string) {
  deletedEvents.add(id);
  if (deletedEvents.size > 1000)
    deletedEvents.delete(deletedEvents.values().next().value!);
  await (await db()).delete("events", id);
}

export async function clearLocal() {
  dataEpoch++;
  const d = await db();
  await d.clear("events");
  await d.clear("settings");
  await d.clear("subjects");
}

export type Subject = {
  id: string;
  name: string;
  object: string;
  photos: Blob[];
  consentedAt: number;
  createdAt: number;
};

export async function subjects(): Promise<Subject[]> {
  return (await (await db()).getAll("subjects")).sort(
    (a, b) => b.createdAt - a.createdAt,
  );
}

export async function getSubject(id: string): Promise<Subject | undefined> {
  return (await db()).get("subjects", id);
}

export async function saveSubject(subject: Subject) {
  const epoch = dataEpoch;
  if (
    !subject.name.trim() ||
    subject.name.length > 60 ||
    !subject.photos.length ||
    subject.photos.length > 5 ||
    !subject.consentedAt
  )
    throw new Error("A subject needs a name, permission and 1–5 photos.");
  const d = await db();
  if (epoch !== dataEpoch)
    throw new Error("Saving canceled after data deletion.");
  const tx = d.transaction("subjects", "readwrite");
  const existing = await tx.store.get(subject.id);
  if (!existing && (await tx.store.count()) >= 20)
    throw new Error(
      "You can save up to 20 subjects. Delete one to add another.",
    );
  if (epoch !== dataEpoch) {
    await tx.done;
    return;
  }
  await tx.store.put({ ...subject, name: subject.name.trim() });
  await tx.done;
}

export async function deleteSubject(id: string) {
  await (await db()).delete("subjects", id);
}

const DEFAULT_MEDIA_BUDGET_BYTES = 250 * 1024 * 1024;

export async function pruneEvents(
  retention: number,
  maxBytes = DEFAULT_MEDIA_BUDGET_BYTES,
) {
  const all = await events(retention);
  for (const e of all.slice(200)) await deleteEvent(e.id);
  const kept = all.slice(0, 200);
  let totalBytes = kept.reduce(
    (sum, e) => sum + (e.screenshot?.size ?? 0) + (e.clip?.size ?? 0),
    0,
  );
  // Trim oldest media-heavy events if total storage exceeds the byte budget.
  for (let i = kept.length - 1; i >= 0 && totalBytes > maxBytes; i--) {
    const item = kept[i];
    const itemBytes = (item.screenshot?.size ?? 0) + (item.clip?.size ?? 0);
    if (itemBytes > 0) {
      await deleteEvent(item.id);
      totalBytes -= itemBytes;
      kept.splice(i, 1);
    }
  }
  return kept;
}

export async function storageStats(retention: number) {
  const list = await events(retention);
  const eventBytes = list.reduce(
    (sum, e) => sum + (e.screenshot?.size ?? 0) + (e.clip?.size ?? 0),
    0,
  );
  let quotaBytes: number | undefined;
  let usageBytes: number | undefined;
  if (typeof navigator !== "undefined" && navigator.storage?.estimate) {
    try {
      const est = await navigator.storage.estimate();
      quotaBytes = est.quota;
      usageBytes = est.usage;
    } catch {
      // Ignore storage estimate failures
    }
  }
  return {
    eventBytes,
    eventCount: list.length,
    budgetBytes: DEFAULT_MEDIA_BUDGET_BYTES,
    quotaBytes,
    usageBytes,
  };
}
