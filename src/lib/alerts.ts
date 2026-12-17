import type { Settings } from "./store";

let audio: AudioContext | undefined;
const activeNodes = new Set<AudioScheduledSourceNode>();

export async function unlockAudio() {
  audio ??= new AudioContext();
  await audio.resume();
}

export function stopAlarm() {
  activeNodes.forEach((node) => {
    try {
      node.stop();
    } catch {
      // Ignore already-stopped nodes
    }
  });
  activeNodes.clear();
  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // Ignore speech synthesis errors
    }
  }
}

function trackNode(node: AudioScheduledSourceNode) {
  activeNodes.add(node);
  node.onended = () => {
    activeNodes.delete(node);
  };
}

function playSiren(ctx: AudioContext, volume: number, cycles = 4) {
  const start = ctx.currentTime;
  const cycleSec = 0.72;
  const totalSec = cycles * cycleSec;

  const osc1 = ctx.createOscillator();
  const osc2 = ctx.createOscillator();
  const gain = ctx.createGain();

  osc1.type = "sawtooth";
  osc2.type = "square";

  for (let i = 0; i < cycles; i++) {
    const t0 = start + i * cycleSec;
    const tMid = t0 + cycleSec * 0.5;
    const t1 = t0 + cycleSec;
    osc1.frequency.setValueAtTime(620, t0);
    osc1.frequency.linearRampToValueAtTime(1440, tMid);
    osc1.frequency.linearRampToValueAtTime(620, t1);

    osc2.frequency.setValueAtTime(626, t0);
    osc2.frequency.linearRampToValueAtTime(1452, tMid);
    osc2.frequency.linearRampToValueAtTime(626, t1);
  }

  const peak = Math.max(0.05, Math.min(0.85, volume * 0.6));
  gain.gain.setValueAtTime(0.001, start);
  gain.gain.linearRampToValueAtTime(peak, start + 0.04);
  gain.gain.setValueAtTime(peak, start + totalSec - 0.12);
  gain.gain.exponentialRampToValueAtTime(0.001, start + totalSec);

  osc1.connect(gain);
  osc2.connect(gain);
  gain.connect(ctx.destination);

  osc1.start(start);
  osc2.start(start);
  osc1.stop(start + totalSec + 0.05);
  osc2.stop(start + totalSec + 0.05);
  trackNode(osc1);
  trackNode(osc2);
}

function playKlaxon(ctx: AudioContext, volume: number, blasts = 5) {
  const start = ctx.currentTime;
  const peak = Math.max(0.05, Math.min(0.9, volume * 0.65));

  for (let i = 0; i < blasts; i++) {
    const at = start + i * 0.42;
    const dur = 0.28;
    const freqs = [440, 587, 147];
    freqs.forEach((f, idx) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = idx === 2 ? "square" : "sawtooth";
      o.frequency.setValueAtTime(f, at);
      o.frequency.linearRampToValueAtTime(f * 0.96, at + dur);
      const amp = idx === 2 ? peak * 0.45 : peak * 0.4;
      g.gain.setValueAtTime(0.001, at);
      g.gain.linearRampToValueAtTime(amp, at + 0.015);
      g.gain.setValueAtTime(amp, at + dur - 0.04);
      g.gain.exponentialRampToValueAtTime(0.001, at + dur);
      o.connect(g);
      g.connect(ctx.destination);
      o.start(at);
      o.stop(at + dur + 0.03);
      trackNode(o);
    });
  }
}

export async function alarm(settings: Settings, targetLabel?: string) {
  if (!settings.sound) return;
  await unlockAudio();
  const ctx = audio!;
  stopAlarm();

  if (settings.tone === "siren") {
    playSiren(ctx, settings.volume, 4);
    return;
  }

  if (settings.tone === "klaxon") {
    playKlaxon(ctx, settings.volume, 5);
    return;
  }

  if (settings.tone === "intruder") {
    playKlaxon(ctx, settings.volume, 3);
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      try {
        const subject = targetLabel?.trim() || "Target";
        const utter = new SpeechSynthesisUtterance(
          `Alert! ${subject} detected! Intruder alarm activated!`,
        );
        utter.rate = 1.12;
        utter.pitch = 1.05;
        utter.volume = Math.max(0.2, Math.min(1, settings.volume));
        window.speechSynthesis.speak(utter);
      } catch {
        // Siren already sounded above
      }
    }
    return;
  }

  const pitches =
    settings.tone === "bell"
      ? [880, 660]
      : settings.tone === "chime"
        ? [523, 659, 784]
        : [740, 740, 740];
  pitches.forEach((f, i) => {
    const o = ctx.createOscillator(),
      g = ctx.createGain(),
      at = ctx.currentTime + i * 0.23;
    o.frequency.value = f;
    o.type = "sine";
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(settings.volume * 0.3, at + 0.015);
    g.gain.exponentialRampToValueAtTime(0.001, at + 0.5);
    o.connect(g);
    g.connect(ctx.destination);
    o.start(at);
    o.stop(at + 0.55);
    trackNode(o);
  });
}

export async function browserAlert(title: string, body: string) {
  if (!("Notification" in window) || Notification.permission !== "granted")
    throw new Error("Browser notification permission is not granted.");
  const reg = await navigator.serviceWorker?.getRegistration();
  if (reg)
    await reg.showNotification(title, {
      body,
      icon: "/icon.svg",
      tag: "stillwatch-detection",
    });
  else new Notification(title, { body, icon: "/icon.svg" });
}
