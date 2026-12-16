import type { Settings } from "./store";
let audio: AudioContext | undefined;
export async function unlockAudio() {
  audio ??= new AudioContext();
  await audio.resume();
}
export async function alarm(settings: Settings) {
  if (!settings.sound) return;
  await unlockAudio();
  const ctx = audio!;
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
