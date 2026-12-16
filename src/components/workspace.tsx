"use client";
/* eslint-disable react-hooks/refs -- The monitor facade contains both UI state and DOM refs; DOM refs are read only by event handlers and effects. */
import Link from "next/link";
import Image from "next/image";
import { useEffect, useId, useRef, useState } from "react";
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
  Expand,
  Eye,
  Focus,
  History,
  ImagePlus,
  Layers3,
  LockKeyhole,
  Menu,
  Monitor,
  MoreHorizontal,
  MousePointer2,
  Pause,
  Play,
  Plus,
  ScanLine,
  Search,
  Settings2,
  ShieldCheck,
  SlidersHorizontal,
  Smartphone,
  Square,
  Sun,
  Target,
  Trash2,
  Upload,
  Users,
  Video,
  Volume2,
  VolumeX,
  WifiOff,
  X,
  Zap,
} from "lucide-react";
import {
  categories,
  subjectCategories,
  categoryLabel,
  colors,
  defaultRule,
  parseTarget,
  type Rule,
  type Track,
} from "@/lib/vision";
import {
  clearLocal,
  defaultSettings,
  deleteEvent,
  events,
  preferences,
  savePreferences,
  type LocalEvent,
  type Settings,
} from "@/lib/store";
import { alarm, browserAlert, unlockAudio } from "@/lib/alerts";
import { useMonitor } from "./use-monitor";
import SubjectLibrary, { SubjectPhoto } from "./subjects";
import { getSubject, type Subject } from "@/lib/store";
type Tab = "monitor" | "events" | "alerts" | "settings" | "privacy";
const time = (n: number) =>
  `${String(Math.floor(n / 3600)).padStart(2, "0")}:${String(Math.floor(n / 60) % 60).padStart(2, "0")}:${String(n % 60).padStart(2, "0")}`;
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
    [rule, setRule] = useState<Rule>(defaultRule),
    [settings, setSettings] = useState<Settings>(defaultSettings),
    [history, setHistory] = useState<LocalEvent[]>([]),
    [loaded, setLoaded] = useState(false),
    [targetOpen, setTargetOpen] = useState(false),
    [subjectsOpen, setSubjectsOpen] = useState(false),
    [selectedSubject, setSelectedSubject] = useState<Subject | null>(null),
    [help, setHelp] = useState(false),
    [deleteOpen, setDeleteOpen] = useState(false),
    [mobileNav, setMobileNav] = useState(false),
    [toast, setToast] = useState(""),
    [providers, setProviders] = useState<Record<string, boolean>>({}),
    [install, setInstall] = useState<InstallPrompt | null>(null);
  const m = useMonitor(rule, settings, () => {
    void events(settings.retention).then(setHistory);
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
    setRule((r) => ({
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
  const update = <K extends keyof Settings>(key: K, value: Settings[K]) =>
    setSettings((s) => ({ ...s, [key]: value }));
  useEffect(() => {
    void preferences()
      .then((p) => {
        setRule(p.rule);
        setSettings(p.settings);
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
      void savePreferences(rule, settings).catch(() =>
        setToast("Settings could not be saved."),
      );
  }, [rule, settings, loaded]);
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
  const visible = m.tracks.filter(
    (t) =>
      !t.missing &&
      t.class === rule.object &&
      t.score >= rule.confidence &&
      (rule.color === "any" || t.color === rule.color) &&
      (!rule.reference || (t.similarity ?? 0) >= rule.similarity),
  );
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
                  onClick={() => setTargetOpen(true)}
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
                    : rule.reference
                      ? "Possible reference match"
                      : "Target detected"}
                </strong>
                <p>
                  {m.alert.name} · {m.alert.count} in view ·{" "}
                  {new Date(m.alert.at).toLocaleTimeString()}
                </p>
              </div>
              <button className="button" onClick={() => m.setAlert(null)}>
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
                          {m.active ? "LOCAL LIVE" : "READY WHEN YOU ARE"}
                        </span>
                      </div>
                      <button
                        className="icon-button"
                        aria-label="Camera settings"
                        onClick={() => setTab("settings")}
                      >
                        <SlidersHorizontal size={17} />
                      </button>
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
                          {m.tracks
                            .filter((t) => !t.missing)
                            .map((t) => (
                              <DetectionBox
                                key={t.id}
                                track={t}
                                width={m.dimensions.width}
                                height={m.dimensions.height}
                                matched={visible.some((v) => v.id === t.id)}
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
                                : m.phase.toLowerCase()}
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
                      <span className="count-pill">01</span>
                    </div>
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
                          onClick={() => setTargetOpen(true)}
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
                      </div>
                      <p className="target-description">
                        {rule.subjectId
                          ? `Watch for a possible visual match to ${rule.name}. ${selectedSubject?.photos.length ?? 0} saved reference photos.`
                          : rule.trigger === "exit"
                            ? "Alert when the target leaves the frame."
                            : rule.trigger === "return"
                              ? "Alert when the target reappears after leaving."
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
                      <button
                        className="button full secondary"
                        onClick={() => setTargetOpen(true)}
                      >
                        <SlidersHorizontal size={14} />
                        Edit target & rules
                      </button>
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
                          ? "Clips use a small in-memory buffer. Only triggered clips are saved locally."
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
                  Retained for {settings.retention} days · maximum 200 events
                </span>
                <button
                  className="text-button danger-text"
                  onClick={() => setDeleteOpen(true)}
                >
                  <Trash2 size={14} />
                  Delete all local data
                </button>
              </div>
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
              ) : (
                <div className="event-grid">
                  {history.map((e) => (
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
                        <p className="delivery-status">
                          {Object.entries(e.deliveries ?? {})
                            .map(([k, v]) => `${k}: ${v}`)
                            .join(" · ")}
                        </p>
                        <div className="event-actions">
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
                              Clip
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
                              void deleteEvent(e.id)
                                .then(() => events(settings.retention))
                                .then(setHistory)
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
                <button
                  className="button secondary"
                  onClick={() => void testAlert()}
                >
                  <Volume2 size={16} />
                  Test on-device alert
                </button>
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
                  label="Low-power mode"
                  description="480 px analysis at up to 2 frames per second."
                  checked={settings.lowPower}
                  onChange={(v) => update("lowPower", v)}
                />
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
                  label="Event clips"
                  description="Opt in to a bounded video-only memory buffer. Only triggered clips are stored."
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
                  Clips may include 0–3 seconds before detection. Stopping
                  monitoring cancels an unfinished clip. No microphone audio is
                  captured.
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
                    in this browser’s IndexedDB, is limited to 200 events, and
                    expires on the next open or retention check.
                  </p>
                </article>
                <article>
                  <Eye size={24} />
                  <h3>Similarity, not identity</h3>
                  <p>
                    Saved subjects keep their reference photos in this browser
                    until you delete them. References provide probabilistic
                    visual appearance matches. This is not a verified identity
                    or a reliable facial recognition service. Embeddings last
                    only until the session ends; saved subject photos stay until
                    deleted.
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
                  If you enable a configured external alert channel, the rule
                  name and object count go to that provider and the operator’s
                  configured recipient. No image is sent. Browser and device
                  restrictions can interrupt monitoring; this product is not an
                  emergency response system.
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
      {targetOpen && (
        <TargetDialog
          rule={rule}
          onSave={(r) => {
            setRule(r);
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
            onDelete={(id) => {
              if (rule.subjectId === id) {
                m.stop();
                m.clearReferences();
                setRule(defaultRule);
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
                    setRule((r) => ({
                      ...(r.subjectId === s.id
                        ? {
                            ...r,
                            name: s.name,
                            object: s.object,
                            subjectRevision: Date.now(),
                          }
                        : r),
                    }));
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
                text: "Set a class, color or count. Add a reference for visual similarity, with permission.",
              },
              {
                icon: Bell,
                title: "3. Make it your kind of alert",
                text: "Test your sound. Optionally allow notifications or local evidence capture.",
              },
              {
                icon: Monitor,
                title: "4. Keep this page visible",
                text: "Monitoring runs on this device. Hidden tabs pause analysis; mobile systems may suspend cameras.",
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
                  setSettings(defaultSettings);
                  setRule(defaultRule);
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

function TargetDialog({
  rule,
  onSave,
  onClose,
  monitor: m,
  onSubjects,
}: {
  rule: Rule;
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
                  Package detection is not supported by the current model.
                  “Truck” includes some vans; vehicle subtypes are not
                  guaranteed.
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
                  reference and cannot be reliably interpreted from text.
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
                    set("trigger", e.target.value as Rule["trigger"])
                  }
                >
                  <option value="presence">Presence / count</option>
                  <option value="entry">Entry</option>
                  <option value="exit">Exit after 2s absence</option>
                  <option value="return">Return after absence</option>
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
                Visible duration
                <select
                  value={draft.duration}
                  onChange={(e) => set("duration", +e.target.value)}
                >
                  <option value="0">Immediate · 2 frames</option>
                  <option value="0.5">0.5 seconds</option>
                  <option value="1">1 second</option>
                  <option value="3">3 seconds</option>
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
          </>
        )}
        {step === 3 && (
          <>
            <div className="review-icon">
              <ShieldCheck size={30} />
            </div>
            <h3>Ready to keep an eye out.</h3>
            <p>
              Your rule will use on-device processing. No cloud analysis is
              enabled.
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
