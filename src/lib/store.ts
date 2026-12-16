import { openDB } from "idb";
import { defaultRule, type Rule } from "./vision";
export type Settings = {
  sound: boolean;
  volume: number;
  tone: "bell" | "pulse" | "chime";
  notifications: boolean;
  screenshots: boolean;
  clips: boolean;
  clipSeconds: number;
  retention: number;
  fps: number;
  lowPower: boolean;
  email: boolean;
  sms: boolean;
  whatsapp: boolean;
};
export const defaultSettings: Settings = {
  sound: true,
  volume: 0.65,
  tone: "bell",
  notifications: false,
  screenshots: false,
  clips: false,
  clipSeconds: 5,
  retention: 7,
  fps: 4,
  lowPower: false,
  email: false,
  sms: false,
  whatsapp: false,
};
export type LocalEvent = {
  id: string;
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
  return {
    rule: {
      ...defaultRule,
      ...(await d.get("settings", "rule")),
    },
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
export async function pruneEvents(retention: number) {
  const all = await events(retention);
  for (const e of all.slice(200)) await deleteEvent(e.id);
  return all.slice(0, 200);
}
