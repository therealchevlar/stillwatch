# Stillwatch implementation plan

Guest users open a camera, define class/color/count or a reference target, and monitor without registration. No ordinary video is saved. Evidence is opt-in, local and expiring.

## Boundaries and model selection

Next.js App Router + strict TypeScript. CSS tokens and semantic native controls supply the accessible component foundation without adding a UI framework dependency. COCO-SSD lite MobileNet v2 detects 80 COCO classes. TensorFlow.js has official model wrappers, a small model and WASM support; this justifies it over requiring a custom YOLO conversion and license review. MobileNet v2 embeddings compare visual appearance, not biometric identity. Scores are cosine similarities, not probabilities. Class/color/count text parsing is deterministic and previewed, not an LLM. Package, clothing semantics, arbitrary concepts and reliable face recognition are outside this model's abilities.

Web Workers own tensors, model loading, crop embeddings, color sampling and inference. WASM runs away from the UI; CPU is a compatibility fallback. No cloud frames endpoint is enabled. Frames travel camera → sampled canvas → transferred bitmap → worker → detections → IoU tracker → rule/state machine → alert engine → IndexedDB event/evidence. Session references travel decoded image → worker embedding → worker memory only; named subjects additionally keep explicitly consented, resized reference JPEGs in local IndexedDB until deletion and rehydrate embeddings on camera start; embeddings are never logged or displayed. Refresh requires references to be re-added.

## Detection states

SEARCHING → CANDIDATE (consecutive observations and minimum duration) → CONFIRMED (one alert) → TRACKING → LOST (occlusion grace) → COOLDOWN → SEARCHING. Track-level appeared, exited and returned events accompany rule-level duplicate suppression. Cooldown and repeat policy gate subsequent alerts; a return is appearance after a missed interval, not proof of identity.

## Threat model

Malicious uploads: magic bytes, MIME and size checks, dimension checks before embedding; decode to pixels, never render uploaded SVG/HTML. Camera: explicit gesture, OS permission, visible indicator, stop tracks on teardown. XSS: React escaping, CSP, no HTML injection. Notifications: same-origin validation, bounded schema, server-only credentials, rate limit, destination allowlists and bounded retry. Deployment: TLS; process-local limits only support a single instance, use Redis/shared store before scaling. Local evidence is accessible to other users of the same browser profile: no claim of at-rest encryption. No identity databases, silent/remote activation or sensitive-trait analysis.

## Database and modules

`db/schema.sql` defines organization, member, project, rule, event, evidence and delivery with tenant keys for a future authenticated repository. Guest `lib/store.ts` is a separate IndexedDB repository. `lib/vision.ts` provides pure tracking/rule logic, `workers/inference.worker.ts` provides inference, `lib/providers.ts` notification adapters, `components/workspace.tsx` browser session orchestration, `app/api/notify` validated delivery, and `app` routes provide product/legal pages.

## Phases

1. Shell, accessible responsive monitoring workspace, local preferences.
2. Camera lifecycle, worker model loading, real detection, colors and tracking.
3. Reference embedding, freeze-frame crop, rule state machine, genuine alerts.
4. Local metadata/evidence, bounded rolling clips, retention and deletion.
5. Server messaging adapters, PWA, secure headers and deployment.
6. Automated rule/security/lifecycle checks, production build and documented camera validation.

Background camera access is not reliable on phones. A hidden tab pauses processing. There is no server Web Push subscription service; active-page system notifications are supported where allowed. The service worker caches the shell, WASM and fetched model assets, without caching evidence or API responses. First model load requires network. All real-camera quality and device-specific tests must be run on physical devices before a production launch.

## Category-independent custom reference search

Named subjects default to custom object. In this mode the worker bypasses COCO proposals, generates multi-scale regions using the reference aspect ratios and prior matches, ranks them with spatial color/texture descriptors, and verifies up to four candidates using MobileNet embeddings. Measured appearance and embedding scores gate detections before the existing tracker/rule engine. Featureless references cannot get a high descriptor score from color alone. This is bounded appearance search with known angle/scale/lighting/lookalike limitations; common class-based detection remains available as an optional hint.
