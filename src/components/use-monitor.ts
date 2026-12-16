"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { validateReference } from "@/lib/images";
import { Tracker, RuleEngine, type Track, type Rule } from "@/lib/vision";
import { alarm, browserAlert, unlockAudio } from "@/lib/alerts";
import {
  saveEvent,
  pruneEvents,
  type LocalEvent,
  type Settings,
  getSubject,
} from "@/lib/store";
export function useMonitor(
  rule: Rule,
  settings: Settings,
  onEvent: (event: LocalEvent) => void,
) {
  const video = useRef<HTMLVideoElement>(null),
    viewport = useRef<HTMLDivElement>(null);
  const stream = useRef<MediaStream | null>(null),
    worker = useRef<Worker | null>(null),
    tracker = useRef(new Tracker()),
    engine = useRef(new RuleEngine());
  const ruleRef = useRef(rule),
    settingsRef = useRef(settings),
    eventRef = useRef(onEvent);
  useEffect(() => {
    ruleRef.current = rule;
    settingsRef.current = settings;
    eventRef.current = onEvent;
  }, [rule, settings, onEvent]);
  const running = useRef(false),
    ready = useRef(false),
    busy = useRef(false),
    frameAt = useRef(0),
    startedAt = useRef(0),
    generation = useRef(0),
    referenceGeneration = useRef(0);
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
    [phase, setPhase] = useState("SEARCHING"),
    [fps, setFps] = useState(0),
    [latency, setLatency] = useState(0),
    [dimensions, setDimensions] = useState({ width: 640, height: 480 }),
    [dark, setDark] = useState(false),
    [refs, setRefs] = useState(0),
    [referenceLoading, setReferenceLoading] = useState(false),
    [mirrored, setMirrored] = useState(false),
    [torch, setTorch] = useState(false),
    [torchSupported, setTorchSupported] = useState(false),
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
        const chunks: Blob[] = [];
        let size = 0;
        r.ondataavailable = (e) => {
          if (e.data.size) {
            size += e.data.size;
            if (size < 12 * 1024 * 1024) chunks.push(e.data);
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
          if (target && running.current && chunks.length)
            void persist(
              {
                ...target,
                clip: new Blob(chunks, { type: r.mimeType }),
              },
              session,
            );
          if (recorder.current === r) recorder.current = null;
          if (running.current) setTimeout(() => startBuffer.current(), 50);
        };
        r.start(500);
        clipTimer.current = setTimeout(() => {
          if (!clipTrigger.current && r.state === "recording") r.stop();
        }, 3000);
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
    setActive(false);
    setNotice("");
    setPaused(false);
    setLoading(false);
    setTracks([]);
    setFps(0);
    setRefs(0);
    setReferenceLoading(false);
    setTorch(false);
    setTorchSupported(false);
    setModel("Model loads when you start");
    setPhase("SEARCHING");
    engine.current.reset();
    tracker.current = new Tracker();
  }, []);
  const emit = useCallback(
    async (matches: Track[], kind: string) => {
      const session = generation.current;
      const config = settingsRef.current;
      const event: LocalEvent = {
        id: crypto.randomUUID(),
        at: Date.now(),
        name: ruleRef.current.name,
        kind,
        count: matches.length,
        confidence: matches.length
          ? Math.max(...matches.map((t) => t.score))
          : 0,
        trackIds: matches.map((t) => t.id),
        rule: { ...ruleRef.current },
        deliveries: { screen: "shown" },
      };
      setAlert(event);
      if (config.sound)
        try {
          await alarm(config);
          event.deliveries!.sound = "played";
        } catch {
          event.deliveries!.sound = "blocked";
          setError("Sound was blocked. Click Test alert to enable audio.");
        }
      if (config.notifications)
        try {
          await browserAlert("Stillwatch · target detected", event.name);
          event.deliveries!.browser = "shown";
        } catch {
          event.deliveries!.browser = "failed";
          setNotice(
            "Browser notification failed. Check permission in browser settings.",
          );
        }
      if (config.screenshots && video.current) {
        const c = document.createElement("canvas");
        c.width = video.current.videoWidth;
        c.height = video.current.videoHeight;
        c.getContext("2d")!.drawImage(video.current, 0, 0);
        event.screenshot = await new Promise<Blob | undefined>((resolve) =>
          c.toBlob((b) => resolve(b ?? undefined), "image/jpeg", 0.8),
        );
      }
      if (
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
      if (session !== generation.current) return;
      await persist(event, session);
      const channels = (["email", "sms", "whatsapp"] as const).filter(
        (c) => config[c],
      );
      if (channels.length) {
        try {
          const r = await fetch("/api/notify", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              id: event.id,
              name: event.name,
              count: event.count,
              channels,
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
    [persist],
  );
  const start = useCallback(
    async (selected = device) => {
      stop();
      const token = ++generation.current;
      setError("");
      setNotice(
        ruleRef.current.reference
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
            if (m.subjectId && m.subjectId !== ruleRef.current.subjectId)
              return;
            if (m.subjectId) {
              ready.current = true;
              setNotice(
                m.lowDetail && ruleRef.current.object === "custom object"
                  ? "This reference has little visual detail. Add photos showing the item’s markings, ports or texture for custom matching."
                  : "Named subject loaded. Matching runs locally on this device.",
              );
            }
            setRefs(m.count);
            if (m.subjectId || !ruleRef.current.subjectId || ready.current)
              setReferenceLoading(false);
          }
          if (m.type === "error") {
            if (
              m.scope === "subject" &&
              m.subjectId !== ruleRef.current.subjectId
            )
              return;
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
            setLatency(m.ms);
            const now = Date.now();
            setFps(frameAt.current ? 1000 / (now - frameAt.current) : 0);
            frameAt.current = now;
            setDark(m.dark);
            setDimensions({ width: m.width, height: m.height });
            const ts = tracker.current.update(m.detections, now);
            setTracks(ts);
            const result = engine.current.update(ts, ruleRef.current, now);
            setPhase(result.phase);
            if (result.fire) void emit(result.matches, result.kind);
          }
        };
        w.onerror = () => {
          stop();
          setError(
            "Inference worker failed. Reload and check that model files are accessible.",
          );
        };
        w.postMessage({ type: "init", object: ruleRef.current.object });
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
    [device, stop, emit],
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
          if (worker.current && running.current)
            worker.current.postMessage(
              {
                type: "frame",
                bitmap,
                object: ruleRef.current.object,
                similarity: ruleRef.current.similarity,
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
  }, [stop]);
  useEffect(() => {
    engine.current.reset();
  }, [rule]);
  useEffect(() => {
    if (!active || !model.startsWith("Local ·")) return;
    let canceled = false;
    const selected = rule.subjectId;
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
  }, [active, model, rule.subjectId, rule.subjectRevision]);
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
    // A paused camera can still have one in-flight frame. Let it finish rather
    // than discarding the user's reference or racing the worker's busy guard.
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
    fps,
    latency,
    dimensions,
    dark,
    refs,
    referenceLoading,
    mirrored,
    setMirrored,
    torch,
    torchSupported,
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
  };
}
