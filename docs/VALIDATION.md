# Validation and launch checklist

Automated checks are evidence about specific code paths, not certification of camera accuracy. Perform these checks on real hardware and record browser/OS/model versions, scene, expected behavior, actual result and pass/fail. Physical-device cases below remain unverified until an operator records them.

## Physical camera and vision

- [ ] Desktop Chrome/Edge, Firefox and Safari: camera allowed; visible live feed and indicator.
- [ ] Phone Android Chrome and iPhone Safari/home-screen PWA: portrait/landscape; no page overflow, readable controls.
- [ ] Deny camera, retry after site-setting recovery; no camera attached; busy camera; unplug device during monitoring.
- [ ] Front/rear switch and explicit selector; preview mirroring; torch only on a supported camera.
- [ ] Download real model on a fresh browser; block model host and verify error/camera cleanup. Retry recovery.
- [ ] Red car in good light triggers; blue car does not satisfy red rule. Check changing illumination and reflections.
- [ ] Person in frame; two and six people counted; threshold “more than five” only triggers at six or more.
- [ ] Target entry triggers once; sustained presence produces no per-frame duplicate; repeat policy obeys cooldown.
- [ ] Brief occlusion under two seconds does not create a new entry alert. Exit after grace and return after cooldown behave as configured.
- [ ] Multi-object motion, crossings and crowds: document ID swaps and limitations.
- [ ] Reference consent enforced; invalid bytes, mislabeled MIME and over-8-MB image rejected. Over-24-MP image rejected before decoding.
- [ ] Compare several tightly cropped reference views against real people/objects and unrelated negatives. Report possible match only; record false positives and negatives. Do not equate score to identity confidence.
- [ ] Freeze frame, drag crop with touch and mouse, confirm selected reference, delete all references, verify no further reference matches.

## Alerts, storage and performance

- [ ] Test sound before/after browser audio unlock, all tones, volume, mute; blocked playback is explained.
- [ ] Deny and allow system notifications; test installed iOS behavior on supported versions. No background guarantee shown.
- [ ] Default events have no screenshot or clip. Enable screenshot, trigger and download valid JPEG.
- [ ] Opt into clips, trigger, wait for completion, download playable standalone WebM/MP4. Verify pre-event 0–3s plus configured post-event duration. Stop during capture: unfinished clip discarded.
- [ ] Single deletion, delete-all, settings reset and reference clearing; inspect IndexedDB. No camera stream remains active.
- [ ] Change retention and reopen after expiry; old events removed; max 200 events. Downloads remain under user control.
- [ ] Hide tab, return, lock/unlock phone, background PWA: no guarantee of continuous analysis, UI honestly explains pause/suspension.
- [ ] Refresh: camera does not silently restart; preferences/history and saved subjects recover; session-only references do not persist. Saved subject references are reloaded locally.
- [ ] Warm-cache offline monitoring, first-load offline failure, storage eviction, slow-device low-power/adaptive sampling.
- [ ] Long session: stable tensor/browser memory, bounded clip memory, stable UI response, sensible thermal/battery load.
- [ ] Navigate away from monitor and back while running; video reattaches to existing stream, no duplicate cameras.

## Server and release

- [ ] Unconfigured provider controls disabled; no fake success.
- [ ] Development adapter explicitly reports development-only.
- [ ] Real Resend accepted/rejected/429; idempotent retries; verify actual inbox separately.
- [ ] Real Twilio SMS and approved WhatsApp template with opted-in recipient; verify actual handset separately.
- [ ] Invalid JSON, extra recipient fields, oversized/chunked payload, wrong Origin blocked. Redis failures fail closed.
- [ ] Five-request global rate limit; public paid delivery remains behind operator access control until authenticated quotas are introduced.
- [ ] Production HTTPS CSP/permissions headers, no frontend secrets, no image upload/network leakage.
- [ ] PWA manifest/icon install, offline shell, service worker update and cache eviction.
- [ ] Docker build/run on target platform; health check `/`; provider runtime environment values valid.
- [ ] Keyboard-only target dialog (focus trap/Escape/focus return), screen reader labels, visible focus, zoom/reduced motion, contrast audit.
- [ ] Operator completes legal identity, privacy contact, jurisdiction, retention notices, permissions and reference-consent workflow before public launch.

- [ ] Custom-object mode: upload a tightly cropped power-bank image with markings/ports, keep Custom object / anything, and test entry, movement, scale/view changes and absence against a real camera. Check similar-looking negative items and the low-detail warning. Custom matching is appearance-based and bounded to four candidates per frame.
