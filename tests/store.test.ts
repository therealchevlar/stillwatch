import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import {
  clearLocal,
  saveSubject,
  subjects,
  getSubject,
  deleteSubject,
  defaultSettings,
  deleteEvent,
  events,
  preferences,
  pruneEvents,
  saveEvent,
  savePreferences,
  type LocalEvent,
} from "../src/lib/store";
import { defaultRule } from "../src/lib/vision";
const event = (): LocalEvent => ({
  id: crypto.randomUUID(),
  at: Date.now(),
  name: "Person in view",
  kind: "entry",
  count: 1,
  confidence: 0.9,
  trackIds: [1],
  rule: defaultRule,
});
beforeEach(() => clearLocal());
describe("local evidence repository", () => {
  it("stores metadata without implicit footage", async () => {
    const e = event();
    await saveEvent(e);
    const stored = (await events(7))[0];
    expect(stored.screenshot).toBeUndefined();
    expect(stored.clip).toBeUndefined();
  });
  it("preserves a completed clip when delivery metadata arrives later", async () => {
    const e = event();
    await saveEvent({
      ...e,
      clip: new Blob(["video"], { type: "video/webm" }),
    });
    await saveEvent({ ...e, deliveries: { email: "accepted" } });
    expect((await events(7))[0].clip?.size).toBe(5);
  });
  it("cannot resurrect an individually deleted event with a late clip", async () => {
    const e = event();
    await saveEvent(e);
    await deleteEvent(e.id);
    await saveEvent({ ...e, clip: new Blob(["late"]) });
    expect(await events(7)).toEqual([]);
  });
  it("clear invalidates pending writes and removes preferences", async () => {
    const pending = saveEvent(event());
    await clearLocal();
    await pending;
    expect(await events(7)).toEqual([]);
    expect((await preferences()).settings).toEqual(defaultSettings);
  });
  it("reference rules stay gated after reload without storing references", async () => {
    await savePreferences({ ...defaultRule, reference: true }, defaultSettings);
    expect((await preferences()).rule.reference).toBe(true);
  });
  it("expires old events and caps history to 200", async () => {
    await saveEvent({ ...event(), at: Date.now() - 9 * 86400000 });
    expect(await events(7)).toEqual([]);
    for (let i = 0; i < 202; i++)
      await saveEvent({ ...event(), at: Date.now() + i });
    expect(await pruneEvents(7)).toHaveLength(200);
    expect(await events(7)).toHaveLength(200);
  });
});

describe("named subjects", () => {
  const subject = () => ({
    id: crypto.randomUUID(),
    name: "Alex",
    object: "person",
    photos: [new Blob(["photo"], { type: "image/jpeg" })],
    consentedAt: Date.now(),
    createdAt: Date.now(),
  });
  it("saves and renames photos and a name without starting a camera", async () => {
    const s = subject();
    await saveSubject(s);
    expect((await subjects())[0].name).toBe("Alex");
    await saveSubject({ ...s, name: "Alex at the door" });
    expect((await getSubject(s.id))?.name).toBe("Alex at the door");
    expect((await subjects())[0].photos[0].size).toBe(5);
  });
  it("requires explicit permission and photos", async () => {
    await expect(
      saveSubject({ ...subject(), consentedAt: 0 }),
    ).rejects.toThrow();
    await expect(saveSubject({ ...subject(), photos: [] })).rejects.toThrow();
  });
  it("supports individual reference deletion and complete local deletion", async () => {
    const s = subject();
    await saveSubject(s);
    await deleteSubject(s.id);
    expect(await getSubject(s.id)).toBeUndefined();
    await saveSubject(subject());
    await clearLocal();
    expect(await subjects()).toEqual([]);
  });
  it("caps the local subject library", async () => {
    for (let i = 0; i < 20; i++) await saveSubject(subject());
    await expect(saveSubject(subject())).rejects.toThrow("20 subjects");
  });
});
