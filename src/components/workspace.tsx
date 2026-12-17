"use client";
/* eslint-disable react-hooks/refs -- The monitor facade contains both UI state and DOM refs; DOM refs are read only by event handlers and effects. */
import Link from "next/link";
import Image from "next/image";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import {
  Activity,
  ArrowDownToLine,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  AudioLines,
  Bell,
  BellRing,
  Camera,
  Check,
  ChevronDown,
  ChevronRight,
  CircleHelp,
  Clock,
  Copy,
  Crosshair,
  Expand,
  Eye,
  Focus,
  History,
  ImagePlus,
  Layers3,
  LockKeyhole,
  Menu,
  Monitor,
  Moon,
  MoreHorizontal,
  MousePointer2,
  Pause,
  Play,
  Plus,
  RefreshCw,
  ScanLine,
  Search,
  Settings2,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  Square,
  Sun,
  Target,
  Trash2,
  Upload,
  Users,
  Video,
  Volume2,
  VolumeX,
  Webhook,
  WifiOff,
  X,
  Zap,
} from "lucide-react";
import {
  categories,
  subjectCategories,
  categoryLabel,
  colors,
  createRuleId,
  defaultRule,
  matchingTracks,
  parseTarget,
  type Point,
  type Rule,
  type Track,
  type TriggerKind,
  type Zone,
} from "@/lib/vision";
import {
  clearLocal,
  defaultSettings,
  deleteEvent,
  events,
  getSubject,
  preferences,
  saveSubject,
  saveWorkspacePreferences,
  storageStats,
  subjects as loadSubjects,
  type InferenceBackend,
  type LocalEvent,
  type Settings,
  type Subject,
} from "@/lib/store";
import { cropBlobToReference, type NormalizedCrop } from "@/lib/images";
import { alarm, browserAlert, stopAlarm, unlockAudio } from "@/lib/alerts";
import { useMonitor } from "./use-monitor";
import SubjectLibrary, {
  FrameCropper,
  SubjectPhoto,
  type LiveFrameSnapshot,
} from "./subjects";

type Tab = "monitor" | "events" | "alerts" | "settings" | "privacy";
type DrawMode = "none" | "include" | "exclude" | "tripwire";

const time = (n: number) =>
  `${String(Math.floor(n / 3600)).padStart(2, "0")}:${String(Math.floor(n / 60) % 60).padStart(2, "0")}:${String(n % 60).padStart(2, "0")}`;

const formatBytes = (bytes: number) =>
  bytes < 1024 * 1024
    ? `${Math.round(bytes / 1024)} KB`
    : `${(bytes / (1024 * 1024)).toFixed(1)} MB`;

function Brand() {
  return (
    <span className="brand">
      <span className="brand-symbol">
        <ScanLine size={22} />
      </span>
      stillwatch<span className="brand-dot">®</span>
    </span>
  );
}

function Toggle({
  checked,
  onChange,
  label,
  description,
  disabled = false,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
  description?: string;
  disabled?: boolean;
}) {
  return (
    <label className={`toggle-row ${disabled ? "disabled" : ""}`}>
      <span>
        <strong>{label}</strong>
        {description && <small>{description}</small>}
      </span>
      <input
        className="switch"
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        disabled={disabled}
      />
    </label>
  );
}

function Modal({
  title,
  children,
  onClose,
  wide = false,
}: {
  title: string;
  children: React.ReactNode;
  onClose: () => void;
  wide?: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const d = dialog.current;
    const previous = document.activeElement as HTMLElement | null;
    d?.showModal();
    return () => {
      d?.close();
      requestAnimationFrame(() => {
        if (previous?.isConnected) previous.focus();
      });
    };
  }, []);
  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      className={`modal ${wide ? "wide" : ""}`}
      onCancel={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <header>
        <h2 id={titleId}>{title}</h2>
        <button
          className="icon-button"
          aria-label="Close dialog"
          onClick={onClose}
        >
          <X size={20} />
        </button>
      </header>
      {children}
    </dialog>
  );
}

export default function Workspace() {
  const [tab, setTab] = useState<Tab>("monitor"),
    [rules, setRules] = useState<Rule[]>([defaultRule]),
    [activeRuleIndex, setActiveRuleIndex] = useState(0),
    [settings, setSettings] = useState<Settings>(defaultSettings),
    [history, setHistory] = useState<LocalEvent[]>([]),
    [loaded, setLoaded] = useState(false),
    [targetOpen, setTargetOpen] = useState(false),
    [editingRuleIndex, setEditingRuleIndex] = useState<number | null>(0),
    [subjectsOpen, setSubjectsOpen] = useState(false),
    [selectedSubject, setSelectedSubject] = useState<Subject | null>(null),
    [help, setHelp] = useState(false),
    [deleteOpen, setDeleteOpen] = useState(false),
    [mobileNav, setMobileNav] = useState(false),
    [toast, setToast] = useState(""),
    [providers, setProviders] = useState<Record<string, boolean>>({}),
    [aiAvailable, setAiAvailable] = useState(false),
    [install, setInstall] = useState<InstallPrompt | null>(null),
    [showAllTracks, setShowAllTracks] = useState(true),
    [drawMode, setDrawMode] = useState<DrawMode>("none"),
    [draftPoints, setDraftPoints] = useState<Point[]>([]),
    [nightMode, setNightMode] = useState(false),
    [clipModal, setClipModal] = useState<LocalEvent | null>(null),
    [captureFrame, setCaptureFrame] = useState<LiveFrameSnapshot | null>(null),
    [savedSubjects, setSavedSubjects] = useState<Subject[]>([]),
    [eventSearch, setEventSearch] = useState(""),
    [eventFilter, setEventFilter] = useState("all"),
    [mediaOnly, setMediaOnly] = useState(false),
    [storage, setStorage] = useState({
      eventBytes: 0,
      budgetBytes: 250 * 1024 * 1024,
    });

  const safeIndex = Math.min(activeRuleIndex, Math.max(0, rules.length - 1));
  const rule = rules[safeIndex] ?? defaultRule;

  const setActiveRule = (updater: (prev: Rule) => Rule) => {
    setRules((prev) =>
      prev.map((r, i) => (i === safeIndex ? updater(r) : r)),
    );
  };

  const refreshHistory = (retention = settings.retention) => {
    void events(retention).then(setHistory);
    void storageStats(retention).then((s) =>
      setStorage({ eventBytes: s.eventBytes, budgetBytes: s.budgetBytes }),
    );
  };

  const m = useMonitor(rules, settings, () => {
    refreshHistory(settings.retention);
  });

  useEffect(() => {
    let canceled = false;
    if (rule.subjectId)
      void getSubject(rule.subjectId).then((s) => {
        if (!canceled) setSelectedSubject(s ?? null);
      });
    else
      void Promise.resolve().then(() => {
        if (!canceled) setSelectedSubject(null);
      });
    return () => {
      canceled = true;
    };
  }, [rule.subjectId, rule.subjectRevision]);

  const chooseSubject = (s: Subject) => {
    setActiveRule((r) => ({
      ...r,
      name: s.name,
      object: s.object,
      subjectId: s.id,
      subjectRevision: Date.now(),
      reference: true,
      color: "any",
      minCount: 1,
      maxCount: 100,
    }));
    setSelectedSubject(s);
    setSubjectsOpen(false);
    setTab("monitor");
    setToast(
      `${s.name} selected. ${m.active ? "Loading reference photos…" : "Start monitoring to track this subject."}`,
    );
  };

  const openCameraSubjectCapture = async () => {
    const [frame, list] = await Promise.all([
      m.captureLiveFrame(),
      loadSubjects(),
    ]);
    if (!frame) {
      setToast("Wait for the live camera image before capturing a subject.");
      return;
    }
    setSavedSubjects(list);
    setCaptureFrame(frame);
  };

  const update = <K extends keyof Settings>(key: K, value: Settings[K]) =>
    setSettings((s) => ({ ...s, [key]: value }));

  useEffect(() => {
    void preferences()
      .then((p) => {
        setRules(p.rules);
        setSettings(p.settings);
        void storageStats(p.settings.retention).then((s) =>
          setStorage({ eventBytes: s.eventBytes, budgetBytes: s.budgetBytes }),
        );
        return events(p.settings.retention);
      })
      .then(setHistory)
      .catch(() =>
        setToast(
          "Local storage is unavailable. Settings will last for this session.",
        ),
      )
      .finally(() => setLoaded(true));
    void fetch("/api/notify")
      .then((r) => r.json())
      .then(setProviders)
      .catch(() => {});
    void fetch("/api/verify")
      .then((r) => r.json())
      .then((d) => setAiAvailable(Boolean(d.configured)))
      .catch(() => {});
    if ("serviceWorker" in navigator)
      void navigator.serviceWorker.register("/sw.js").catch(() => {});
    const prompt = (e: Event) => {
      e.preventDefault();
      setInstall(e as InstallPrompt);
    };
    window.addEventListener("beforeinstallprompt", prompt);
    return () => window.removeEventListener("beforeinstallprompt", prompt);
  }, []);

  useEffect(() => {
    if (loaded)
      void saveWorkspacePreferences(rules, settings).catch(() =>
        setToast("Settings could not be saved."),
      );
  }, [rules, settings, loaded]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(""), 6500);
    return () => clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    if (!loaded) return;
    void events(settings.retention).then(setHistory);
    const t = setInterval(
      () => void events(settings.retention).then(setHistory),
      60000,
    );
    return () => clearInterval(t);
  }, [loaded, settings.retention]);

  const testAlert = async () => {
    try {
      await unlockAudio();
      await alarm(settings);
      if (settings.notifications)
        await browserAlert(
          "Stillwatch · test alert",
          "Your browser alerts are working.",
        );
      setToast(
        settings.sound
          ? "Test sound played. Alert controls are ready."
          : "Sound is muted. The on-screen alert is ready.",
      );
    } catch (e) {
      setToast((e as Error).message);
    }
  };

  const notify = async (value: boolean) => {
    if (!value) {
      update("notifications", false);
      return;
    }
    if (!("Notification" in window)) {
      setToast(
        "System notifications are unavailable. On iOS, install the PWA and check browser support.",
      );
      return;
    }
    try {
      const permission = await Notification.requestPermission();
      update("notifications", permission === "granted");
      if (permission !== "granted")
        setToast(
          "Notifications were not allowed. Enable them in browser site settings.",
        );
    } catch {
      setToast("Notification permission could not be requested.");
    }
  };

  const download = (blob: Blob, name: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  };

  const nav = [
    { id: "monitor" as Tab, label: "Live monitor", icon: ScanLine },
    { id: "events" as Tab, label: "Event history", icon: History },
    { id: "alerts" as Tab, label: "Alert channels", icon: Bell },
    { id: "settings" as Tab, label: "Settings", icon: Settings2 },
  ];

  const visible = useMemo(
    () =>
      matchingTracks(
        m.tracks,
        rule,
        m.dimensions.width,
        m.dimensions.height,
      ),
    [m.tracks, rule, m.dimensions.width, m.dimensions.height],
  );

  const allMatchedIds = useMemo(() => {
    const ids = new Set<number>();
    rules
      .filter((r) => r.enabled !== false)
      .forEach((r) => {
        matchingTracks(
          m.tracks,
          r,
          m.dimensions.width,
          m.dimensions.height,
        ).forEach((t) => ids.add(t.id));
      });
    return ids;
  }, [m.tracks, rules, m.dimensions.width, m.dimensions.height]);

  const filteredHistory = useMemo(() => {
    const q = eventSearch.trim().toLowerCase();
    return history.filter((e) => {
      if (eventFilter !== "all" && e.kind !== eventFilter) return false;
      if (mediaOnly && !e.screenshot && !e.clip) return false;
      if (
        q &&
        !e.name.toLowerCase().includes(q) &&
        !(e.aiSummary ?? "").toLowerCase().includes(q)
      )
        return false;
      return true;
    });
  }, [history, eventSearch, eventFilter, mediaOnly]);

  const handleOverlayClick = (e: React.MouseEvent<SVGSVGElement>) => {
    if (drawMode === "none") return;
    const rect = e.currentTarget.getBoundingClientRect();
    let x = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    if (m.mirrored) x = 1 - x;
    const y = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    const pt = { x, y };
    if (drawMode === "tripwire") {
      if (draftPoints.length === 0) {
        setDraftPoints([pt]);
      } else {
        const a = draftPoints[0];
        const b = pt;
        setActiveRule((r) => ({
          ...r,
          trigger: "tripwire",
          tripwire: {
            id: createRuleId(),
            name: "Tripwire",
            a,
            b,
            direction: "any",
          },
        }));
        setDraftPoints([]);
        setDrawMode("none");
        setToast("Tripwire added and rule trigger set to Tripwire crossing.");
      }
      return;
    }
    setDraftPoints((prev) => [...prev, pt]);
  };

  const commitPolygonZone = () => {
    if (draftPoints.length < 3 || (drawMode !== "include" && drawMode !== "exclude"))
      return;
    const zone: Zone = {
      id: createRuleId(),
      name: drawMode === "include" ? "Watch zone" : "Ignore zone",
      mode: drawMode,
      points: draftPoints,
    };
    setActiveRule((r) => ({
      ...r,
      zones: [...(r.zones ?? []), zone],
    }));
    setDraftPoints([]);
    setDrawMode("none");
    setToast(
      `${zone.name} saved to "${rule.name}".`,
    );
  };

  return (
    <div className="app-shell" data-ready={loaded ? "true" : "false"}>
      <aside className={`sidebar ${mobileNav ? "open" : ""}`}>
        <Link href="/" className="brand-link" aria-label="Stillwatch home">
          <Brand />
        </Link>
        <div className="workspace-picker">
          <span className="workspace-avatar">P</span>
          <span>
            <strong>Personal workspace</strong>
            <small>Local guest session</small>
          </span>
          <LockKeyhole size={14} />
        </div>
        <div className="nav-caption">WORKSPACE</div>
        <nav aria-label="Main navigation">
          {nav.map((n) => (
            <button
              key={n.id}
              className={tab === n.id ? "nav-item selected" : "nav-item"}
              onClick={() => {
                setTab(n.id);
                setMobileNav(false);
              }}
            >
              <n.icon size={19} />
              <span>{n.label}</span>
              {n.id === "events" && history.length > 0 && (
                <span className="nav-count">{history.length}</span>
              )}
              {n.id === "monitor" && <span className="nav-live" />}
            </button>
          ))}
          <button
            className="nav-item"
            onClick={() => {
              setSubjectsOpen(true);
              setMobileNav(false);
            }}
          >
            <Users size={19} />
            <span>Subjects</span>
            <Plus size={14} />
          </button>
        </nav>
        <div className="sidebar-bottom">
          <div className="local-card">
            <span className="local-icon">
              <ShieldCheck size={21} />
            </span>
            <strong>Your camera. Your data.</strong>
            <p>
              Analysis happens on this device.
              <br />
              Peace of mind stays yours.
            </p>
            <button onClick={() => setTab("privacy")}>
              Our privacy promise <ArrowUpRight size={14} />
            </button>
          </div>
          <button
            className={`nav-item ${tab === "privacy" ? "selected" : ""}`}
            onClick={() => setTab("privacy")}
          >
            <LockKeyhole size={18} />
            Privacy & data
          </button>
          <button className="nav-item" onClick={() => setHelp(true)}>
            <CircleHelp size={18} />
            Help & getting started <ArrowUpRight size={14} />
          </button>
          <div className="guest-profile">
            <div className="avatar">G</div>
            <span>
              <strong>Guest workspace</strong>
              <small>No account needed</small>
            </span>
            <span className="guest-tag">LOCAL</span>
          </div>
        </div>
      </aside>
      <div className="main-shell">
        <header className="topbar">
          <div className="breadcrumbs">
            <button
              className="mobile-menu icon-button"
              aria-label="Toggle navigation"
              onClick={() => setMobileNav(!mobileNav)}
            >
              <Menu size={20} />
            </button>
            <span>Workspace</span>
            <ChevronRight size={13} />
            <strong>
              {
                {
                  monitor: "Live monitor",
                  events: "Event history",
                  alerts: "Alert channels",
                  settings: "Settings",
                  privacy: "Privacy & data",
                }[tab]
              }
            </strong>
          </div>
          <div className="topbar-actions">
            <span className="local-badge">
              <span />
              Processing stays local
            </span>
            <button
              className="icon-button"
              aria-label="Getting started"
              onClick={() => setHelp(true)}
            >
              <CircleHelp size={19} />
            </button>
            <div className="avatar small">G</div>
          </div>
        </header>
        <main id="main-content">
          <div className="page-heading">
            <div>
              <div className="eyebrow">A LITTLE MORE PEACE OF MIND</div>
              <h1>
                {
                  {
                    monitor: "Keep an eye on what matters.",
                    events: "The moments that mattered.",
                    alerts: "A heads-up, your way.",
                    settings: "Make yourself at home.",
                    privacy: "Private by design.",
                  }[tab]
                }
              </h1>
              <p>
                {
                  {
                    monitor:
                      "Turn your camera into a thoughtful extra set of eyes.",
                    events:
                      "Your detection history, saved only on this device.",
                    alerts: "Choose what happens when your target is detected.",
                    settings:
                      "Fine-tune your camera, performance, and local storage.",
                    privacy:
                      "Your space should stay your space. Here’s how we protect it.",
                  }[tab]
                }
              </p>
            </div>
            {tab === "monitor" ? (
              <div className="header-subject-actions">
                <button
                  className="button"
                  disabled={!loaded}
                  onClick={() => setSubjectsOpen(true)}
                >
                  <ImagePlus size={16} />
                  Add subject
                </button>
                <button
                  className="button secondary"
                  disabled={!loaded}
                  onClick={() => {
                    setEditingRuleIndex(safeIndex);
                    setTargetOpen(true);
                  }}
                >
                  <Plus size={16} />
                  Create target
                </button>
              </div>
            ) : (
              <button
                className="button secondary"
                onClick={() => setTab("monitor")}
              >
                <ArrowLeft size={16} />
                Back to monitor
              </button>
            )}
          </div>
          {!m.online && (
            <div className="message warning">
              <WifiOff size={17} />
              You’re offline. Local monitoring can continue if the model is
              already loaded. External alerts are unavailable.
            </div>
          )}
          {m.error && (
            <div className="message error" role="alert">
              <CircleHelp size={18} />
              <span>{m.error}</span>
              <button aria-label="Dismiss error" onClick={() => m.setError("")}>
                <X size={16} />
              </button>
            </div>
          )}
          {m.notice && <div className="message warning">{m.notice}</div>}
          {m.alert && (
            <div className="detection-alert" role="alert">
              <BellRing size={24} />
              <div>
                <strong>
                  {m.alert.kind === "exit"
                    ? "Target left the frame"
                    : m.alert.kind === "tripwire"
                      ? "Tripwire crossed"
                      : m.alert.kind === "dwell"
                        ? "Dwell alert"
                        : m.alert.kind === "stationary"
                          ? "Stationary object alert"
                          : m.alert.rule.reference
                            ? "Possible reference match"
                            : "Target detected"}
                </strong>
                <p>
                  {m.alert.name} · {m.alert.count} in view ·{" "}
                  {new Date(m.alert.at).toLocaleTimeString()}
                  {m.alert.aiSummary ? ` — ${m.alert.aiSummary}` : ""}
                </p>
              </div>
              <button
                className="button"
                onClick={() => {
                  stopAlarm();
                  m.setAlert(null);
                }}
              >
                Dismiss
              </button>
            </div>
          )}
          {tab === "monitor" && (
            <>
              <div className="monitor-grid">
                <section className="monitor-column">
                  <div className="camera-card">
                    <div className="card-top">
                      <div className="section-label">
                        <span
                          className={`status-dot ${m.active ? "green" : ""}`}
                        />
                        <strong>
                          {m.active ? "Camera active" : "Camera preview"}
                        </strong>
                        <span className="subtle-tag">
                          {m.active
                            ? settings.armed
                              ? "ARMED · LOCAL"
                              : "DISARMED"
                            : "READY WHEN YOU ARE"}
                        </span>
                        {m.active && m.wakeLockActive && (
                          <span className="subtle-tag">AWAKE</span>
                        )}
                      </div>
                      <div className="card-top-actions">
                        {m.active && (
                          <button
                            className="icon-button"
                            aria-label="Nightstand dim mode"
                            title="Nightstand dim mode"
                            onClick={() => setNightMode(true)}
                          >
                            <Moon size={16} />
                          </button>
                        )}
                        <button
                          className="icon-button"
                          aria-label="Camera settings"
                          onClick={() => setTab("settings")}
                        >
                          <SlidersHorizontal size={17} />
                        </button>
                      </div>
                    </div>
                    <div
                      className={`camera-viewport ${m.active ? "is-active" : ""}`}
                      ref={m.viewport}
                    >
                      <video
                        ref={m.attachVideo}
                        autoPlay
                        muted
                        playsInline
                        aria-label="Live camera preview"
                        style={{
                          transform: m.mirrored ? "scaleX(-1)" : undefined,
                          visibility: m.active ? "visible" : "hidden",
                        }}
                      />
                      {m.active && (
                        <div
                          className="detection-overlay"
                          style={{
                            aspectRatio: `${m.dimensions.width}/${m.dimensions.height}`,
                            width: `min(100cqw, ${(100 * m.dimensions.width) / m.dimensions.height}cqh)`,
                            height: `min(100cqh, ${(100 * m.dimensions.height) / m.dimensions.width}cqw)`,
                            transform: m.mirrored ? "scaleX(-1)" : undefined,
                          }}
                        >
                          {(rule.zones?.length ||
                            rule.tripwire ||
                            drawMode !== "none") && (
                            <svg
                              className={`zone-svg ${drawMode !== "none" ? "drawing" : ""}`}
                              viewBox="0 0 100 100"
                              preserveAspectRatio="none"
                              onClick={handleOverlayClick}
                            >
                              {(rule.zones ?? []).map((z) => (
                                <polygon
                                  key={z.id}
                                  points={z.points
                                    .map((p) => `${p.x * 100},${p.y * 100}`)
                                    .join(" ")}
                                  className={`zone-poly ${z.mode}`}
                                />
                              ))}
                              {rule.tripwire && (
                                <line
                                  x1={rule.tripwire.a.x * 100}
                                  y1={rule.tripwire.a.y * 100}
                                  x2={rule.tripwire.b.x * 100}
                                  y2={rule.tripwire.b.y * 100}
                                  className="tripwire-line"
                                />
                              )}
                              {draftPoints.length > 0 && (
                                <>
                                  <polyline
                                    points={draftPoints
                                      .map((p) => `${p.x * 100},${p.y * 100}`)
                                      .join(" ")}
                                    className="zone-draft"
                                  />
                                  {draftPoints.map((p, i) => (
                                    <circle
                                      key={i}
                                      cx={p.x * 100}
                                      cy={p.y * 100}
                                      r="1.4"
                                      className="zone-point"
                                    />
                                  ))}
                                </>
                              )}
                            </svg>
                          )}
                          {m.tracks
                            .filter(
                              (t) =>
                                !t.missing &&
                                (showAllTracks || allMatchedIds.has(t.id)),
                            )
                            .map((t) => (
                              <DetectionBox
                                key={t.id}
                                track={t}
                                width={m.dimensions.width}
                                height={m.dimensions.height}
                                matched={allMatchedIds.has(t.id)}
                                subjectName={
                                  rule.reference ? rule.name : undefined
                                }
                                mirrored={m.mirrored}
                              />
                            ))}
                        </div>
                      )}
                      {!m.active && (
                        <div className="camera-empty">
                          <div className="viewfinder-art">
                            <div className="art-orbit orbit-one" />
                            <div className="art-orbit orbit-two" />
                            <div className="viewfinder-corners">
                              <Camera size={36} strokeWidth={1.4} />
                            </div>
                            <div className="art-dot dot-one" />
                            <div className="art-dot dot-two" />
                          </div>
                          <span className="private-chip">
                            <LockKeyhole size={11} />
                            PRIVATE BY DEFAULT
                          </span>
                          <h2>
                            A watchful eye.
                            <br />
                            Only when you need it.
                          </h2>
                          <p>
                            Connect your camera to start monitoring.
                            <br />
                            Your video never leaves this device.
                          </p>
                          <button
                            className="button camera-start"
                            onClick={() => void m.start()}
                            disabled={m.loading}
                          >
                            <Camera size={17} />
                            {m.loading ? "Connecting camera…" : "Enable camera"}
                            <ArrowRight size={16} />
                          </button>
                          <small>
                            No sign-up. No recording. Just a little reassurance.
                          </small>
                        </div>
                      )}
                      {m.active && (
                        <>
                          <div className="video-badge">
                            <span className="status-dot green" />
                            {m.paused ? "ANALYSIS PAUSED" : "LIVE"}
                            <span>·</span>
                            {time(m.elapsed)}
                          </div>
                          <div className="video-privacy">
                            <ShieldCheck size={13} />
                            On-device analysis
                          </div>
                          {m.loading && (
                            <div className="model-loading">
                              <span className="spinner" />
                              <strong>{m.model}</strong>
                              <small>
                                Only model files are downloaded. Your video
                                stays here.
                              </small>
                            </div>
                          )}
                          {m.dark && (
                            <div className="low-light">
                              <Sun size={14} />
                              Low light may reduce detection accuracy
                            </div>
                          )}
                        </>
                      )}
                      <div className="viewport-bottom">
                        <span>
                          <span
                            className={`status-dot ${m.active ? "green" : ""}`}
                          />
                          {m.active
                            ? "Camera connected"
                            : "Camera not connected"}
                        </span>
                        <div>
                          {m.active && (
                            <>
                              <button
                                aria-label="Save manual snapshot"
                                title="Save manual snapshot"
                                onClick={() => void m.captureManualSnapshot()}
                              >
                                <Camera size={16} />
                              </button>
                              <button
                                aria-label="Capture subject from camera"
                                title="Save object or person to a subject"
                                onClick={() => void openCameraSubjectCapture()}
                              >
                                <ImagePlus size={16} />
                              </button>
                              <button
                                aria-label={
                                  m.paused
                                    ? "Resume analysis"
                                    : "Pause analysis"
                                }
                                title="Pause / resume analysis"
                                onClick={() => m.setPaused(!m.paused)}
                              >
                                {m.paused ? (
                                  <Play size={16} />
                                ) : (
                                  <Pause size={16} />
                                )}
                              </button>
                              {m.torchSupported && (
                                <button
                                  aria-label="Toggle camera torch"
                                  onClick={() => void m.toggleTorch()}
                                >
                                  <Zap size={16} />
                                </button>
                              )}
                              <button
                                aria-label="Fullscreen camera"
                                onClick={() => {
                                  if (document.fullscreenElement)
                                    void document.exitFullscreen();
                                  else
                                    void m.viewport.current
                                      ?.requestFullscreen()
                                      .catch(() =>
                                        setToast(
                                          "Fullscreen is unavailable in this browser.",
                                        ),
                                      );
                                }}
                              >
                                <Expand size={16} />
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                    <div className="camera-toolbar">
                      <label className="camera-select">
                        <Camera size={16} />
                        <select
                          aria-label="Camera device"
                          value={m.device}
                          onChange={(e) => {
                            m.setDevice(e.target.value);
                            if (m.active) void m.start(e.target.value);
                          }}
                        >
                          <option value="">Default camera</option>
                          {m.devices.map((d, i) => (
                            <option key={d.deviceId} value={d.deviceId}>
                              {d.label || `Camera ${i + 1}`}
                            </option>
                          ))}
                        </select>
                        <ChevronDown size={13} />
                      </label>
                      <div className="toolbar-right">
                        {m.active && (
                          <span className="performance" title="Scene motion">
                            Motion {m.motion}%
                          </span>
                        )}
                        <span className="performance">
                          <Activity size={14} />
                          {m.active && !m.loading
                            ? `${m.fps.toFixed(1)} fps`
                            : "— fps"}
                        </span>
                        <span className="toolbar-divider" />
                        <button
                          className="icon-button"
                          aria-label={
                            settings.sound ? "Mute alerts" : "Unmute alerts"
                          }
                          onClick={() => update("sound", !settings.sound)}
                        >
                          {settings.sound ? (
                            <Volume2 size={18} />
                          ) : (
                            <VolumeX size={18} />
                          )}
                        </button>
                      </div>
                    </div>
                    <div className="calibration-bar">
                      <div className="cal-group">
                        <button
                          className={`cal-chip ${settings.armed ? "active" : ""}`}
                          onClick={() => update("armed", !settings.armed)}
                          title="Arm or disarm alerts while keeping live preview active"
                        >
                          <ShieldAlert size={13} />
                          {settings.armed ? "Armed" : "Disarmed"}
                        </button>
                        <button
                          className={`cal-chip ${showAllTracks ? "active" : ""}`}
                          onClick={() => setShowAllTracks(!showAllTracks)}
                        >
                          <Eye size={13} />
                          {showAllTracks ? "All detections" : "Matches only"}
                        </button>
                      </div>
                      <label className="cal-slider">
                        <span>Confidence {Math.round(rule.confidence * 100)}%</span>
                        <input
                          aria-label="Live confidence threshold"
                          type="range"
                          min="0.3"
                          max="0.95"
                          step="0.05"
                          value={rule.confidence}
                          onChange={(e) =>
                            setActiveRule((r) => ({
                              ...r,
                              confidence: +e.target.value,
                            }))
                          }
                        />
                      </label>
                      {m.active && (
                        <div className="cal-group">
                          <button
                            className={`cal-chip ${drawMode === "include" ? "active" : ""}`}
                            onClick={() => {
                              setDraftPoints([]);
                              setDrawMode(
                                drawMode === "include" ? "none" : "include",
                              );
                            }}
                          >
                            <Crosshair size={13} />
                            Watch zone
                          </button>
                          <button
                            className={`cal-chip ${drawMode === "exclude" ? "active" : ""}`}
                            onClick={() => {
                              setDraftPoints([]);
                              setDrawMode(
                                drawMode === "exclude" ? "none" : "exclude",
                              );
                            }}
                          >
                            Ignore zone
                          </button>
                          <button
                            className={`cal-chip ${drawMode === "tripwire" ? "active" : ""}`}
                            onClick={() => {
                              setDraftPoints([]);
                              setDrawMode(
                                drawMode === "tripwire" ? "none" : "tripwire",
                              );
                            }}
                          >
                            Tripwire
                          </button>
                          <button
                            className="cal-chip"
                            onClick={() => void openCameraSubjectCapture()}
                          >
                            <ImagePlus size={13} />
                            Add subject photo
                          </button>
                          {(rule.zones?.length || rule.tripwire) && (
                            <button
                              className="cal-chip danger-text"
                              onClick={() => {
                                setActiveRule((r) => ({
                                  ...r,
                                  zones: [],
                                  tripwire: undefined,
                                }));
                                setToast("Cleared zones and tripwire for this rule.");
                              }}
                            >
                              Clear shapes
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                    {drawMode !== "none" && m.active && (
                      <div className="draw-banner">
                        <span>
                          {drawMode === "tripwire"
                            ? draftPoints.length === 0
                              ? "Click point A on the camera feed to start your tripwire."
                              : "Click point B to complete your tripwire."
                            : `Click 3+ points on the camera feed to outline a ${drawMode === "include" ? "Watch" : "Ignore"} zone (${draftPoints.length} placed).`}
                        </span>
                        <div>
                          {drawMode !== "tripwire" && draftPoints.length >= 3 && (
                            <button
                              className="button"
                              onClick={commitPolygonZone}
                            >
                              <Check size={14} /> Finish zone
                            </button>
                          )}
                          <button
                            className="button secondary"
                            onClick={() => {
                              setDraftPoints([]);
                              setDrawMode("none");
                            }}
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                  <div className="session-stats">
                    <div>
                      <span className="stat-icon">
                        <Focus size={18} />
                      </span>
                      <span>
                        <small>TARGET STATUS</small>
                        <strong>
                          {!m.active
                            ? "Not monitoring"
                            : m.loading
                              ? "Loading model"
                              : m.paused
                                ? "Analysis paused"
                                : m.phase.toLowerCase().replace("_", " ")}
                        </strong>
                      </span>
                    </div>
                    <div>
                      <span className="stat-icon">
                        <Layers3 size={18} />
                      </span>
                      <span>
                        <small>IN VIEW</small>
                        <strong>
                          {m.active && !m.loading ? visible.length : "—"}
                          <em>matched objects</em>
                        </strong>
                      </span>
                    </div>
                    <div>
                      <span className="stat-icon">
                        <Clock size={18} />
                      </span>
                      <span>
                        <small>SESSION TIME</small>
                        <strong>{time(m.elapsed)}</strong>
                      </span>
                    </div>
                  </div>
                  <section className="recent-card">
                    <div className="card-top">
                      <div className="section-label">
                        <History size={17} />
                        <strong>Recent activity</strong>
                        {history.length > 0 && (
                          <span className="count-pill">{history.length}</span>
                        )}
                      </div>
                      <button
                        className="text-button"
                        onClick={() => setTab("events")}
                      >
                        View all events <ArrowUpRight size={14} />
                      </button>
                    </div>
                    {history.length === 0 ? (
                      <div className="empty-activity">
                        <span>
                          <History size={21} />
                        </span>
                        <div>
                          <strong>A quiet start.</strong>
                          <p>
                            Detection events will appear here when monitoring
                            begins.
                          </p>
                        </div>
                        <span className="empty-line" />
                      </div>
                    ) : (
                      <div className="recent-list">
                        {history.slice(0, 3).map((e) => (
                          <div className="recent-event" key={e.id}>
                            <span className="event-icon">
                              <Target size={16} />
                            </span>
                            <div>
                              <strong>{e.name}</strong>
                              <small>
                                {e.kind} · {e.count} objects
                                {e.aiSummary ? ` · ${e.aiSummary}` : ""}
                              </small>
                            </div>
                            <time>
                              {new Date(e.at).toLocaleTimeString([], {
                                hour: "2-digit",
                                minute: "2-digit",
                              })}
                            </time>
                            <ChevronRight size={15} />
                          </div>
                        ))}
                      </div>
                    )}
                  </section>
                </section>
                <aside className="right-column">
                  <section className="target-card panel">
                    <div className="card-top">
                      <div className="section-label">
                        <Target size={17} />
                        <strong>Monitoring target</strong>
                      </div>
                      <div className="rule-header-actions">
                        <span className="count-pill">
                          {String(safeIndex + 1).padStart(2, "0")}/
                          {String(rules.length).padStart(2, "0")}
                        </span>
                        <button
                          className="icon-button"
                          aria-label="Add another monitoring rule"
                          title="Add another rule"
                          onClick={() => {
                            const nextRule: Rule = {
                              ...defaultRule,
                              id: createRuleId(),
                              name: `Rule ${rules.length + 1}`,
                            };
                            setRules((prev) => [...prev, nextRule]);
                            setActiveRuleIndex(rules.length);
                            setEditingRuleIndex(rules.length);
                            setTargetOpen(true);
                          }}
                        >
                          <Plus size={15} />
                        </button>
                      </div>
                    </div>
                    {rules.length > 1 && (
                      <div className="rule-list-bar" aria-label="Configured rules">
                        {rules.map((r, i) => {
                          const key = r.id ?? `rule-${i}`;
                          const rp = m.rulePhases[key];
                          return (
                            <div
                              key={key}
                              className={`rule-tab ${i === safeIndex ? "active" : ""} ${r.enabled === false ? "muted-rule" : ""}`}
                            >
                              <button
                                className="rule-tab-select"
                                onClick={() => setActiveRuleIndex(i)}
                              >
                                <span
                                  className={`status-dot ${r.enabled !== false && m.active ? "green" : ""}`}
                                />
                                <span>{r.name}</span>
                                {m.active && rp && (
                                  <small>{rp.toLowerCase()}</small>
                                )}
                              </button>
                              <input
                                type="checkbox"
                                className="switch"
                                aria-label={`Enable rule ${r.name}`}
                                checked={r.enabled !== false}
                                onChange={(e) =>
                                  setRules((prev) =>
                                    prev.map((item, idx) =>
                                      idx === i
                                        ? { ...item, enabled: e.target.checked }
                                        : item,
                                    ),
                                  )
                                }
                              />
                              <button
                                className="icon-button danger-text"
                                aria-label={`Delete rule ${r.name}`}
                                onClick={() => {
                                  setRules((prev) =>
                                    prev.filter((_, idx) => idx !== i),
                                  );
                                  setActiveRuleIndex(0);
                                }}
                              >
                                <Trash2 size={13} />
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    )}
                    <div className="target-body">
                      <div className="target-heading">
                        <span className="target-icon subject-target-photo">
                          {selectedSubject ? (
                            <SubjectPhoto
                              blob={selectedSubject.photos[0]}
                              name={selectedSubject.name}
                            />
                          ) : (
                            <Users size={23} />
                          )}
                        </span>
                        <span>
                          <small>ACTIVE RULE</small>
                          <h3>{rule.name}</h3>
                        </span>
                        <button
                          className="icon-button"
                          aria-label="Edit monitoring target"
                          onClick={() => {
                            setEditingRuleIndex(safeIndex);
                            setTargetOpen(true);
                          }}
                        >
                          <MoreHorizontal size={19} />
                        </button>
                      </div>
                      <div className="target-tags">
                        {rule.subjectId && <span>Named subject</span>}
                        <span>{rule.object}</span>
                        {rule.color !== "any" && <span>{rule.color}</span>}
                        <span>{rule.minCount}+ in frame</span>
                        {rule.reference && <span>Reference match</span>}
                        {(rule.zones?.length ?? 0) > 0 && (
                          <span>{rule.zones!.length} zone(s)</span>
                        )}
                        {rule.tripwire && <span>Tripwire</span>}
                        {rule.schedule?.enabled && <span>Scheduled</span>}
                        {(rule.smartVerify || settings.smartVerify) && (
                          <span>AI verify</span>
                        )}
                      </div>
                      <p className="target-description">
                        {rule.subjectId
                          ? `Watch for a possible visual match to ${rule.name}. ${selectedSubject?.photos.length ?? 0} saved reference photos.`
                          : rule.trigger === "exit"
                            ? "Alert when the target leaves the frame."
                            : rule.trigger === "return"
                              ? "Alert when the target reappears after leaving."
                              : rule.trigger === "dwell"
                                ? `Alert when a ${rule.object} lingers for ${rule.duration}s or more.`
                                : rule.trigger === "stationary"
                                  ? `Alert when a ${rule.object} stays stationary for ${rule.duration}s.`
                                  : rule.trigger === "tripwire"
                                    ? "Alert when a matching target crosses your tripwire."
                                    : `Alert when ${rule.minCount === 1 ? "a" : rule.minCount} ${rule.color === "any" ? "" : rule.color + " "}${rule.object}${rule.minCount > 1 ? "s are" : " is"} visible in the camera.`}
                      </p>
                      <button
                        className="text-button subject-switch"
                        onClick={() => setSubjectsOpen(true)}
                      >
                        <ImagePlus size={14} />
                        {rule.subjectId
                          ? "Change subject"
                          : "Upload & name a subject"}
                        <ArrowRight size={13} />
                      </button>
                      <div className="rule-details">
                        <div>
                          <span>Minimum confidence</span>
                          <strong>{Math.round(rule.confidence * 100)}%</strong>
                        </div>
                        <div>
                          <span>Alert cooldown</span>
                          <strong>{rule.cooldown} seconds</strong>
                        </div>
                        <div>
                          <span>Confirmation window</span>
                          <strong>{rule.duration}s · 2+ frames</strong>
                        </div>
                      </div>
                      <div className="rule-action-row">
                        <button
                          className="button full secondary"
                          onClick={() => {
                            setEditingRuleIndex(safeIndex);
                            setTargetOpen(true);
                          }}
                        >
                          <SlidersHorizontal size={14} />
                          Edit target & rules
                        </button>
                        <button
                          className="icon-button"
                          aria-label="Duplicate rule"
                          title="Duplicate rule"
                          onClick={() => {
                            const copy: Rule = {
                              ...rule,
                              id: createRuleId(),
                              name: `${rule.name} (copy)`.slice(0, 100),
                            };
                            setRules((prev) => [...prev, copy]);
                            setActiveRuleIndex(rules.length);
                            setToast(`Duplicated "${rule.name}".`);
                          }}
                        >
                          <Copy size={15} />
                        </button>
                      </div>
                    </div>
                  </section>
                  <section className="panel quick-alerts">
                    <div className="card-top">
                      <div className="section-label">
                        <Bell size={17} />
                        <strong>When detected</strong>
                      </div>
                      <button
                        className="icon-button"
                        aria-label="Configure alert channels"
                        onClick={() => setTab("alerts")}
                      >
                        <Settings2 size={16} />
                      </button>
                    </div>
                    <div className="alert-options">
                      <Toggle
                        label="Play an alert sound"
                        description="A gentle heads-up on this device"
                        checked={settings.sound}
                        onChange={(v) => update("sound", v)}
                      />
                      <Toggle
                        label="Browser notification"
                        description="Requires your permission"
                        checked={settings.notifications}
                        onChange={(v) => void notify(v)}
                      />
                      <Toggle
                        label="Save a screenshot"
                        description="Saved locally, only on detection"
                        checked={settings.screenshots}
                        onChange={(v) => update("screenshots", v)}
                      />
                    </div>
                    <button
                      className="test-alert"
                      onClick={() => void testAlert()}
                    >
                      <Volume2 size={15} />
                      Test alert
                      <Play size={12} />
                    </button>
                  </section>
                  <div className="privacy-note">
                    <ShieldCheck size={19} />
                    <div>
                      <strong>
                        {settings.clips || settings.screenshots
                          ? "Only the evidence you choose. Always local."
                          : "Nothing recorded. Nothing uploaded."}
                      </strong>
                      <p>
                        {settings.clips
                          ? "Clips use a rolling pre-roll buffer. Only triggered clips are saved locally."
                          : settings.screenshots
                            ? "Only detection screenshots are saved locally. Your normal feed is never recorded."
                            : "Your live feed is processed on this device. Evidence capture is off by default."}
                      </p>
                    </div>
                  </div>
                  <button
                    className={`button monitor-action ${m.active ? "stop-action" : ""}`}
                    onClick={() => (m.active ? m.stop() : void m.start())}
                    disabled={m.loading && !m.active}
                  >
                    {m.active ? (
                      <Square size={16} />
                    ) : (
                      <Play size={17} fill="currentColor" />
                    )}
                    {m.active ? "Stop monitoring" : "Start monitoring"}
                  </button>
                  <p className="monitor-hint">
                    <Monitor size={12} />
                    Keep this page open while monitoring.
                  </p>
                </aside>
              </div>
              <div className="bottom-note">
                <ShieldCheck size={15} />
                <span>Built for awareness. Designed for privacy.</span>
                <span className="bottom-dot">·</span>
                <span>Guest mode · stored on this device</span>
                <button onClick={() => setHelp(true)}>
                  How it works <ArrowUpRight size={13} />
                </button>
              </div>
            </>
          )}
          {tab === "events" && (
            <section className="panel history-panel">
              <div className="card-top">
                <strong>
                  Local event history{" "}
                  <span className="count-pill">{history.length}</span>
                </strong>
                <span className="muted">
                  {formatBytes(storage.eventBytes)} /{" "}
                  {formatBytes(storage.budgetBytes)} · {settings.retention} days
                  · max 200 events
                </span>
                <button
                  className="text-button danger-text"
                  onClick={() => setDeleteOpen(true)}
                >
                  <Trash2 size={14} />
                  Delete all local data
                </button>
              </div>
              {history.length > 0 && (
                <div className="history-filters">
                  <label className="search-field">
                    <Search size={15} />
                    <input
                      aria-label="Filter events"
                      value={eventSearch}
                      onChange={(e) => setEventSearch(e.target.value)}
                      placeholder="Search rule name or AI summary…"
                    />
                  </label>
                  <select
                    aria-label="Filter by trigger type"
                    value={eventFilter}
                    onChange={(e) => setEventFilter(e.target.value)}
                  >
                    <option value="all">All event types</option>
                    <option value="entry">Entry</option>
                    <option value="exit">Exit</option>
                    <option value="return">Return</option>
                    <option value="dwell">Dwell</option>
                    <option value="tripwire">Tripwire</option>
                    <option value="stationary">Stationary</option>
                    <option value="manual">Manual snapshot</option>
                  </select>
                  <label className="filter-check">
                    <input
                      type="checkbox"
                      checked={mediaOnly}
                      onChange={(e) => setMediaOnly(e.target.checked)}
                    />
                    <span>With media only</span>
                  </label>
                </div>
              )}
              {history.length === 0 ? (
                <div className="large-empty">
                  <History size={38} strokeWidth={1} />
                  <h2>Nothing to report yet.</h2>
                  <p>
                    Start monitoring to capture meaningful moments.
                    <br />
                    Evidence is only saved when you enable it.
                  </p>
                  <button className="button" onClick={() => setTab("monitor")}>
                    Go to live monitor <ArrowRight size={16} />
                  </button>
                </div>
              ) : filteredHistory.length === 0 ? (
                <div className="large-empty">
                  <h2>No matching events</h2>
                  <p>Adjust your search or filter criteria.</p>
                </div>
              ) : (
                <div className="event-grid">
                  {filteredHistory.map((e) => (
                    <article className="event-card" key={e.id}>
                      {e.screenshot ? (
                        <BlobMedia blob={e.screenshot} />
                      ) : (
                        <div className="event-no-image">
                          <Target size={28} />
                          <span>Metadata only · no image saved</span>
                        </div>
                      )}
                      <div className="event-info">
                        <small>{new Date(e.at).toLocaleString()}</small>
                        <h3>{e.name}</h3>
                        <p>
                          {e.kind} · {e.count} visible ·{" "}
                          {e.confidence
                            ? `${Math.round(e.confidence * 100)}% confidence`
                            : "Target absent"}
                        </p>
                        {e.aiSummary && (
                          <p className={`ai-verdict ${e.aiVerdict ?? "confirmed"}`}>
                            <Sparkles size={12} />{" "}
                            <strong>AI ({e.aiVerdict}):</strong> {e.aiSummary}
                          </p>
                        )}
                        <p className="delivery-status">
                          {Object.entries(e.deliveries ?? {})
                            .map(([k, v]) => `${k}: ${v}`)
                            .join(" · ")}
                        </p>
                        <div className="event-actions">
                          {e.clip && (
                            <button onClick={() => setClipModal(e)}>
                              <Play size={14} />
                              Watch clip
                            </button>
                          )}
                          {e.screenshot && (
                            <button
                              onClick={() =>
                                download(
                                  e.screenshot!,
                                  `stillwatch-${e.at}.jpg`,
                                )
                              }
                            >
                              <ArrowDownToLine size={14} />
                              Image
                            </button>
                          )}
                          {e.clip && (
                            <button
                              onClick={() =>
                                download(
                                  e.clip!,
                                  `stillwatch-${e.at}.${e.clip!.type.includes("mp4") ? "mp4" : "webm"}`,
                                )
                              }
                            >
                              <Video size={14} />
                              Download clip
                            </button>
                          )}
                          <button
                            onClick={() =>
                              download(
                                new Blob(
                                  [
                                    JSON.stringify(
                                      {
                                        ...e,
                                        screenshot: undefined,
                                        clip: undefined,
                                      },
                                      null,
                                      2,
                                    ),
                                  ],
                                  { type: "application/json" },
                                ),
                                `stillwatch-${e.at}.json`,
                              )
                            }
                          >
                            Metadata
                          </button>
                          <button
                            className="icon-button danger-text"
                            aria-label={`Delete event ${e.name}`}
                            onClick={() =>
                              void deleteEvent(e.id).then(() =>
                                refreshHistory(settings.retention),
                              )
                            }
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>
          )}
          {tab === "alerts" && (
            <div className="settings-grid">
              <section className="panel settings-panel">
                <h2>
                  <AudioLines size={20} />
                  On this device
                </h2>
                <Toggle
                  label="Alert sound"
                  description="Audio is unlocked when you start monitoring or test it."
                  checked={settings.sound}
                  onChange={(v) => update("sound", v)}
                />
                <label className="field">
                  Sound
                  <select
                    value={settings.tone}
                    onChange={(e) =>
                      update("tone", e.target.value as Settings["tone"])
                    }
                  >
                    <option value="bell">Soft bell</option>
                    <option value="chime">Three-note chime</option>
                    <option value="pulse">Pulse</option>
                    <option value="siren">Burglar siren (wailing)</option>
                    <option value="klaxon">Security klaxon (loud horn)</option>
                    <option value="intruder">
                      Thief caught! (Siren + spoken alert)
                    </option>
                  </select>
                </label>
                <label className="field">
                  Volume · {Math.round(settings.volume * 100)}%
                  <input
                    type="range"
                    min="0"
                    max="1"
                    step=".05"
                    value={settings.volume}
                    onChange={(e) => update("volume", +e.target.value)}
                  />
                </label>
                <Toggle
                  label="Browser notifications"
                  description="Active-page notifications where the browser permits. Not a background monitoring service."
                  checked={settings.notifications}
                  onChange={(v) => void notify(v)}
                />
                <Toggle
                  label="AI event verification (Gemini)"
                  description={
                    aiAvailable
                      ? "Sends only the single triggered snapshot to verify false alarms and write a concise summary."
                      : "Server Gemini capability not configured."
                  }
                  checked={settings.smartVerify}
                  disabled={!aiAvailable}
                  onChange={(v) => update("smartVerify", v)}
                />
                <div className="button-row">
                  <button
                    className="button secondary"
                    onClick={() => void testAlert()}
                  >
                    <Volume2 size={16} />
                    Test on-device alert
                  </button>
                  <button
                    className="button secondary"
                    onClick={() => stopAlarm()}
                  >
                    <VolumeX size={16} />
                    Stop sound
                  </button>
                </div>
                <div className="inline-note">
                  On-screen alerts are always enabled while this page is open.
                </div>
              </section>
              <section className="panel settings-panel">
                <h2>
                  <BellRing size={20} />
                  Connected channels
                </h2>
                <p>
                  Server-side providers send detection metadata only.
                  Destinations are configured by the operator, never inferred
                  from your account.
                </p>
                {(["email", "sms", "whatsapp"] as const).map((c) => (
                  <div className="provider-row" key={c}>
                    <Toggle
                      label={
                        {
                          email: "Email · Resend",
                          sms: "SMS · Twilio",
                          whatsapp: "WhatsApp · Twilio official API",
                        }[c]
                      }
                      description={
                        providers[c]
                          ? "Configured by this deployment"
                          : "Not configured · server credentials required"
                      }
                      checked={settings[c]}
                      disabled={!providers[c]}
                      onChange={(v) => update(c, v)}
                    />
                    {providers[c] && (
                      <button
                        className="text-button"
                        onClick={async () => {
                          try {
                            const r = await fetch("/api/notify", {
                              method: "POST",
                              headers: { "Content-Type": "application/json" },
                              body: JSON.stringify({
                                id: crypto.randomUUID(),
                                name: "Test alert",
                                count: 0,
                                channels: [c],
                              }),
                            });
                            const d = await r.json();
                            setToast(
                              r.ok
                                ? `${c}: ${d.statuses[c]}`
                                : (d.error ?? "Provider test failed"),
                            );
                          } catch {
                            setToast(
                              "Provider test failed. Check the connection.",
                            );
                          }
                        }}
                      >
                        Test {c}
                      </button>
                    )}
                  </div>
                ))}
                <div className="provider-row">
                  <Toggle
                    label="Phone push & webhook (ntfy / Discord / Slack / JSON)"
                    description={
                      providers.webhook
                        ? "Server webhook configured"
                        : "Get instant phone alerts with the free ntfy app, or paste any HTTPS Discord/Slack webhook URL."
                    }
                    checked={settings.webhook}
                    disabled={!providers.webhook && !settings.webhookUrl.trim()}
                    onChange={(v) => update("webhook", v)}
                  />
                  <label className="field">
                    Phone push (ntfy.sh) or HTTPS Webhook URL
                    <input
                      type="url"
                      value={settings.webhookUrl}
                      onChange={(e) => update("webhookUrl", e.target.value)}
                      placeholder="https://ntfy.sh/stillwatch-myroom-9482"
                    />
                  </label>
                  <div className="button-row" style={{ marginTop: 6 }}>
                    <button
                      type="button"
                      className="text-button"
                      onClick={() => {
                        const slug = `stillwatch-${crypto.randomUUID().slice(0, 8)}`;
                        const url = `https://ntfy.sh/${slug}`;
                        setSettings((s) => ({
                          ...s,
                          webhookUrl: url,
                          webhook: true,
                        }));
                        setToast(
                          `Topic ready: subscribe to "${slug}" in the ntfy phone app, then click Test webhook.`,
                        );
                      }}
                    >
                      <Smartphone size={13} /> Generate ntfy phone topic
                    </button>
                    {(providers.webhook || settings.webhookUrl.trim()) && (
                      <button
                        type="button"
                        className="text-button"
                        onClick={async () => {
                          try {
                            const r = await fetch("/api/notify", {
                              method: "POST",
                              headers: { "Content-Type": "application/json" },
                              body: JSON.stringify({
                                id: crypto.randomUUID(),
                                name: "Test webhook",
                                count: 1,
                                channels: ["webhook"],
                                webhookUrl:
                                  settings.webhookUrl.trim() || undefined,
                              }),
                            });
                            const d = await r.json();
                            setToast(
                              r.ok
                                ? `webhook: ${d.statuses.webhook}`
                                : (d.error ?? "Webhook test failed"),
                            );
                          } catch {
                            setToast("Webhook test failed. Check the URL.");
                          }
                        }}
                      >
                        <Webhook size={13} /> Test webhook
                      </button>
                    )}
                  </div>
                  <div className="inline-note">
                    Phone tip: Install the free <strong>ntfy</strong> app
                    (iPhone/Android), subscribe to your private topic name (e.g.{" "}
                    <code>stillwatch-home-xxxx</code>), and click{" "}
                    <strong>Test webhook</strong>.
                  </div>
                </div>
                <a className="text-button" href="/guide#providers">
                  Provider setup instructions <ArrowUpRight size={14} />
                </a>
                <div className="inline-note">
                  Provider acceptance is shown as “accepted,” not “delivered.”
                  Carrier delivery is outside this app’s confirmation scope.
                </div>
              </section>
            </div>
          )}
          {tab === "settings" && (
            <div className="settings-grid">
              <section className="panel settings-panel">
                <h2>
                  <Camera size={20} />
                  Camera & performance
                </h2>
                <Toggle
                  label="Mirror camera preview"
                  description="Useful for front-facing cameras. Detection coordinates follow the preview."
                  checked={m.mirrored}
                  onChange={m.setMirrored}
                />
                <Toggle
                  label="Keep screen awake while monitoring"
                  description="Uses the Screen Wake Lock API so phones and laptops don’t sleep mid-watch."
                  checked={settings.wakeLock}
                  onChange={(v) => update("wakeLock", v)}
                />
                <Toggle
                  label="Motion-gated inference"
                  description="Skip redundant neural-net passes when the scene is completely still."
                  checked={settings.motionGate}
                  onChange={(v) => update("motionGate", v)}
                />
                <Toggle
                  label="Low-power mode"
                  description="480 px analysis at up to 2 frames per second."
                  checked={settings.lowPower}
                  onChange={(v) => update("lowPower", v)}
                />
                <label className="field">
                  Inference acceleration backend (takes effect next camera start)
                  <select
                    value={settings.backend}
                    onChange={(e) =>
                      update("backend", e.target.value as InferenceBackend)
                    }
                  >
                    <option value="auto">Auto (WebGL GPU → WASM → CPU)</option>
                    <option value="webgl">WebGL (GPU accelerated)</option>
                    <option value="wasm">WASM (CPU vectorized)</option>
                    <option value="cpu">CPU compatibility fallback</option>
                  </select>
                </label>
                <label className="field">
                  Processing rate · {settings.fps} fps maximum
                  <input
                    type="range"
                    min="1"
                    max="10"
                    value={settings.fps}
                    disabled={settings.lowPower}
                    onChange={(e) => update("fps", +e.target.value)}
                  />
                </label>
                <div className="system-info">
                  <span>Inference</span>
                  <strong>{m.model}</strong>
                  <span>Last frame</span>
                  <strong>
                    {m.latency ? `${Math.round(m.latency)} ms` : "Not measured"}
                  </strong>
                  <span>Adaptive resolution</span>
                  <strong>
                    {m.latency > 800 || settings.lowPower ? "480 px" : "640 px"}
                  </strong>
                </div>
                <p className="inline-note">
                  Slow devices reduce resolution automatically. Background tabs
                  pause analysis. Keep this page visible; mobile operating
                  systems may suspend the camera.
                </p>
                {install ? (
                  <button
                    className="button secondary"
                    onClick={async () => {
                      await install.prompt();
                      setInstall(null);
                    }}
                  >
                    <Smartphone size={16} />
                    Install Stillwatch
                  </button>
                ) : (
                  <a className="text-button" href="/guide#browsers">
                    Browser & installation guidance <ArrowUpRight size={14} />
                  </a>
                )}
              </section>
              <section className="panel settings-panel">
                <h2>
                  <ImagePlus size={20} />
                  Evidence & local data
                </h2>
                <Toggle
                  label="Detection screenshots"
                  description="Save one JPEG only when a rule triggers."
                  checked={settings.screenshots}
                  onChange={(v) => update("screenshots", v)}
                />
                <Toggle
                  label="Annotate saved screenshots"
                  description="Draw bounding boxes, zones, and timestamp onto captured evidence images."
                  checked={settings.annotatedScreenshots}
                  onChange={(v) => update("annotatedScreenshots", v)}
                />
                <Toggle
                  label="Event clips"
                  description="Opt in to a rolling video-only memory buffer. Only triggered clips are stored."
                  checked={settings.clips}
                  onChange={(v) => update("clips", v)}
                />
                <label className="field">
                  Post-detection clip length
                  <select
                    value={settings.clipSeconds}
                    onChange={(e) => update("clipSeconds", +e.target.value)}
                  >
                    <option value="3">3 seconds</option>
                    <option value="5">5 seconds</option>
                    <option value="10">10 seconds</option>
                  </select>
                </label>
                <p className="inline-note">
                  WebM clips maintain a seamless ~4 second pre-roll buffer.
                  Stopping monitoring cancels an unfinished clip. No microphone
                  audio is captured.
                </p>
                <label className="field">
                  Retention
                  <select
                    value={settings.retention}
                    onChange={(e) => update("retention", +e.target.value)}
                  >
                    {[1, 3, 7, 30].map((n) => (
                      <option key={n} value={n}>
                        {n} day{n === 1 ? "" : "s"}
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  className="button danger-button"
                  onClick={() => setDeleteOpen(true)}
                >
                  <Trash2 size={15} />
                  Delete all local data
                </button>
                <small className="muted">
                  Deletes settings, events, evidence, saved subjects and
                  reference data. Camera permissions are managed by your
                  browser.
                </small>
              </section>
            </div>
          )}
          {tab === "privacy" && (
            <div className="privacy-content">
              <div className="privacy-hero">
                <ShieldCheck size={40} strokeWidth={1.2} />
                <h2>
                  An extra set of eyes.
                  <br />
                  Without an extra pair watching.
                </h2>
                <p>
                  Stillwatch analyzes sampled frames inside your browser. Your
                  normal camera feed is never uploaded or saved. There is no
                  account, ad tracking, or identity database.
                </p>
              </div>
              <div className="privacy-cards">
                <article>
                  <LockKeyhole size={24} />
                  <h3>On your device</h3>
                  <p>
                    Detection, tracking, color analysis and reference
                    comparisons run locally. Model files are downloaded from
                    TensorFlow’s hosting services; they do not receive your
                    video.
                  </p>
                </article>
                <article>
                  <ImagePlus size={24} />
                  <h3>Evidence is your choice</h3>
                  <p>
                    Screenshots and clips start disabled. Enabled evidence stays
                    in this browser’s IndexedDB, is capped at 200 events and
                    250 MB, and expires on the next open or retention check.
                  </p>
                </article>
                <article>
                  <Eye size={24} />
                  <h3>Similarity, not identity</h3>
                  <p>
                    Saved subjects keep their reference photos in this browser
                    until you delete them. References provide probabilistic
                    visual appearance matches. This is not a verified identity
                    or a reliable facial recognition service.
                  </p>
                </article>
              </div>
              <div className="panel settings-panel">
                <h2>You are in control</h2>
                <p>
                  Anyone with access to this browser profile may access local
                  evidence. Use references and cameras only where you have
                  permission. Stillwatch does not infer sensitive traits and
                  must not be used for covert surveillance. An active camera
                  always has a visible indicator.
                </p>
                <p>
                  If you opt in to AI Event Verification, only a single
                  triggered snapshot is sent to the server for verification and
                  a scene summary—never continuous video.
                </p>
                <div className="button-row">
                  <button
                    className="button danger-button"
                    onClick={() => setDeleteOpen(true)}
                  >
                    <Trash2 size={15} />
                    Delete all local data
                  </button>
                  <a href="/legal" className="text-button">
                    Privacy & terms templates <ArrowUpRight size={14} />
                  </a>
                </div>
              </div>
            </div>
          )}
        </main>
        <footer>
          <Brand />
          <span>Mindful monitoring. Made for your everyday.</span>
          <a href="/guide">
            Documentation <ArrowUpRight size={12} />
          </a>
        </footer>
      </div>

      {nightMode && m.active && (
        <div
          className="nightstand-overlay"
          role="button"
          tabIndex={0}
          aria-label="Exit nightstand dim mode"
          onClick={() => setNightMode(false)}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") setNightMode(false);
          }}
        >
          <div className="nightstand-clock">
            {new Date().toLocaleTimeString([], {
              hour: "2-digit",
              minute: "2-digit",
            })}
          </div>
          <p>
            <span className="status-dot green" /> Stillwatch active ·{" "}
            {rules.filter((r) => r.enabled !== false).length} rule(s) ·{" "}
            {m.phase.toLowerCase()}
          </p>
          <small>Tap anywhere or press Enter to wake screen</small>
        </div>
      )}

      {clipModal?.clip && (
        <ClipPreviewModal
          event={clipModal}
          onClose={() => setClipModal(null)}
        />
      )}

      {targetOpen && (
        <TargetDialog
          rule={
            rules[editingRuleIndex ?? safeIndex] ?? rule
          }
          aiAvailable={aiAvailable}
          onSave={(r) => {
            const idx = editingRuleIndex ?? safeIndex;
            setRules((prev) =>
              prev.map((item, i) => (i === idx ? r : item)),
            );
            setActiveRuleIndex(idx);
            setTargetOpen(false);
          }}
          onClose={() => setTargetOpen(false)}
          monitor={m}
          onSubjects={() => {
            setTargetOpen(false);
            setSubjectsOpen(true);
          }}
        />
      )}
      {subjectsOpen && (
        <Modal
          title="Your subjects"
          onClose={() => setSubjectsOpen(false)}
          wide
        >
          <SubjectLibrary
            selectedId={rule.subjectId}
            onSelect={chooseSubject}
            liveActive={m.active}
            liveDeviceId={m.device}
            captureLiveFrame={m.captureLiveFrame}
            getLiveStream={m.getLiveStream}
            onDelete={(id) => {
              const affected = rules.some((r) => r.subjectId === id);
              if (affected) {
                m.stop();
                m.clearReferences();
                setRules((prev) =>
                  prev.map((r) =>
                    r.subjectId === id ? { ...defaultRule, id: r.id } : r,
                  ),
                );
                setSelectedSubject(null);
                setToast(
                  "Subject and its saved reference photos deleted. Monitoring stopped.",
                );
              }
            }}
            onChanged={() => {
              if (rule.subjectId)
                void getSubject(rule.subjectId).then((s) => {
                  if (s) {
                    setRules((prev) =>
                      prev.map((r) =>
                        r.subjectId === s.id
                          ? {
                              ...r,
                              name: s.name,
                              object: s.object,
                              subjectRevision: Date.now(),
                            }
                          : r,
                      ),
                    );
                  }
                });
            }}
          />
        </Modal>
      )}
      {help && (
        <Modal
          title="A little guidance to get started"
          onClose={() => setHelp(false)}
        >
          <div className="modal-body tutorial">
            <div className="eyebrow">YOUR FIRST MONITOR · ABOUT A MINUTE</div>
            {[
              {
                icon: Camera,
                title: "1. Connect your camera",
                text: "Allow browser access. You’ll always see a visible live indicator. No account is needed.",
              },
              {
                icon: Target,
                title: "2. Choose what matters",
                text: "Run multiple rules at once, outline Watch/Ignore zones or tripwires, or save named subjects.",
              },
              {
                icon: Bell,
                title: "3. Make it your kind of alert",
                text: "Test your sound. Optionally enable notifications, rolling clips, webhooks, or AI verification.",
              },
              {
                icon: Monitor,
                title: "4. Keep this page visible",
                text: "Screen Wake Lock keeps your device awake while monitoring. Use Nightstand dim mode to save screen power.",
              },
            ].map((s) => (
              <div className="tutorial-step" key={s.title}>
                <span>
                  <s.icon size={21} />
                </span>
                <div>
                  <h3>{s.title}</h3>
                  <p>{s.text}</p>
                </div>
              </div>
            ))}
            <a href="/guide" className="text-button">
              Full setup & compatibility guide <ArrowUpRight size={14} />
            </a>
            <button className="button full" onClick={() => setHelp(false)}>
              Got it. Let’s get started <ArrowRight size={16} />
            </button>
          </div>
        </Modal>
      )}
      {deleteOpen && (
        <Modal
          title="Delete all local data?"
          onClose={() => setDeleteOpen(false)}
        >
          <div className="modal-body">
            <p>
              This permanently deletes all events, screenshots, clips, saved
              settings, saved subjects and reference photos on this browser.
              Monitoring will stop.
            </p>
            <div className="button-row">
              <button
                className="button secondary"
                onClick={() => setDeleteOpen(false)}
              >
                Cancel
              </button>
              <button
                className="button danger-button"
                onClick={async () => {
                  m.stop();
                  await clearLocal();
                  setHistory([]);
                  setStorage({
                    eventBytes: 0,
                    budgetBytes: 250 * 1024 * 1024,
                  });
                  setSettings(defaultSettings);
                  setRules([defaultRule]);
                  setActiveRuleIndex(0);
                  setDeleteOpen(false);
                  setToast("All local data deleted.");
                }}
              >
                <Trash2 size={15} />
                Delete everything
              </button>
            </div>
          </div>
        </Modal>
      )}
      {captureFrame && (
        <CaptureSubjectModal
          initialFrame={captureFrame}
          existingSubjects={savedSubjects}
          activeSubjectId={rule.subjectId}
          onRefreshFrame={m.captureLiveFrame}
          onSaved={(saved, useNow) => {
            setCaptureFrame(null);
            setRules((prev) =>
              prev.map((r, idx) => {
                if (useNow && idx === safeIndex) {
                  return {
                    ...r,
                    name: saved.name,
                    object: saved.object,
                    subjectId: saved.id,
                    subjectRevision: Date.now(),
                    reference: true,
                    color: "any",
                    minCount: 1,
                    maxCount: 100,
                  };
                }
                if (r.subjectId === saved.id) {
                  return {
                    ...r,
                    name: saved.name,
                    object: saved.object,
                    subjectRevision: Date.now(),
                  };
                }
                return r;
              }),
            );
            if (useNow || rule.subjectId === saved.id) {
              setSelectedSubject(saved);
            }
            setToast(
              `Saved live camera photo to "${saved.name}" (${saved.photos.length}/5).`,
            );
          }}
          onClose={() => setCaptureFrame(null)}
        />
      )}
      {toast && (
        <div className="toast" role="status">
          <CircleHelp size={17} />
          <span>{toast}</span>
          <button aria-label="Dismiss message" onClick={() => setToast("")}>
            <X size={15} />
          </button>
        </div>
      )}
    </div>
  );
}

type InstallPrompt = Event & { prompt: () => Promise<void> };

function ClipPreviewModal({
  event,
  onClose,
}: {
  event: LocalEvent;
  onClose: () => void;
}) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    if (!event.clip) return;
    const u = URL.createObjectURL(event.clip);
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [event.clip]);
  return (
    <Modal title={`${event.name} · Event clip`} onClose={onClose} wide>
      <div className="modal-body">
        {url && (
          <video
            className="clip-player"
            src={url}
            controls
            autoPlay
            playsInline
          />
        )}
        <p className="muted" style={{ marginTop: 12 }}>
          {new Date(event.at).toLocaleString()} · {event.kind} · {event.count}{" "}
          in view
          {event.aiSummary ? ` — ${event.aiSummary}` : ""}
        </p>
      </div>
    </Modal>
  );
}

function CaptureSubjectModal({
  initialFrame,
  existingSubjects,
  activeSubjectId,
  onRefreshFrame,
  onSaved,
  onClose,
}: {
  initialFrame: LiveFrameSnapshot;
  existingSubjects: Subject[];
  activeSubjectId?: string;
  onRefreshFrame: () => Promise<LiveFrameSnapshot | null>;
  onSaved: (subject: Subject, useNow: boolean) => void;
  onClose: () => void;
}) {
  const availableExisting = existingSubjects.filter((s) => s.photos.length < 5);
  const defaultExistingId =
    availableExisting.find((s) => s.id === activeSubjectId)?.id ??
    availableExisting[0]?.id ??
    "";

  const [frame, setFrame] = useState<LiveFrameSnapshot>(initialFrame);
  const [crop, setCrop] = useState<NormalizedCrop | null>(null);
  const [mode, setMode] = useState<"new" | "existing">(
    defaultExistingId ? "existing" : "new",
  );
  const [targetId, setTargetId] = useState(defaultExistingId);
  const [name, setName] = useState("");
  const [object, setObject] = useState("custom object");
  const [consent, setConsent] = useState(false);
  const [useNow, setUseNow] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const refBlob = await cropBlobToReference(frame.blob, crop, 512);
      if (mode === "existing") {
        const existing = existingSubjects.find((s) => s.id === targetId);
        if (!existing) throw new Error("Choose a saved subject.");
        if (existing.photos.length >= 5)
          throw new Error("This subject already has five photos.");
        const updated: Subject = {
          ...existing,
          photos: [...existing.photos, refBlob],
          consentedAt: Date.now(),
        };
        await saveSubject(updated);
        onSaved(updated, useNow);
      } else {
        if (!name.trim()) throw new Error("Enter a name for this subject.");
        if (!consent)
          throw new Error("Confirm permission before saving this subject.");
        const created: Subject = {
          id: crypto.randomUUID(),
          name: name.trim(),
          object,
          photos: [refBlob],
          consentedAt: Date.now(),
          createdAt: Date.now(),
        };
        await saveSubject(created);
        onSaved(created, useNow);
      }
    } catch (ex) {
      setError((ex as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title="Capture subject from camera" onClose={onClose} wide>
      <form className="modal-body" onSubmit={handleSave}>
        <div className="capture-header-row">
          <p className="muted">
            Drag to crop closely around the person or object, or pick a detected
            box below.
          </p>
          <button
            type="button"
            className="button secondary"
            disabled={busy}
            onClick={async () => {
              const fresh = await onRefreshFrame();
              if (fresh) {
                setFrame(fresh);
                setCrop(null);
              }
            }}
          >
            <RefreshCw size={14} /> Refresh frame
          </button>
        </div>
        <FrameCropper frame={frame} crop={crop} onChange={setCrop} />

        {availableExisting.length > 0 && (
          <div className="capture-mode-tabs">
            <button
              type="button"
              className={`cal-chip ${mode === "existing" ? "active" : ""}`}
              onClick={() => setMode("existing")}
            >
              Add to existing subject ({availableExisting.length})
            </button>
            <button
              type="button"
              className={`cal-chip ${mode === "new" ? "active" : ""}`}
              onClick={() => setMode("new")}
            >
              Create new subject
            </button>
          </div>
        )}

        {mode === "existing" && availableExisting.length > 0 ? (
          <div className="capture-fields">
            <label className="field">
              Choose subject
              <select
                value={targetId}
                onChange={(e) => setTargetId(e.target.value)}
              >
                {availableExisting.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({categoryLabel(s.object)} · {s.photos.length}/5
                    photos)
                  </option>
                ))}
              </select>
            </label>
          </div>
        ) : (
          <div className="capture-fields">
            <div className="form-grid">
              <label className="field">
                Subject name
                <input
                  required
                  maxLength={60}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. My power bank, Front door package"
                />
              </label>
              <label className="field">
                Subject category
                <select
                  value={object}
                  onChange={(e) => setObject(e.target.value)}
                >
                  {subjectCategories.map((c) => (
                    <option key={c} value={c}>
                      {categoryLabel(c)}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <label className="consent">
              <input
                type="checkbox"
                checked={consent}
                onChange={(e) => setConsent(e.target.checked)}
              />
              <span>
                I have permission to capture and monitor this subject on this
                device.
              </span>
            </label>
          </div>
        )}

        <label className="consent" style={{ marginTop: 10 }}>
          <input
            type="checkbox"
            checked={useNow}
            onChange={(e) => setUseNow(e.target.checked)}
          />
          <span>Use this subject on the active monitoring rule right away</span>
        </label>

        {error && (
          <div className="message error" role="alert">
            {error}
          </div>
        )}

        <div className="button-row" style={{ marginTop: 16 }}>
          <button
            type="button"
            className="button secondary"
            onClick={onClose}
            disabled={busy}
          >
            Cancel
          </button>
          <button
            type="submit"
            className="button"
            disabled={
              busy ||
              (mode === "new" && (!name.trim() || !consent)) ||
              (mode === "existing" && !targetId)
            }
          >
            <Check size={15} />
            {busy
              ? "Saving…"
              : crop
                ? "Save cropped photo to subject"
                : "Save photo to subject"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

function DetectionBox({
  track: t,
  width,
  height,
  matched,
  mirrored,
  subjectName,
}: {
  track: Track;
  width: number;
  height: number;
  matched: boolean;
  mirrored: boolean;
  subjectName?: string;
}) {
  return (
    <div
      className={`bounding-box ${matched ? "matched" : ""}`}
      style={{
        left: `${(t.bbox[0] / width) * 100}%`,
        top: `${(t.bbox[1] / height) * 100}%`,
        width: `${(t.bbox[2] / width) * 100}%`,
        height: `${(t.bbox[3] / height) * 100}%`,
      }}
    >
      <span style={{ transform: mirrored ? "scaleX(-1)" : undefined }}>
        {matched && subjectName ? subjectName : t.class} #{t.id} ·{" "}
        {Math.round(t.score * 100)}%
        {t.similarity !== undefined
          ? ` · Possible match ${Math.round(t.similarity * 100)}%`
          : ""}
      </span>
    </div>
  );
}

function BlobMedia({ blob }: { blob: Blob }) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    const u = URL.createObjectURL(blob);
    // Synchronize the allocated browser resource with the media element.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [blob]);
  /* Local Blob URLs are intentionally not routed through the image optimizer. */ return url ? (
    <Image
      src={url}
      alt="Local detection screenshot"
      width={640}
      height={360}
      unoptimized
    />
  ) : null;
}

const RULE_PRESETS: { label: string; patch: Partial<Rule> }[] = [
  {
    label: "Door visitor",
    patch: {
      name: "Door visitor",
      object: "person",
      color: "any",
      trigger: "entry",
      duration: 0.5,
      cooldown: 30,
    },
  },
  {
    label: "Driveway car",
    patch: {
      name: "Driveway car",
      object: "car",
      color: "any",
      trigger: "entry",
      duration: 1,
      cooldown: 60,
    },
  },
  {
    label: "Loitering watch",
    patch: {
      name: "Loitering person",
      object: "person",
      color: "any",
      trigger: "dwell",
      duration: 5,
      cooldown: 60,
    },
  },
  {
    label: "Left-behind item",
    patch: {
      name: "Left-behind bag",
      object: "backpack",
      color: "any",
      trigger: "stationary",
      duration: 10,
      cooldown: 120,
    },
  },
];

function TargetDialog({
  rule,
  aiAvailable,
  onSave,
  onClose,
  monitor: m,
  onSubjects,
}: {
  rule: Rule;
  aiAvailable: boolean;
  onSave: (r: Rule) => void;
  onClose: () => void;
  monitor: ReturnType<typeof useMonitor>;
  onSubjects: () => void;
}) {
  const [draft, setDraft] = useState(rule),
    [step, setStep] = useState(rule.subjectId ? 2 : 1),
    [method, setMethod] = useState<"text" | "preset" | "reference" | "select">(
      "preset",
    ),
    [text, setText] = useState(""),
    [search, setSearch] = useState(""),
    [error, setError] = useState(""),
    [consent, setConsent] = useState(false),
    [freeze, setFreeze] = useState(false),
    [crop, setCrop] = useState<{
      x: number;
      y: number;
      w: number;
      h: number;
    } | null>(null),
    [drawing, setDrawing] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null),
    origin = useRef({ x: 0, y: 0 });
  const previousPaused = useRef(m.paused);
  const setPaused = m.setPaused;
  useEffect(() => {
    const wasPaused = previousPaused.current;
    if (method === "reference" || method === "select") setPaused(true);
    return () => setPaused(wasPaused);
  }, [method, setPaused]); // Restore the session's previous analysis state.
  const set = <K extends keyof Rule>(k: K, v: Rule[K]) =>
    setDraft((r) => ({ ...r, [k]: v }));
  const next = () => {
    setError("");
    if (step === 1) {
      if (method === "text") {
        const parsed = parseTarget(text);
        if (parsed.error) {
          setError(parsed.error);
          return;
        }
        setDraft((r) => ({
          ...r,
          ...parsed.rule,
          reference: false,
          subjectId: undefined,
        }));
      }
      if (
        (method === "reference" || method === "select") &&
        (!consent || m.refs === 0)
      ) {
        setError(
          "Confirm permission and add at least one reference. Start the camera first if it is not active.",
        );
        return;
      }
      if (method === "reference" || method === "select") {
        set("reference", true);
        set("subjectId", undefined);
      } else {
        set("reference", false);
        set("subjectId", undefined);
      }
    }
    setStep(step + 1);
  };
  const capture = () => {
    if (!m.active || !m.video.current) {
      setError("Start your camera before selecting an object.");
      return;
    }
    setFreeze(true);
    requestAnimationFrame(() => {
      const c = canvas.current!,
        v = m.video.current!;
      c.width = v.videoWidth;
      c.height = v.videoHeight;
      c.getContext("2d")!.drawImage(v, 0, 0);
      setCrop(null);
    });
  };
  const point = (e: React.PointerEvent) => {
    const rect = canvas.current!.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)),
      y: Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height)),
    };
  };
  const saveCrop = async () => {
    if (!crop || !canvas.current) return;
    try {
      const c = document.createElement("canvas"),
        s = canvas.current;
      c.width = Math.round(crop.w * s.width);
      c.height = Math.round(crop.h * s.height);
      if (c.width < 24 || c.height < 24)
        throw new Error("Select a larger area (at least 24 × 24 pixels).");
      c.getContext("2d")!.drawImage(
        s,
        crop.x * s.width,
        crop.y * s.height,
        crop.w * s.width,
        crop.h * s.height,
        0,
        0,
        c.width,
        c.height,
      );
      const blob = await new Promise<Blob | null>((resolve) =>
        c.toBlob(resolve, "image/jpeg"),
      );
      if (blob)
        await m.addReference(
          new File([blob], "selection.jpg", { type: "image/jpeg" }),
        );
    } catch (e) {
      setError((e as Error).message);
    }
  };
  return (
    <Modal title="Define your monitoring target" onClose={onClose} wide>
      <div className="wizard-steps">
        {["Choose target", "Detection rules", "Review & privacy"].map(
          (s, i) => (
            <div
              key={s}
              className={
                step === i + 1 ? "current" : step > i + 1 ? "done" : ""
              }
            >
              <span>{step > i + 1 ? <Check size={12} /> : i + 1}</span>
              {s}
            </div>
          ),
        )}
      </div>
      <div className="modal-body target-wizard">
        {step === 1 && (
          <>
            <h3>What should we keep an eye on?</h3>
            <p>
              Choose a category or use a reference for a possible visual match.
            </p>
            <button className="subject-shortcut" onClick={onSubjects}>
              <ImagePlus size={23} />
              <span>
                <strong>Upload a photo & name a subject</strong>
                <small>
                  Save Alex, your dog, or a specific object to track again
                  later.
                </small>
              </span>
              <ArrowRight size={18} />
            </button>
            <div className="method-tabs">
              {[
                { id: "preset", icon: Layers3, label: "Categories" },
                { id: "text", icon: Search, label: "Describe it" },
                { id: "reference", icon: Upload, label: "Reference" },
                { id: "select", icon: MousePointer2, label: "From camera" },
              ].map((t) => (
                <button
                  key={t.id}
                  className={method === t.id ? "active" : ""}
                  onClick={() => {
                    setMethod(t.id as typeof method);
                    setError("");
                  }}
                >
                  <t.icon size={17} />
                  {t.label}
                </button>
              ))}
            </div>
            {method === "preset" && (
              <>
                <div className="suggestions" style={{ marginBottom: 12 }}>
                  {RULE_PRESETS.map((p) => (
                    <button
                      key={p.label}
                      onClick={() =>
                        setDraft((r) => ({ ...r, ...p.patch, subjectId: undefined, reference: false }))
                      }
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
                <label className="search-field">
                  <Search size={17} />
                  <input
                    aria-label="Search object categories"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search categories…"
                  />
                </label>
                <div className="category-grid">
                  {categories
                    .filter((c) => c.includes(search.toLowerCase()))
                    .map((c) => (
                      <button
                        className={draft.object === c ? "active" : ""}
                        key={c}
                        onClick={() => {
                          set("object", c);
                          set(
                            "name",
                            `${c[0].toUpperCase() + c.slice(1)} in view`,
                          );
                        }}
                      >
                        {c}
                        {draft.object === c && <Check size={14} />}
                      </button>
                    ))}
                </div>
                <p className="inline-note">
                  Package detection is not supported by the local detector
                  alone—use AI Event Verification in step 2 or Add subject for
                  custom items.
                </p>
              </>
            )}
            {method === "text" && (
              <>
                <label className="field">
                  Describe a target
                  <input
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                    placeholder="e.g. Red car, three or more people"
                    maxLength={100}
                  />
                </label>
                <div className="suggestions">
                  {[
                    "Red car",
                    "Three or more people",
                    "Brown dog",
                    "Black backpack",
                  ].map((s) => (
                    <button key={s} onClick={() => setText(s)}>
                      {s}
                    </button>
                  ))}
                </div>
                <p className="inline-note">
                  Text becomes a class, color and count rule. Clothing,
                  arbitrary concepts and identity descriptions require a
                  reference or AI verification.
                </p>
              </>
            )}
            {(method === "reference" || method === "select") && (
              <>
                <label className="field">
                  Compare detected
                  <select
                    value={draft.object}
                    onChange={(e) => set("object", e.target.value)}
                  >
                    {subjectCategories.map((c) => (
                      <option key={c} value={c}>
                        {categoryLabel(c)}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="consent">
                  <input
                    type="checkbox"
                    checked={consent}
                    onChange={(e) => setConsent(e.target.checked)}
                  />
                  <span>
                    I have permission to use this person’s or object’s
                    reference, and to monitor this space.
                  </span>
                </label>
                <p className="inline-note">
                  Appearance similarity is probabilistic, influenced by clothing
                  and background, and is not verified identity. References stay
                  in worker memory until deleted, stopped or refreshed. For best
                  results, crop the object tightly.
                </p>
                {!m.active && (
                  <button
                    className="button secondary"
                    onClick={() => void m.start()}
                  >
                    <Camera size={16} />
                    Start camera to add references
                  </button>
                )}
                {method === "reference" ? (
                  <label
                    className={`upload-area ${!consent ? "disabled" : ""}`}
                  >
                    <Upload size={25} />
                    <strong>
                      {m.referenceLoading
                        ? "Computing local reference…"
                        : "Choose reference photos"}
                    </strong>
                    <span>JPEG, PNG or WebP · up to 8 MB each · maximum 5</span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      multiple
                      disabled={
                        !consent || m.loading || m.referenceLoading || !m.active
                      }
                      onChange={async (e) => {
                        const files = Array.from(e.target.files ?? []);
                        for (const f of files) {
                          try {
                            await m.addReference(f);
                            break;
                          } catch (ex) {
                            setError((ex as Error).message);
                          }
                        }
                        if (files.length > 1)
                          setError(
                            "Add one reference at a time while each local embedding finishes.",
                          );
                        e.target.value = "";
                      }}
                    />
                  </label>
                ) : (
                  <>
                    <button
                      className="button secondary"
                      onClick={capture}
                      disabled={!m.active || !consent}
                    >
                      <Pause size={15} />
                      {freeze ? "Retake frame" : "Freeze a camera frame"}
                    </button>
                    {freeze && (
                      <>
                        <div className="crop-canvas">
                          <canvas
                            ref={canvas}
                            onPointerDown={(e) => {
                              origin.current = point(e);
                              setDrawing(true);
                              e.currentTarget.setPointerCapture(e.pointerId);
                            }}
                            onPointerMove={(e) => {
                              if (!drawing) return;
                              const p = point(e),
                                o = origin.current;
                              setCrop({
                                x: Math.min(o.x, p.x),
                                y: Math.min(o.y, p.y),
                                w: Math.abs(p.x - o.x),
                                h: Math.abs(p.y - o.y),
                              });
                            }}
                            onPointerUp={() => setDrawing(false)}
                          />
                          {crop && (
                            <div
                              className="crop-box"
                              style={{
                                left: `${crop.x * 100}%`,
                                top: `${crop.y * 100}%`,
                                width: `${crop.w * 100}%`,
                                height: `${crop.h * 100}%`,
                              }}
                            />
                          )}
                        </div>
                        <p className="muted">
                          Draw a box on the frame. Unmirrored source shown.
                        </p>
                        <button
                          className="button secondary"
                          onClick={() => void saveCrop()}
                          disabled={!crop || m.referenceLoading}
                        >
                          Use selected crop
                        </button>
                      </>
                    )}
                  </>
                )}
                <div className="reference-status">
                  <span>
                    {m.refs} reference{m.refs === 1 ? "" : "s"} ready{" "}
                    {m.referenceLoading && "· computing…"}
                  </span>
                  <button
                    className="text-button danger-text"
                    onClick={() => {
                      m.clearReferences();
                      set("reference", false);
                    }}
                  >
                    <Trash2 size={13} />
                    Delete references now
                  </button>
                </div>
              </>
            )}
          </>
        )}
        {step === 2 && (
          <>
            <h3>Give your target a few ground rules.</h3>
            <label className="field">
              Rule name
              <input
                value={draft.name}
                onChange={(e) => set("name", e.target.value)}
                maxLength={100}
              />
            </label>
            <div className="form-grid">
              <label className="field">
                Dominant color
                <select
                  value={draft.color}
                  onChange={(e) =>
                    set("color", e.target.value as Rule["color"])
                  }
                >
                  {colors.map((c) => (
                    <option key={c} value={c}>
                      {c === "any" ? "Any color" : c}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                Trigger
                <select
                  value={draft.trigger}
                  onChange={(e) =>
                    set("trigger", e.target.value as TriggerKind)
                  }
                >
                  <option value="presence">Presence / count</option>
                  <option value="entry">Entry</option>
                  <option value="exit">Exit after 2s absence</option>
                  <option value="return">Return after absence</option>
                  <option value="dwell">Dwell / loitering</option>
                  <option value="tripwire">Tripwire crossing</option>
                  <option value="stationary">Stationary / left behind</option>
                </select>
              </label>
              <label className="field">
                Minimum count
                <input
                  type="number"
                  min="1"
                  max="100"
                  value={draft.minCount}
                  onChange={(e) =>
                    set("minCount", Math.max(1, Math.min(100, +e.target.value)))
                  }
                />
              </label>
              <label className="field">
                Maximum count
                <input
                  type="number"
                  min={draft.minCount}
                  max="100"
                  value={draft.maxCount}
                  onChange={(e) =>
                    set(
                      "maxCount",
                      Math.max(draft.minCount, Math.min(100, +e.target.value)),
                    )
                  }
                />
              </label>
              <label className="field">
                Visible / dwell duration
                <select
                  value={draft.duration}
                  onChange={(e) => set("duration", +e.target.value)}
                >
                  <option value="0">Immediate · 2 frames</option>
                  <option value="0.5">0.5 seconds</option>
                  <option value="1">1 second</option>
                  <option value="3">3 seconds</option>
                  <option value="5">5 seconds</option>
                  <option value="10">10 seconds</option>
                  <option value="30">30 seconds</option>
                </select>
              </label>
              <label className="field">
                Alert cooldown
                <select
                  value={draft.cooldown}
                  onChange={(e) => set("cooldown", +e.target.value)}
                >
                  {[5, 15, 30, 60, 120, 300].map((n) => (
                    <option key={n} value={n}>
                      {n} seconds
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <label className="field">
              Detection confidence · {Math.round(draft.confidence * 100)}%
              <input
                type="range"
                min=".3"
                max=".95"
                step=".05"
                value={draft.confidence}
                onChange={(e) => set("confidence", +e.target.value)}
              />
            </label>
            {draft.reference && (
              <label className="field">
                Appearance similarity threshold ·{" "}
                {Math.round(draft.similarity * 100)}%
                <input
                  type="range"
                  min=".5"
                  max=".99"
                  step=".01"
                  value={draft.similarity}
                  onChange={(e) => set("similarity", +e.target.value)}
                />
              </label>
            )}
            <Toggle
              label="Repeat while visible"
              description="Presence mode only. Re-alert after each cooldown while the rule remains satisfied."
              checked={draft.repeat}
              onChange={(v) => set("repeat", v)}
            />
            <Toggle
              label="Active schedule"
              description="Restrict when this rule fires (e.g., overnight 22:00 to 06:00)."
              checked={Boolean(draft.schedule?.enabled)}
              onChange={(v) =>
                set("schedule", {
                  enabled: v,
                  startHour: draft.schedule?.startHour ?? 22,
                  endHour: draft.schedule?.endHour ?? 6,
                  days: draft.schedule?.days ?? [0, 1, 2, 3, 4, 5, 6],
                })
              }
            />
            {draft.schedule?.enabled && (
              <div className="form-grid">
                <label className="field">
                  Start hour (0–23)
                  <input
                    type="number"
                    min="0"
                    max="23"
                    value={draft.schedule.startHour}
                    onChange={(e) =>
                      set("schedule", {
                        ...draft.schedule!,
                        startHour: Math.max(0, Math.min(23, +e.target.value)),
                      })
                    }
                  />
                </label>
                <label className="field">
                  End hour (0–23)
                  <input
                    type="number"
                    min="0"
                    max="23"
                    value={draft.schedule.endHour}
                    onChange={(e) =>
                      set("schedule", {
                        ...draft.schedule!,
                        endHour: Math.max(0, Math.min(23, +e.target.value)),
                      })
                    }
                  />
                </label>
              </div>
            )}
            <Toggle
              label="AI event verification (Gemini)"
              description={
                aiAvailable
                  ? "Verify triggered snapshots with Gemini Vision to reduce false alarms and generate a scene summary."
                  : "Requires GEMINI_API_KEY configured on the server."
              }
              checked={Boolean(draft.smartVerify)}
              disabled={!aiAvailable}
              onChange={(v) => set("smartVerify", v)}
            />
            {draft.smartVerify && aiAvailable && (
              <label className="field">
                Semantic verification condition (optional)
                <input
                  value={draft.semanticQuery ?? ""}
                  onChange={(e) => set("semanticQuery", e.target.value)}
                  maxLength={240}
                  placeholder="e.g. Confirm someone placed a cardboard package at the door"
                />
              </label>
            )}
          </>
        )}
        {step === 3 && (
          <>
            <div className="review-icon">
              <ShieldCheck size={30} />
            </div>
            <h3>Ready to keep an eye out.</h3>
            <p>
              Your rule will use on-device processing.
              {draft.smartVerify
                ? " Triggered snapshots will also be verified via Gemini."
                : " No cloud analysis is enabled."}
            </p>
            <div className="review-rule">
              <h2>{draft.name}</h2>
              <p>
                {draft.object} ·{" "}
                {draft.color === "any" ? "any color" : draft.color} ·{" "}
                {draft.minCount}–{Math.max(draft.minCount, draft.maxCount)}{" "}
                visible · {Math.round(draft.confidence * 100)}% confidence
              </p>
              <p>
                {draft.trigger} · {draft.cooldown}s cooldown
                {draft.reference ? " · possible reference match" : ""}
                {draft.schedule?.enabled
                  ? ` · ${draft.schedule.startHour}:00–${draft.schedule.endHour}:00`
                  : ""}
              </p>
            </div>
            <ul className="review-list">
              <li>
                <Check size={16} />
                Live video stays on this device
              </li>
              <li>
                <Check size={16} />
                Sound and evidence follow your alert settings
              </li>
              <li>
                <Check size={16} />
                References can be deleted immediately
              </li>
              <li>
                <Check size={16} />
                Monitoring requires an active, visible page
              </li>
            </ul>
            <p className="inline-note">
              Use only where you have permission. Detection can miss objects or
              produce false positives. Reference similarity does not verify
              identity.
            </p>
          </>
        )}
        {error && (
          <div className="message error" role="alert">
            {error}
          </div>
        )}
      </div>
      <div className="modal-footer">
        <button
          className="button secondary"
          onClick={() => (step === 1 ? onClose() : setStep(step - 1))}
        >
          {step === 1 ? "Cancel" : "Back"}
        </button>
        {step < 3 ? (
          <button
            className="button"
            onClick={next}
            disabled={m.referenceLoading}
          >
            Continue <ArrowRight size={15} />
          </button>
        ) : (
          <button
            className="button"
            disabled={!draft.name.trim()}
            onClick={() =>
              onSave({
                ...draft,
                id: draft.id ?? createRuleId(),
                enabled: draft.enabled !== false,
                maxCount: Math.max(draft.minCount, draft.maxCount),
              })
            }
          >
            <Check size={16} />
            Save monitoring target
          </button>
        )}
      </div>
    </Modal>
  );
}
