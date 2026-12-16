export const categories = [
  "person",
  "car",
  "truck",
  "bus",
  "motorcycle",
  "bicycle",
  "dog",
  "cat",
  "backpack",
  "handbag",
  "bottle",
  "chair",
  "bird",
  "suitcase",
  "cell phone",
  "laptop",
] as const;
export const subjectCategories = ["custom object", ...categories] as const;
export const categoryLabel = (category: string) =>
  category === "custom object" ? "Custom object / anything" : category;
export const colors = [
  "any",
  "red",
  "blue",
  "green",
  "yellow",
  "orange",
  "purple",
  "black",
  "white",
  "gray",
  "brown",
] as const;
export type Color = (typeof colors)[number];
export type Box = [number, number, number, number];
export type Detection = {
  bbox: Box;
  class: string;
  score: number;
  color: Color;
  similarity?: number;
};
export type Track = Detection & {
  id: number;
  firstSeen: number;
  lastSeen: number;
  hits: number;
  missing: boolean;
  returned: boolean;
};
export type Rule = {
  subjectId?: string;
  subjectRevision?: number;
  name: string;
  object: string;
  color: Color;
  confidence: number;
  minCount: number;
  maxCount: number;
  duration: number;
  cooldown: number;
  repeat: boolean;
  reference: boolean;
  similarity: number;
  trigger: "presence" | "entry" | "exit" | "return";
};
export const defaultRule: Rule = {
  name: "Person in view",
  object: "person",
  color: "any",
  confidence: 0.6,
  minCount: 1,
  maxCount: 100,
  duration: 0.5,
  cooldown: 30,
  repeat: false,
  reference: false,
  similarity: 0.8,
  trigger: "presence",
};
export function parseTarget(text: string): {
  rule: Partial<Rule>;
  error?: string;
} {
  const lower = text
    .toLowerCase()
    .replace(/people|persons/g, "person")
    .replace(/cars/g, "car")
    .replace(/dogs/g, "dog");
  const object = categories.find((x) => new RegExp(`\\b${x}\\b`).test(lower));
  if (!object)
    return {
      rule: {},
      error:
        "Choose a built-in category, or use Add subject with Custom object / anything and upload a photo for items such as power banks or packages.",
    };
  if (/wearing|shirt|specific|delivery/.test(lower))
    return {
      rule: {},
      error:
        "Clothing, identity and vehicle subtype descriptions need a reference image. Choose a class and color here.",
    };
  const words: Record<string, number> = {
    one: 1,
    two: 2,
    three: 3,
    four: 4,
    five: 5,
    six: 6,
    seven: 7,
    eight: 8,
    nine: 9,
    ten: 10,
  };
  const token = lower.match(
    /\b(\d+|one|two|three|four|five|six|seven|eight|nine|ten)\b/,
  )?.[1];
  const count = token ? (words[token] ?? Number(token)) : 1;
  return {
    rule: {
      name: text.trim().slice(0, 100),
      object,
      color:
        colors.find(
          (x) => x !== "any" && new RegExp(`\\b${x}\\b`).test(lower),
        ) ?? "any",
      minCount: Math.max(
        1,
        Math.min(100, count + (/more than|over /.test(lower) ? 1 : 0)),
      ),
    },
  };
}
export function classifyColor(r: number, g: number, b: number): Color {
  const max = Math.max(r, g, b),
    min = Math.min(r, g, b),
    d = max - min,
    v = max / 255,
    s = max ? d / max : 0;
  if (v < 0.22) return "black";
  if (s < 0.15 && v > 0.78) return "white";
  if (s < 0.2) return "gray";
  let h =
    d === 0
      ? 0
      : max === r
        ? ((g - b) / d) % 6
        : max === g
          ? (b - r) / d + 2
          : (r - g) / d + 4;
  h = (h * 60 + 360) % 360;
  if (h < 20 || h >= 345) return "red";
  if (h < 45) return v < 0.65 ? "brown" : "orange";
  if (h < 70) return "yellow";
  if (h < 170) return "green";
  if (h < 265) return "blue";
  return "purple";
}
export function iou(a: Box, b: Box) {
  const w = Math.max(
      0,
      Math.min(a[0] + a[2], b[0] + b[2]) - Math.max(a[0], b[0]),
    ),
    h = Math.max(0, Math.min(a[1] + a[3], b[1] + b[3]) - Math.max(a[1], b[1]));
  return (w * h) / (a[2] * a[3] + b[2] * b[3] - w * h || 1);
}
export class Tracker {
  tracks: Track[] = [];
  nextId = 1;
  update(detections: Detection[], now: number) {
    const used = new Set<number>();
    const prev = this.tracks.filter((t) => now - t.lastSeen < 4000);
    const current = detections.map((d) => {
      const t = prev
        .filter(
          (t) =>
            !used.has(t.id) &&
            t.class === d.class &&
            iou(t.bbox, d.bbox) > 0.25,
        )
        .sort((a, b) => iou(b.bbox, d.bbox) - iou(a.bbox, d.bbox))[0];
      if (t) {
        used.add(t.id);
        return {
          ...d,
          id: t.id,
          firstSeen: t.firstSeen,
          lastSeen: now,
          hits: t.hits + 1,
          missing: false,
          returned: t.missing,
        };
      }
      return {
        ...d,
        id: this.nextId++,
        firstSeen: now,
        lastSeen: now,
        hits: 1,
        missing: false,
        returned: false,
      };
    });
    const exited = prev
      .filter((t) => !used.has(t.id) && !current.some((c) => c.id === t.id))
      .map((t) => ({ ...t, missing: true, returned: false }));
    this.tracks = [...current, ...exited];
    return this.tracks;
  }
}
export type Phase =
  "SEARCHING" | "CANDIDATE" | "CONFIRMED" | "TRACKING" | "LOST" | "COOLDOWN";
export class RuleEngine {
  phase: Phase = "SEARCHING";
  candidateAt = 0;
  frames = 0;
  lastAlert = -Infinity;
  lastSeen = 0;
  wasPresent = false;
  hadPresence = false;
  exitSent = false;
  reset() {
    Object.assign(this, new RuleEngine());
  }
  update(tracks: Track[], rule: Rule, now: number) {
    const matches = tracks.filter(
      (t) =>
        !t.missing &&
        t.class === rule.object &&
        t.score >= rule.confidence &&
        (rule.color === "any" || t.color === rule.color) &&
        (!rule.reference || (t.similarity ?? 0) >= rule.similarity),
    );
    const count = matches.length;
    const present = count >= rule.minCount && count <= rule.maxCount;
    let fire = false;
    let kind: "entry" | "exit" | "return" | "presence" = "presence";
    if (present) {
      this.lastSeen = now;
      this.frames++;
      if (!this.candidateAt) this.candidateAt = now;
      const stable =
        this.frames >= 2 && now - this.candidateAt >= rule.duration * 1000;
      const eligible = now - this.lastAlert >= rule.cooldown * 1000;
      const entering = !this.wasPresent && stable;
      const returning = entering && this.hadPresence;
      const trigger =
        rule.trigger === "presence"
          ? entering || (rule.repeat && eligible)
          : rule.trigger === "entry"
            ? entering
            : rule.trigger === "return"
              ? returning
              : false;
      if (stable && trigger && eligible) {
        fire = true;
        this.lastAlert = now;
        this.phase = "CONFIRMED";
        kind = returning ? "return" : "entry";
      } else this.phase = stable ? "TRACKING" : "CANDIDATE";
      if (stable) {
        this.wasPresent = true;
        this.hadPresence = true;
        this.exitSent = false;
      }
    } else {
      this.frames = 0;
      this.candidateAt = 0;
      if (this.wasPresent && now - this.lastSeen < 2000) this.phase = "LOST";
      else {
        if (
          this.wasPresent &&
          rule.trigger === "exit" &&
          !this.exitSent &&
          now - this.lastAlert >= rule.cooldown * 1000
        ) {
          fire = true;
          kind = "exit";
          this.lastAlert = now;
          this.exitSent = true;
        }
        this.wasPresent = false;
        this.phase =
          now - this.lastAlert < rule.cooldown * 1000
            ? "COOLDOWN"
            : "SEARCHING";
      }
    }
    return { matches, count, fire, kind, phase: this.phase };
  }
}
