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
export type Point = { x: number; y: number };
export type Zone = {
  id: string;
  name: string;
  mode: "include" | "exclude";
  points: Point[];
};
export type Tripwire = {
  id: string;
  name: string;
  a: Point;
  b: Point;
  direction: "any" | "a-to-b" | "b-to-a";
};
export type RuleSchedule = {
  enabled: boolean;
  startHour: number;
  endHour: number;
  days: number[];
};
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
  prevBbox?: Box;
  vx?: number;
  vy?: number;
  anchorBbox?: Box;
  stationarySince?: number;
};
export type TriggerKind =
  | "presence"
  | "entry"
  | "exit"
  | "return"
  | "dwell"
  | "tripwire"
  | "stationary";
export type Rule = {
  id?: string;
  enabled?: boolean;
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
  trigger: TriggerKind;
  zones?: Zone[];
  tripwire?: Tripwire;
  schedule?: RuleSchedule;
  smartVerify?: boolean;
  semanticQuery?: string;
};
export const defaultRule: Rule = {
  id: "rule-default",
  enabled: true,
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

export function createRuleId() {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `rule-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function isRuleActiveNow(rule: Rule, now = new Date()): boolean {
  if (rule.enabled === false) return false;
  const s = rule.schedule;
  if (!s?.enabled) return true;
  if (s.days.length && !s.days.includes(now.getDay())) return false;
  const hour = now.getHours();
  if (s.startHour <= s.endHour)
    return hour >= s.startHour && hour < s.endHour;
  // Overnight window (e.g., 22 -> 6)
  return hour >= s.startHour || hour < s.endHour;
}

export function pointInPolygon(point: Point, polygon: Point[]): boolean {
  if (polygon.length < 3) return false;
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const xi = polygon[i].x,
      yi = polygon[i].y,
      xj = polygon[j].x,
      yj = polygon[j].y;
    const intersect =
      yi > point.y !== yj > point.y &&
      point.x < ((xj - xi) * (point.y - yi)) / (yj - yi || 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function boxCenter(bbox: Box, width: number, height: number): Point {
  return {
    x: (bbox[0] + bbox[2] * 0.5) / (width || 1),
    y: (bbox[1] + bbox[3] * 0.5) / (height || 1),
  };
}

export function boxInZones(
  bbox: Box,
  width: number,
  height: number,
  zones?: Zone[],
): boolean {
  if (!zones?.length) return true;
  const pt = boxCenter(bbox, width, height);
  const includes = zones.filter((z) => z.mode === "include" && z.points.length >= 3);
  const excludes = zones.filter((z) => z.mode === "exclude" && z.points.length >= 3);
  if (excludes.some((z) => pointInPolygon(pt, z.points))) return false;
  if (includes.length && !includes.some((z) => pointInPolygon(pt, z.points)))
    return false;
  return true;
}

function orient(a: Point, b: Point, c: Point) {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
}

export function crossedTripwire(
  prev: Point,
  curr: Point,
  wire: Tripwire,
): boolean {
  const o1 = orient(wire.a, wire.b, prev);
  const o2 = orient(wire.a, wire.b, curr);
  if (o1 === 0 && o2 === 0) return false;
  if ((o1 > 0 && o2 > 0) || (o1 < 0 && o2 < 0)) return false;
  const o3 = orient(prev, curr, wire.a);
  const o4 = orient(prev, curr, wire.b);
  if ((o3 > 0 && o4 > 0) || (o3 < 0 && o4 < 0)) return false;
  if (wire.direction === "a-to-b") return o1 > 0 && o2 <= 0;
  if (wire.direction === "b-to-a") return o1 < 0 && o2 >= 0;
  return true;
}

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
      const scoreMatch = (t: Track) => {
        const predicted: Box = [
          t.bbox[0] + (t.vx ?? 0) * 0.5,
          t.bbox[1] + (t.vy ?? 0) * 0.5,
          t.bbox[2],
          t.bbox[3],
        ];
        const baseIou = Math.max(iou(t.bbox, d.bbox), iou(predicted, d.bbox));
        const simBonus =
          t.similarity !== undefined && d.similarity !== undefined
            ? Math.max(0, 1 - Math.abs(t.similarity - d.similarity)) * 0.15
            : 0;
        return baseIou + simBonus;
      };
      const t = prev
        .filter(
          (t) =>
            !used.has(t.id) &&
            t.class === d.class &&
            Math.max(
              iou(t.bbox, d.bbox),
              iou(
                [
                  t.bbox[0] + (t.vx ?? 0) * 0.5,
                  t.bbox[1] + (t.vy ?? 0) * 0.5,
                  t.bbox[2],
                  t.bbox[3],
                ],
                d.bbox,
              ),
            ) > 0.25,
        )
        .sort((a, b) => scoreMatch(b) - scoreMatch(a))[0];
      if (t) {
        used.add(t.id);
        const cx = d.bbox[0] + d.bbox[2] * 0.5,
          cy = d.bbox[1] + d.bbox[3] * 0.5;
        const px = t.bbox[0] + t.bbox[2] * 0.5,
          py = t.bbox[1] + t.bbox[3] * 0.5;
        const anchor = t.anchorBbox ?? t.bbox;
        const ax = anchor[0] + anchor[2] * 0.5,
          ay = anchor[1] + anchor[3] * 0.5;
        const movedFromAnchor = Math.hypot(cx - ax, cy - ay);
        const stationaryThreshold = Math.max(12, Math.min(d.bbox[2], d.bbox[3]) * 0.15);
        const isStationary = movedFromAnchor <= stationaryThreshold;
        return {
          ...d,
          id: t.id,
          firstSeen: t.firstSeen,
          lastSeen: now,
          hits: t.hits + 1,
          missing: false,
          returned: t.missing,
          prevBbox: t.bbox,
          vx: cx - px,
          vy: cy - py,
          anchorBbox: isStationary ? anchor : d.bbox,
          stationarySince: isStationary ? (t.stationarySince ?? now) : now,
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
        vx: 0,
        vy: 0,
        anchorBbox: d.bbox,
        stationarySince: now,
      };
    });
    const exited = prev
      .filter((t) => !used.has(t.id) && !current.some((c) => c.id === t.id))
      .map((t) => ({ ...t, missing: true, returned: false }));
    this.tracks = [...current, ...exited];
    return this.tracks;
  }
}

export function matchingTracks(
  tracks: Track[],
  rule: Rule,
  frameWidth = 640,
  frameHeight = 480,
): Track[] {
  return tracks.filter(
    (t) =>
      !t.missing &&
      t.class === rule.object &&
      t.score >= rule.confidence &&
      (rule.color === "any" || t.color === rule.color) &&
      (!rule.reference || (t.similarity ?? 0) >= rule.similarity) &&
      boxInZones(t.bbox, frameWidth, frameHeight, rule.zones),
  );
}

export type Phase =
  | "SEARCHING"
  | "CANDIDATE"
  | "CONFIRMED"
  | "TRACKING"
  | "LOST"
  | "COOLDOWN"
  | "SCHEDULED_OFF";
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
  update(
    tracks: Track[],
    rule: Rule,
    now: number,
    frameSize = { width: 640, height: 480 },
  ) {
    if (!isRuleActiveNow(rule, new Date(now))) {
      this.phase = "SCHEDULED_OFF";
      return {
        matches: [] as Track[],
        count: 0,
        fire: false,
        kind: "presence" as TriggerKind,
        phase: this.phase,
      };
    }
    const matches = matchingTracks(
      tracks,
      rule,
      frameSize.width,
      frameSize.height,
    );
    const count = matches.length;
    const eligible = now - this.lastAlert >= rule.cooldown * 1000;

    if (rule.trigger === "tripwire" && rule.tripwire) {
      const crossed = matches.filter((t) => {
        if (!t.prevBbox) return false;
        const prevPt = boxCenter(t.prevBbox, frameSize.width, frameSize.height);
        const currPt = boxCenter(t.bbox, frameSize.width, frameSize.height);
        return crossedTripwire(prevPt, currPt, rule.tripwire!);
      });
      if (crossed.length && eligible) {
        this.lastAlert = now;
        this.phase = "CONFIRMED";
        return {
          matches: crossed,
          count: crossed.length,
          fire: true,
          kind: "tripwire" as TriggerKind,
          phase: this.phase,
        };
      }
      this.phase = eligible ? (count ? "TRACKING" : "SEARCHING") : "COOLDOWN";
      return {
        matches,
        count,
        fire: false,
        kind: "tripwire" as TriggerKind,
        phase: this.phase,
      };
    }

    if (rule.trigger === "dwell") {
      const dwellMs = Math.max(0.5, rule.duration) * 1000;
      const dwelling = matches.filter(
        (t) => t.hits >= 2 && now - t.firstSeen >= dwellMs,
      );
      if (dwelling.length && eligible) {
        this.lastAlert = now;
        this.phase = "CONFIRMED";
        return {
          matches: dwelling,
          count: dwelling.length,
          fire: true,
          kind: "dwell" as TriggerKind,
          phase: this.phase,
        };
      }
      this.phase = matches.length
        ? eligible
          ? "CANDIDATE"
          : "COOLDOWN"
        : "SEARCHING";
      return {
        matches,
        count,
        fire: false,
        kind: "dwell" as TriggerKind,
        phase: this.phase,
      };
    }

    if (rule.trigger === "stationary") {
      const stayMs = Math.max(1, rule.duration) * 1000;
      const stationary = matches.filter(
        (t) =>
          t.hits >= 2 &&
          t.stationarySince !== undefined &&
          now - t.stationarySince >= stayMs,
      );
      if (stationary.length && eligible) {
        this.lastAlert = now;
        this.phase = "CONFIRMED";
        return {
          matches: stationary,
          count: stationary.length,
          fire: true,
          kind: "stationary" as TriggerKind,
          phase: this.phase,
        };
      }
      this.phase = matches.length
        ? eligible
          ? "CANDIDATE"
          : "COOLDOWN"
        : "SEARCHING";
      return {
        matches,
        count,
        fire: false,
        kind: "stationary" as TriggerKind,
        phase: this.phase,
      };
    }

    const present = count >= rule.minCount && count <= rule.maxCount;
    let fire = false;
    let kind: TriggerKind = "presence";
    if (present) {
      this.lastSeen = now;
      this.frames++;
      if (!this.candidateAt) this.candidateAt = now;
      const stable =
        this.frames >= 2 && now - this.candidateAt >= rule.duration * 1000;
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
          eligible
        ) {
          fire = true;
          kind = "exit";
          this.lastAlert = now;
          this.exitSent = true;
        }
        this.wasPresent = false;
        this.phase = eligible ? "SEARCHING" : "COOLDOWN";
      }
    }
    return { matches, count, fire, kind, phase: this.phase };
  }
}
