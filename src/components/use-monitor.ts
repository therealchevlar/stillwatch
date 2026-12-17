"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { validateReference } from "@/lib/images";
import {
  RuleEngine,
  Tracker,
  type Phase,
  type Rule,
  type Track,
} from "@/lib/vision";
import { CUSTOM_OBJECT } from "@/lib/custom-match";
import { alarm, browserAlert, unlockAudio } from "@/lib/alerts";
import {
  getSubject,
  pruneEvents,
  saveEvent,
  type LocalEvent,
  type Settings,
} from "@/lib/store";

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result ?? "");
      const idx = result.indexOf(",");
      resolve(idx >= 0 ? result.slice(idx + 1) : result);
    };
    reader.onerror = () => reject(new Error("Could not encode frame."));
    reader.readAsDataURL(blob);
  });
}

function drawAnnotatedFrame(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  tracks: Track[],
  matches: Track[],
  rule: Rule,
  dims: { width: number; height: number },
  mirrored: boolean,
) {
  if (mirrored) {
    ctx.save();
    ctx.translate(width, 0);
    ctx.scale(-1, 1);
  }
  const sx = width / (dims.width || width);
  const sy = height / (dims.height || height);
  // Draw zones
  for (const z of rule.zones ?? []) {
    if (z.points.length < 3) continue;
    ctx.save();
    ctx.beginPath();
    z.points.forEach((p, idx) => {
      const px = p.x * width;
      const py = p.y * height;
      if (idx === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.closePath();
    ctx.fillStyle =
      z.mode === "exclude" ? "rgba(217, 119, 6, 0.14)" : "rgba(33, 79, 67, 0.14)";
    ctx.strokeStyle =
      z.mode === "exclude" ? "rgba(217, 119, 6, 0.85)" : "rgba(145, 215, 162, 0.9)";
    ctx.lineWidth = 2;
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
  // Draw tripwire
  if (rule.trigger === "tripwire" && rule.tripwire) {
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(rule.tripwire.a.x * width, rule.tripwire.a.y * height);
    ctx.lineTo(rule.tripwire.b.x * width, rule.tripwire.b.y * height);
    ctx.strokeStyle = "#91d7a2";
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.restore();
  }
  // Draw bounding boxes
  const matchSet = new Set(matches.map((m) => m.id));
  for (const t of tracks.filter((x) => !x.missing)) {
    const matched = matchSet.has(t.id);
    const x = t.bbox[0] * sx;
    const y = t.bbox[1] * sy;
    const w = t.bbox[2] * sx;
    const h = t.bbox[3] * sy;
    ctx.strokeStyle = matched ? "#91d7a2" : "#b3bdb8";
    ctx.lineWidth = matched ? 3 : 1.5;
    ctx.strokeRect(x, y, w, h);
    const label = `${matched && rule.reference ? rule.name : t.class} #${t.id} · ${Math.round(t.score * 100)}%`;
    ctx.font = "600 13px sans-serif";
    const textW = ctx.measureText(label).width + 12;
    ctx.fillStyle = "rgba(31, 60, 45, 0.9)";
    ctx.fillRect(x, Math.max(0, y - 22), textW, 22);
    ctx.fillStyle = "#ffffff";
    ctx.fillText(label, x + 6, Math.max(15, y - 6));
  }
  if (mirrored) ctx.restore();
  // Burn crisp timestamp banner
  const stamp = `stillwatch · ${rule.name} · ${new Date().toLocaleString()}`;
  ctx.font = "600 12px sans-serif";
  const sw = ctx.measureText(stamp).width + 18;
  ctx.fillStyle = "rgba(18, 37, 27, 0.84)";
  ctx.fillRect(12, height - 34, Math.min(width - 24, sw), 24);
  ctx.fillStyle = "#eaf2ee";
  ctx.fillText(stamp, 20, height - 18);
}

export function useMonitor(
  rules: Rule[],
  settings: Settings,
  onEvent: (event: LocalEvent) => void,
) {
  const video = useRef<HTMLVideoElement>(null),
    viewport = useRef<HTMLDivElement>(null);
  const stream = useRef<MediaStream | null>(null),
    worker = useRef<Worker | null>(null),
    tracker = useRef(new Tracker()),
    engines = useRef(new Map<string, RuleEngine>());
  const rulesRef = useRef(rules),
    settingsRef = useRef(settings),
    eventRef = useRef(onEvent);

  useEffect(() => {
    rulesRef.current = rules;
    settingsRef.current = settings;
    eventRef.current = onEvent;
  }, [rules, settings, onEvent]);

  const running = useRef(false),
    ready = useRef(false),
    busy = useRef(false),
    frameAt = useRef(0),
    frameSeq = useRef(0),
    ruleEpoch = useRef(0),
    startedAt = useRef(0),
    generation = useRef(0),
    referenceGeneration = useRef(0),
    wakeLockRef = useRef<WakeLockSentinel | null>(null);

  const recorder = useRef<MediaRecorder | null>(null),
    clipTrigger = useRef<LocalEvent | null>(null),
    clipTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [active, setActive] = useState(false),
    [loading, setLoading] = useState(false),
    [model, setModel] = useState("Model loads when you start"),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [devices, setDevices] = useState<MediaDeviceInfo[]>([]),
    [device, setDevice] = useState(""),
    [tracks, setTracks] = useState<Track[]>([]),
    [phase, setPhase] = useState<Phase>("SEARCHING"),
    [rulePhases, setRulePhases] = useState<Record<string, Phase>>({}),
    [fps, setFps] = useState(0),
    [latency, setLatency] = useState(0),
    [motion, setMotion] = useState(0),
    [dimensions, setDimensions] = useState({ width: 640, height: 480 }),
    [dark, setDark] = useState(false),
    [refs, setRefs] = useState(0),
    [referenceLoading, setReferenceLoading] = useState(false),
    [mirrored, setMirrored] = useState(false),
    [torch, setTorch] = useState(false),
    [torchSupported, setTorchSupported] = useState(false),
    [wakeLockActive, setWakeLockActive] = useState(false),
    [paused, setPaused] = useState(false),
    [online, setOnline] = useState(true),
    [elapsed, setElapsed] = useState(0),
    [alert, setAlert] = useState<LocalEvent | null>(null);

  const persist = useCallback(async (event: LocalEvent, session: number) => {
    if (session !== generation.current) return;
    try {
      await saveEvent(event);
      await pruneEvents(settingsRef.current.retention);
      eventRef.current(event);
    } catch {
      setError(
        "Local storage is unavailable or full. Evidence could not be saved.",
      );
    }
  }, []);

  const acquireWakeLock = useCallback(async () => {
    if (
      !running.current ||
      !settingsRef.current.wakeLock ||
      typeof navigator === "undefined" ||
      !("wakeLock" in navigator)
    ) {
      return;
    }
    try {
      wakeLockRef.current?.release().catch(() => {});
      const sentinel = await navigator.wakeLock.request("screen");
      wakeLockRef.current = sentinel;
      setWakeLockActive(true);
      sentinel.addEventListener("release", () => {
        setWakeLockActive(false);
      });
    } catch {
      queueMicrotask(() => setWakeLockActive(false));
    }
  }, []);

  const releaseWakeLock = useCallback(() => {
    const sentinel = wakeLockRef.current;
    wakeLockRef.current = null;
    if (sentinel) {
      void sentinel
        .release()
        .catch(() => {})
        .finally(() => setWakeLockActive(false));
    } else {
      queueMicrotask(() => setWakeLockActive(false));
    }
  }, []);

  const startBuffer = useRef<() => void>(() => {});
  useEffect(() => {
    startBuffer.current = () => {
      if (
        !running.current ||
        !settingsRef.current.clips ||
        !stream.current ||
        typeof MediaRecorder === "undefined"
      )
        return;
      if (recorder.current && recorder.current.state !== "inactive") return;
      const mime = ["video/webm;codecs=vp8", "video/webm", "video/mp4"].find(
        (t) => MediaRecorder.isTypeSupported(t),
      );
      try {
        const session = generation.current;
        const r = new MediaRecorder(stream.current, {
          ...(mime ? { mimeType: mime } : {}),
          videoBitsPerSecond: 700000,
        });
        recorder.current = r;
        const isWebm = (mime ?? r.mimeType ?? "").includes("webm");
        let initChunk: Blob | null = null;
        const preChunks: Blob[] = [];
        const postChunks: Blob[] = [];
        let size = 0;

        r.ondataavailable = (e) => {
          if (!e.data.size) return;
          if (isWebm) {
            if (!initChunk) {
              initChunk = e.data;
              return;
            }
            if (clipTrigger.current) {
              size += e.data.size;
              if (size < 12 * 1024 * 1024) postChunks.push(e.data);
              else {
                clipTrigger.current = null;
                setError("Clip exceeded the 12 MB memory limit.");
                if (r.state === "recording") r.stop();
              }
            } else {
              preChunks.push(e.data);
              // Keep rolling ~4 second pre-roll window before trigger
              while (preChunks.length > 4) preChunks.shift();
            }
          } else {
            size += e.data.size;
            if (size < 12 * 1024 * 1024) preChunks.push(e.data);
            else {
              clipTrigger.current = null;
              setError("Clip exceeded the 12 MB memory limit.");
              if (r.state === "recording") r.stop();
            }
          }
        };

        r.onstop = () => {
          const target = clipTrigger.current;
          clipTrigger.current = null;
          const allChunks = isWebm
            ? [...(initChunk ? [initChunk] : []), ...preChunks, ...postChunks]
            : preChunks;
          if (target && running.current && allChunks.length)
            void persist(
              {
                ...target,
                clip: new Blob(allChunks, { type: r.mimeType }),
              },
              session,
            );
          if (recorder.current === r) recorder.current = null;
          if (running.current) setTimeout(() => startBuffer.current(), 50);
        };

        r.start(isWebm ? 1000 : 500);
        if (!isWebm) {
          clipTimer.current = setTimeout(() => {
            if (!clipTrigger.current && r.state === "recording") r.stop();
          }, 3000);
        }
      } catch {
        setError(
          "This browser could not start event clips. Disable clips or use another browser.",
        );
      }
    };
  }, [persist]);

  const attachVideo = useCallback((node: HTMLVideoElement | null) => {
    video.current = node;
    if (node && stream.current) {
      node.srcObject = stream.current;
      void node
        .play()
        .catch(() =>
          setError("Camera playback was interrupted. Restart monitoring."),
        );
    }
  }, []);

  const stop = useCallback(() => {
    generation.current++;
    referenceGeneration.current++;
    running.current = false;
    ready.current = false;
    busy.current = false;
    clipTrigger.current = null;
    if (clipTimer.current) clearTimeout(clipTimer.current);
    if (recorder.current?.state === "recording") recorder.current.stop();
    recorder.current = null;
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
    if (video.current) video.current.srcObject = null;
    worker.current?.terminate();
    worker.current = null;
    releaseWakeLock();
    setActive(false);
    setNotice("");
    setPaused(false);
    setLoading(false);
    setTracks([]);
    setFps(0);
    setMotion(0);
    setRefs(0);
    setReferenceLoading(false);
    setTorch(false);
    setTorchSupported(false);
    setModel("Model loads when you start");
    setPhase("SEARCHING");
    setRulePhases({});
    engines.current.clear();
    tracker.current = new Tracker();
  }, [releaseWakeLock]);

  const captureFrameBlob = useCallback(
    async (
      rule: Rule,
      matches: Track[],
      allTracks: Track[],
      annotate: boolean,
      maxWidth?: number,
      quality = 0.82,
    ): Promise<Blob | undefined> => {
      if (!video.current || !video.current.videoWidth) return undefined;
      const v = video.current;
      const scale = maxWidth ? Math.min(1, maxWidth / v.videoWidth) : 1;
      const c = document.createElement("canvas");
      c.width = Math.max(1, Math.round(v.videoWidth * scale));
      c.height = Math.max(1, Math.round(v.videoHeight * scale));
      const ctx = c.getContext("2d")!;
      ctx.drawImage(v, 0, 0, c.width, c.height);
      if (annotate) {
        drawAnnotatedFrame(
          ctx,
          c.width,
          c.height,
          allTracks,
          matches,
          rule,
          dimensions,
          mirrored,
        );
      }
      return await new Promise<Blob | undefined>((resolve) =>
        c.toBlob((b) => resolve(b ?? undefined), "image/jpeg", quality),
      );
    },
    [dimensions, mirrored],
  );

  const captureLiveFrame = useCallback(async () => {
    const v = video.current;
    if (!v || !v.videoWidth || !v.videoHeight) return null;
    const c = document.createElement("canvas");
    c.width = v.videoWidth;
    c.height = v.videoHeight;
    const ctx = c.getContext("2d")!;
    if (mirrored) {
      ctx.translate(c.width, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(v, 0, 0, c.width, c.height);
    const blob = await new Promise<Blob | null>((resolve) =>
      c.toBlob(resolve, "image/jpeg", 0.9),
    );
    if (!blob) return null;
    const mappedTracks = tracks
      .filter((t) => !t.missing)
      .map((t) => {
        const [bx, by, bw, bh] = t.bbox;
        const x = mirrored ? c.width - bx - bw : bx;
        return {
          ...t,
          bbox: [x, by, bw, bh] as [number, number, number, number],
        };
      });
    return {
      blob,
      width: c.width,
      height: c.height,
      mirrored,
      tracks: mappedTracks,
    };
  }, [mirrored, tracks]);

  const getLiveStream = useCallback(() => stream.current, []);

  const emit = useCallback(
    async (rule: Rule, matches: Track[], kind: string, allTracks: Track[]) => {
      const session = generation.current;
      const config = settingsRef.current;
      if (!config.armed) return;
      const event: LocalEvent = {
        id: crypto.randomUUID(),
        ruleId: rule.id,
        at: Date.now(),
        name: rule.name,
        kind,
        count: matches.length,
        confidence: matches.length
          ? Math.max(...matches.map((t) => t.score))
          : 0,
        trackIds: matches.map((t) => t.id),
        rule: { ...rule },
        deliveries: { screen: "shown" },
      };

      if (config.screenshots) {
        event.screenshot = await captureFrameBlob(
          rule,
          matches,
          allTracks,
          config.annotatedScreenshots,
        );
      }

      // Optional on-trigger Gemini Vision verification
      if (rule.smartVerify || config.smartVerify) {
        try {
          const snap =
            event.screenshot ??
            (await captureFrameBlob(rule, matches, allTracks, false, 768, 0.78));
          if (snap) {
            const imageBase64 = await blobToBase64(snap);
            const vr = await fetch("/api/verify", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                imageBase64,
                mimeType: "image/jpeg",
                ruleName: rule.name,
                targetObject: rule.object,
                semanticQuery: rule.semanticQuery,
                count: event.count,
              }),
            });
            if (vr.ok) {
              const vdata = (await vr.json()) as {
                verified: boolean;
                verdict: "confirmed" | "uncertain" | "dismissed";
                summary: string;
              };
              event.aiVerified = vdata.verified;
              event.aiVerdict = vdata.verdict;
              event.aiSummary = vdata.summary;
            }
          }
        } catch {
          // Keep local alert working if verification fails or is unconfigured
        }
      }

      if (session !== generation.current) return;

      const suppressedByAi = event.aiVerdict === "dismissed";
      setAlert(event);

      if (!suppressedByAi && config.sound)
        try {
          await alarm(config, rule.name);
          event.deliveries!.sound = "played";
        } catch {
          event.deliveries!.sound = "blocked";
          setError("Sound was blocked. Click Test alert to enable audio.");
        }
      if (!suppressedByAi && config.notifications)
        try {
          await browserAlert(
            `Stillwatch · ${event.name}`,
            event.aiSummary ?? `${event.count} in view (${event.kind})`,
          );
          event.deliveries!.browser = "shown";
        } catch {
          event.deliveries!.browser = "failed";
          setNotice(
            "Browser notification failed. Check permission in browser settings.",
          );
        }

      if (
        !suppressedByAi &&
        config.clips &&
        recorder.current?.state === "recording" &&
        !clipTrigger.current
      ) {
        clipTrigger.current = event;
        if (clipTimer.current) clearTimeout(clipTimer.current);
        clipTimer.current = setTimeout(() => {
          if (recorder.current?.state === "recording") recorder.current.stop();
        }, config.clipSeconds * 1000);
      }

      await persist(event, session);

      const channels = (
        ["email", "sms", "whatsapp", "webhook"] as const
      ).filter((c) => config[c]);
      if (!suppressedByAi && channels.length) {
        try {
          const r = await fetch("/api/notify", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              id: event.id,
              name: event.name,
              count: event.count,
              channels,
              summary: event.aiSummary?.slice(0, 280),
              webhookUrl:
                config.webhook && config.webhookUrl.trim()
                  ? config.webhookUrl.trim()
                  : undefined,
            }),
          });
          if (!r.ok) throw new Error("Notification request failed");
          const data = await r.json();
          event.deliveries = { ...event.deliveries, ...data.statuses };
        } catch {
          for (const c of channels) event.deliveries![c] = "failed";
        }
        await persist(event, session);
      }
    },
    [captureFrameBlob, persist],
  );

  const captureManualSnapshot = useCallback(async () => {
    const primary = rulesRef.current[0];
    if (!primary || !video.current) return;
    const blob = await captureFrameBlob(
      primary,
      tracks,
      tracks,
      settingsRef.current.annotatedScreenshots,
    );
    if (!blob) return;
    const ev: LocalEvent = {
      id: crypto.randomUUID(),
      ruleId: primary.id,
      at: Date.now(),
      name: `${primary.name} (snapshot)`,
      kind: "manual",
      count: tracks.filter((t) => !t.missing).length,
      confidence: tracks.length ? Math.max(...tracks.map((t) => t.score)) : 0,
      trackIds: tracks.map((t) => t.id),
      rule: { ...primary },
      screenshot: blob,
      deliveries: { local: "saved" },
    };
    await persist(ev, generation.current);
    setNotice("Snapshot saved to Event history.");
  }, [captureFrameBlob, persist, tracks]);

  const start = useCallback(
    async (selected = device) => {
      stop();
      const token = ++generation.current;
      const activeRules = rulesRef.current.filter((r) => r.enabled !== false);
      const hasReferenceRule = activeRules.some((r) => r.reference);
      setError("");
      setNotice(
        hasReferenceRule && !activeRules.some((r) => r.subjectId)
          ? "Reference rule is waiting for photos. Add references again after each new camera session."
          : "",
      );
      setLoading(true);
      try {
        if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia)
          throw new Error(
            "Camera access needs HTTPS or localhost and a supported browser.",
          );
        if (
          typeof Worker === "undefined" ||
          typeof OffscreenCanvas === "undefined" ||
          typeof createImageBitmap === "undefined"
        )
          throw new Error(
            "Local analysis requires Web Workers, OffscreenCanvas and ImageBitmap. Try a current Chrome, Edge, Firefox or Safari.",
          );
        if (settingsRef.current.sound)
          try {
            await unlockAudio();
          } catch {
            setNotice(
              "Sound needs another click. Use Test alert after camera setup.",
            );
          }
        const s = await navigator.mediaDevices.getUserMedia({
          video: selected
            ? {
                deviceId: { exact: selected },
                width: { ideal: 1280 },
                height: { ideal: 720 },
              }
            : {
                facingMode: "environment",
                width: { ideal: 1280 },
                height: { ideal: 720 },
              },
          audio: false,
        });
        if (generation.current !== token) {
          s.getTracks().forEach((t) => t.stop());
          return;
        }
        stream.current = s;
        const track = s.getVideoTracks()[0];
        setMirrored(track.getSettings().facingMode === "user");
        setTorchSupported("torch" in track.getCapabilities());
        track.onended = () => {
          if (running.current) {
            stop();
            setError(
              "Camera disconnected. Reconnect the camera and start again.",
            );
          }
        };
        if (video.current) {
          video.current.srcObject = s;
          await video.current.play();
        }
        setDevices(
          (await navigator.mediaDevices.enumerateDevices()).filter(
            (d) => d.kind === "videoinput",
          ),
        );
        setDevice(track.getSettings().deviceId ?? selected);
        if (generation.current !== token) return;
        running.current = true;
        setActive(true);
        startedAt.current = Date.now();
        setElapsed(0);
        setModel("Preparing local inference…");
        void acquireWakeLock();

        const w = new Worker(
          new URL("../workers/inference.worker.ts", import.meta.url),
        );
        worker.current = w;
        w.onmessage = (e) => {
          if (generation.current !== token) return;
          const m = e.data;
          if (m.type === "status") setModel(m.message);
          if (m.type === "ready") {
            ready.current = true;
            setModel(`Local · ${String(m.backend).toUpperCase()}`);
            setLoading(false);
            startBuffer.current();
          }
          if (m.type === "references") {
            const matchesSubject = rulesRef.current.some(
              (r) => r.subjectId === m.subjectId,
            );
            if (m.subjectId && !matchesSubject) return;
            if (m.subjectId) {
              ready.current = true;
              const isCustom = rulesRef.current.some(
                (r) => r.subjectId === m.subjectId && r.object === CUSTOM_OBJECT,
              );
              setNotice(
                m.lowDetail && isCustom
                  ? "This reference has little visual detail. Add photos showing the item’s markings, ports or texture for custom matching."
                  : "Named subject loaded. Matching runs locally on this device.",
              );
            }
            setRefs(m.count);
            if (
              m.subjectId ||
              !rulesRef.current.some((r) => r.subjectId) ||
              ready.current
            )
              setReferenceLoading(false);
          }
          if (m.type === "error") {
            const matchesSubject = rulesRef.current.some(
              (r) => r.subjectId === m.subjectId,
            );
            if (m.scope === "subject" && !matchesSubject) return;
            if (m.scope === "subject") ready.current = true;
            busy.current = false;
            setReferenceLoading(false);
            if (m.scope === "init") {
              stop();
              setError(
                `Model could not load. Check your connection and try again. ${m.message}`,
              );
            } else setError(`Local analysis error: ${m.message}`);
          }
          if (m.type === "result") {
            busy.current = false;
            if (typeof m.frameId === "number" && m.frameId < ruleEpoch.current) {
              return;
            }
            setLatency(m.ms);
            if (typeof m.motion === "number") setMotion(m.motion);
            const now = Date.now();
            setFps(frameAt.current ? 1000 / (now - frameAt.current) : 0);
            frameAt.current = now;
            setDark(m.dark);
            const dims = { width: m.width, height: m.height };
            setDimensions(dims);
            const ts = tracker.current.update(m.detections, now);
            setTracks(ts);

            const currentRules = rulesRef.current;
            const nextPhases: Record<string, Phase> = {};
            const priority: Phase[] = [
              "CONFIRMED",
              "TRACKING",
              "CANDIDATE",
              "LOST",
              "COOLDOWN",
              "SEARCHING",
              "SCHEDULED_OFF",
            ];
            let bestPhase: Phase = "SEARCHING";

            currentRules.forEach((rule, idx) => {
              const key = rule.id ?? `rule-${idx}`;
              if (rule.enabled === false) {
                nextPhases[key] = "SCHEDULED_OFF";
                return;
              }
              let eng = engines.current.get(key);
              if (!eng) {
                eng = new RuleEngine();
                engines.current.set(key, eng);
              }
              const res = eng.update(ts, rule, now, dims);
              nextPhases[key] = res.phase;
              if (priority.indexOf(res.phase) < priority.indexOf(bestPhase)) {
                bestPhase = res.phase;
              }
              if (res.fire) void emit(rule, res.matches, res.kind, ts);
            });
            setRulePhases(nextPhases);
            setPhase(bestPhase);
          }
        };
        w.onerror = () => {
          stop();
          setError(
            "Inference worker failed. Reload and check that model files are accessible.",
          );
        };
        const needsCoco =
          activeRules.length === 0 ||
          activeRules.some((r) => r.object !== CUSTOM_OBJECT);
        w.postMessage({
          type: "init",
          object: activeRules[0]?.object ?? "person",
          backend: settingsRef.current.backend,
          needsCoco,
        });
      } catch (e) {
        if (generation.current !== token) return;
        stop();
        const ex = e as DOMException;
        setError(
          ex.name === "NotAllowedError"
            ? "Camera permission was denied. Allow camera access in your browser’s site settings, then try again."
            : ex.name === "NotFoundError"
              ? "No camera found. Connect a webcam or open Stillwatch on your phone."
              : ex.name === "NotReadableError"
                ? "Camera is busy or unavailable. Close other camera apps and retry."
                : ex.message || "Could not start the camera.",
        );
      }
    },
    [device, stop, emit, acquireWakeLock],
  );

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    let disposed = false;
    const tick = async () => {
      if (
        !disposed &&
        running.current &&
        ready.current &&
        !busy.current &&
        !document.hidden &&
        video.current &&
        video.current.readyState >= 2 &&
        !paused
      ) {
        busy.current = true;
        try {
          const v = video.current;
          const width =
            settingsRef.current.lowPower || latency > 800 ? 480 : 640;
          const bitmap = await createImageBitmap(v, {
            resizeWidth: width,
            resizeHeight: Math.round((width * v.videoHeight) / v.videoWidth),
          });
          const activeRules = rulesRef.current.filter((r) => r.enabled !== false);
          const needsCustom = activeRules.some(
            (r) => r.object === CUSTOM_OBJECT,
          );
          const needsCoco =
            activeRules.length === 0 ||
            activeRules.some((r) => r.object !== CUSTOM_OBJECT);
          const refObjects = [
            ...new Set(
              activeRules
                .filter((r) => r.reference && r.object !== CUSTOM_OBJECT)
                .map((r) => r.object),
            ),
          ];
          const minSim = activeRules.reduce(
            (acc, r) => (r.reference ? Math.min(acc, r.similarity) : acc),
            0.8,
          );
          const frameId = ++frameSeq.current;
          if (worker.current && running.current)
            worker.current.postMessage(
              {
                type: "frame",
                frameId,
                bitmap,
                object: activeRules[0]?.object ?? "person",
                similarity: minSim,
                needsCoco,
                needsCustom,
                refObjects,
                motionGate: settingsRef.current.motionGate,
              },
              [bitmap],
            );
          else {
            bitmap.close();
            busy.current = false;
          }
        } catch {
          busy.current = false;
        }
      }
      if (!disposed)
        timer = setTimeout(
          tick,
          1000 / (settingsRef.current.lowPower ? 2 : settingsRef.current.fps),
        );
    };
    void tick();
    return () => {
      disposed = true;
      clearTimeout(timer);
    };
  }, [paused, latency]);

  useEffect(() => {
    const t = setInterval(() => {
      if (running.current)
        setElapsed(Math.floor((Date.now() - startedAt.current) / 1000));
    }, 1000);
    const visibility = () => {
      setNotice(
        document.hidden ? "Analysis paused while the page is hidden." : "",
      );
      if (document.hidden) setFps(0);
      else if (running.current) void acquireWakeLock();
    };
    const network = () => setOnline(navigator.onLine);
    document.addEventListener("visibilitychange", visibility);
    window.addEventListener("online", network);
    window.addEventListener("offline", network);
    network();
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("online", network);
      window.removeEventListener("offline", network);
      stop();
    };
  }, [stop, acquireWakeLock]);

  useEffect(() => {
    ruleEpoch.current = frameSeq.current + 1;
    engines.current.forEach((eng) => eng.reset());
  }, [rules]);

  useEffect(() => {
    if (!active) return;
    let canceled = false;
    const timer = setTimeout(() => {
      if (canceled) return;
      if (settings.wakeLock) {
        void acquireWakeLock().then(() => {
          if (canceled) releaseWakeLock();
        });
      } else {
        releaseWakeLock();
      }
    }, 0);
    return () => {
      canceled = true;
      clearTimeout(timer);
    };
  }, [active, settings.wakeLock, acquireWakeLock, releaseWakeLock]);

  const subjectRule = rules.find((r) => r.enabled !== false && r.subjectId);
  const activeSubjectId = subjectRule?.subjectId;
  const activeSubjectRev = subjectRule?.subjectRevision;

  useEffect(() => {
    if (!active || !model.startsWith("Local ·")) return;
    let canceled = false;
    const selected = activeSubjectId;
    const w = worker.current;
    if (!selected) {
      ready.current = true;
      return;
    }
    ready.current = false;
    referenceGeneration.current++;
    w?.postMessage({ type: "clear" });
    const load = async () => {
      setReferenceLoading(true);
      setNotice("Loading saved subject photos for local matching…");
      const bitmaps: ImageBitmap[] = [];
      try {
        const subject = await getSubject(selected);
        if (!subject)
          throw new Error("This subject was deleted. Choose another subject.");
        for (const blob of subject.photos)
          bitmaps.push(await createImageBitmap(blob));
        for (let waited = 0; busy.current && waited < 10000; waited += 50)
          await new Promise((r) => setTimeout(r, 50));
        if (canceled || w !== worker.current) {
          bitmaps.forEach((b) => b.close());
          return;
        }
        if (busy.current)
          throw new Error(
            "The current frame is taking too long. Restart monitoring to load this subject.",
          );
        w?.postMessage(
          { type: "subject", subjectId: selected, bitmaps },
          bitmaps,
        );
      } catch (ex) {
        bitmaps.forEach((b) => b.close());
        if (!canceled) {
          setError((ex as Error).message);
          setReferenceLoading(false);
          ready.current = true;
        }
      }
    };
    void load();
    return () => {
      canceled = true;
      w?.postMessage({ type: "clear" });
    };
  }, [active, model, activeSubjectId, activeSubjectRev]);

  useEffect(() => {
    if (settings.clips) startBuffer.current();
    else {
      clipTrigger.current = null;
      if (clipTimer.current) clearTimeout(clipTimer.current);
      if (recorder.current?.state === "recording") recorder.current.stop();
    }
  }, [settings.clips]);

  const addReference = async (file: File) => {
    if (!worker.current || !ready.current)
      throw new Error(
        "Start the camera and wait for the model before adding references.",
      );
    const referenceToken = referenceGeneration.current;
    const referenceWorker = worker.current;
    await validateReference(file);
    for (let waited = 0; busy.current && waited < 10000; waited += 50)
      await new Promise((resolve) => setTimeout(resolve, 50));
    if (busy.current)
      throw new Error("Analysis is busy. Pause it and retry the reference.");
    const original = await createImageBitmap(file);
    if (original.width * original.height > 24000000) {
      original.close();
      throw new Error("Reference image must be under 24 megapixels.");
    }
    const scale = Math.min(1, 512 / Math.max(original.width, original.height));
    const bitmap = await createImageBitmap(original, {
      resizeWidth: Math.round(original.width * scale),
      resizeHeight: Math.round(original.height * scale),
    });
    original.close();
    if (
      referenceToken !== referenceGeneration.current ||
      referenceWorker !== worker.current
    ) {
      bitmap.close();
      throw new Error("Reference upload canceled.");
    }
    setReferenceLoading(true);
    worker.current.postMessage({ type: "reference", bitmap }, [bitmap]);
  };

  const clearReferences = () => {
    referenceGeneration.current++;
    worker.current?.postMessage({ type: "clear" });
    setRefs(0);
  };

  const toggleTorch = async () => {
    try {
      await stream.current?.getVideoTracks()[0].applyConstraints({
        advanced: [{ torch: !torch } as MediaTrackConstraintSet],
      });
      setTorch(!torch);
    } catch {
      setError("Torch is unavailable on this camera.");
    }
  };

  return {
    video,
    attachVideo,
    viewport,
    active,
    loading,
    model,
    error,
    setError,
    notice,
    devices,
    device,
    setDevice,
    tracks,
    phase,
    rulePhases,
    fps,
    latency,
    motion,
    dimensions,
    dark,
    refs,
    referenceLoading,
    mirrored,
    setMirrored,
    torch,
    torchSupported,
    wakeLockActive,
    paused,
    setPaused,
    online,
    elapsed,
    alert,
    setAlert,
    start,
    stop,
    addReference,
    clearReferences,
    toggleTorch,
    captureManualSnapshot,
    captureLiveFrame,
    getLiveStream,
  };
}
