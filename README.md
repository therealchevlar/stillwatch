# Stillwatch

**A little more peace of mind.** A guest-first, privacy-conscious visual monitor built with Next.js App Router, React, strict TypeScript, local worker inference and IndexedDB.

## Run locally

Requires Node.js 24 LTS, npm, a current browser, and a camera for physical-device checks.

```sh
npm ci
npm run dev
```

Open **http://localhost:3000**. No account, API key, database, model conversion or payment is needed. Enable your camera, edit a target, and monitor. First use downloads the models. Network access to TensorFlow model hosts is required at first load. Models execute locally; frames are not uploaded.

Phone access needs HTTPS. `http://192.168.x.x:3000` is not a secure camera origin. Use a trusted TLS development tunnel or a staging HTTPS deployment. The camera must be allowed in browser settings. Only camera video is requested; microphone permission is never requested.

Routes: `/` workspace, `/about` product landing page, `/guide` setup/compatibility/provider instructions, `/legal` operator privacy and terms templates.

## Working features

- Real `getUserMedia` camera, device switching, front-camera mirroring, capability-checked torch, fullscreen, explicit start/stop and error recovery.
- COCO-SSD lite MobileNet v2 detections in a Web Worker, WASM acceleration and CPU fallback. Frame sampling adapts to slow inference. FPS is measured from completed frames.
- Dominant color within the central detection crop; short-lived IoU multi-object tracks with stable IDs while spatial association holds; visible counts.
- Guided class, color, minimum/maximum count, confidence, visible duration, cooldown, entry/exit/return and optional repeat rules. Two-frame stabilization and a two-second absence grace period suppress frame-by-frame duplicates.
- Text descriptions parsed into supported class/color/count rules, with unsupported semantics rejected.
- Named subject library: upload before camera access, assign a name, choose a category, select for monitoring, rename or delete, and automatically restore local reference photos after refresh.
- Up to five local reference images or a frozen camera crop, explicit permission confirmation, local MobileNet v2 embeddings and cosine appearance similarity. Raw embeddings never enter the UI, local database or logs. References are cleared on stop/refresh/deletion.
- Real Web Audio alarms with tone/volume/mute/test, on-screen banners and permission-gated active-page browser notifications.
- Resend email and Twilio SMS/official WhatsApp adapters. No credentials means disabled controls. Server-only fixed destinations, bounded input, same-origin checks, global Redis-compatible limiting, failure reporting and safe email retries.
- Optional local screenshots and event clips, JSON/image/clip download, individual deletion, retention cleanup and delete-all. No evidence enabled by default.
- Installable PWA manifest, PNG icons, service-worker shell/model caching and offline status.
- Responsive workspace, event history, alerts, settings, privacy, tutorial, permission/error/empty/loading states.

## Model rationale and setup

See [architecture and roadmap](docs/ARCHITECTURE.md). Official [COCO-SSD](https://github.com/tensorflow/tfjs-models/tree/master/coco-ssd) and [MobileNet](https://github.com/tensorflow/tfjs-models/tree/master/mobilenet) wrappers avoid an unverified YOLO conversion and allow a straightforward commercially reviewable deployment. TensorFlow.js is justified here by those maintained model interfaces and its documented [WASM backend](https://github.com/tensorflow/tfjs/tree/master/tfjs-backend-wasm). These are compatibility-oriented models, not a claim of current state-of-the-art accuracy.

`npm ci` copies the TensorFlow WASM binaries into `public/wasm`. Detection is lazy-loaded on camera start; MobileNet is lazy-loaded when a reference is added or a saved subject is selected for monitoring. Its direct Google Storage graph URL avoids TF Hub/Kaggle redirects, following the [TensorFlow.js graph-loading example](https://js.tensorflow.org/api/latest/#loadGraphModel). Browser service-worker cache stores downloaded assets. First-time offline inference cannot work. Cache eviction may require redownloading. The browser may choose a CPU path for COCO nonmaximum suppression. WASM runs single-threaded to avoid requiring cross-origin isolation on mobile browsers.

There is no enabled cloud image upload endpoint. `src/lib/ports.ts` defines future inference/storage/account/job ports; adding cloud inference requires an explicit consent UI, sampled-only payloads, validation, ephemeral processing and no default retention. No image is sent to the notification API.

## Evidence and data lifecycle

Guest preferences and events use IndexedDB. Named subjects store a user-assigned name, category and up to five resized reference photos in local IndexedDB with explicit permission. Saved subject photos are automatically embedded again when monitoring starts after refresh. Embeddings remain session-only worker memory. Session-only references still need to be re-added after refresh. Rule changes reset the detection engine.

Clips are opt-in video-only MediaRecorder segments: the active buffer is discarded/restarted every three seconds until a detection, then runs for 3/5/10 seconds after the event. A valid standalone clip includes 0–3 seconds before detection. There is no continuously growing recording. In-memory clips are capped at 12 MB; stopping discards unfinished clips. Closely spaced events share no clip if a previous capture is still completing. WebM is preferred, MP4 is used if available.

Metadata events are always local. Event count is capped at 200. Retention is applied on app opening, every minute while active and when writing events. A closed app cannot perform scheduled deletion. All browser-profile users can access local evidence; app-level encryption at rest is not provided. Exported downloads are outside retention. Delete-all clears guest records and references and stops monitoring; browser permissions and public model caches are managed separately.

## Notification providers

Copy `.env.example` to `.env.local` and restart. All variables are server-only. Blank variables are allowed; malformed variables disable providers rather than exposing partial configuration. GET `/api/notify` returns availability booleans only.

| Channel                      | Required configuration                                                                                                                                                |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Resend email                 | `RESEND_API_KEY`, verified `EMAIL_FROM`, fixed `EMAIL_TO`                                                                                                             |
| Twilio SMS                   | `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, E.164 `TWILIO_SMS_FROM` / `TWILIO_SMS_TO`                                                                                  |
| Official WhatsApp via Twilio | Twilio credentials, `TWILIO_WHATSAPP_FROM` / `TWILIO_WHATSAPP_TO` prefixed `whatsapp:`, approved `TWILIO_CONTENT_SID` template with variable 1 = rule name, 2 = count |

Production also requires exact `APP_ORIGIN`, `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN`. Missing shared rate limiting keeps external channels disabled. Five notification requests per minute are permitted globally. The development server uses a bounded single-process limiter. Fixed destinations prevent arbitrary-recipient relaying. Set `NOTIFICATION_MODE=development` to exercise configured adapters without sending; status explicitly says `development-only`.

Email retries only explicit 429/5xx responses, at most three attempts, with a stable idempotency key. Twilio ambiguous failures are not retried automatically because creating a second paid message could duplicate delivery. “Accepted” means the provider accepted a request, not confirmed inbox/handset delivery. A durable background queue, verified recipient onboarding and status webhooks are future SaaS work. The inline JobRunner is awaited so serverless invocations finish their work.

This is a **single-operator messaging foundation**. Before publicly enabling paid provider credentials, put the deployment behind operator access control or implement authenticated quotas and verified per-user destinations. Camera use remains guest-first and has no such dependency.

## Production deployment

```sh
npm ci
npm run lint
npm run typecheck
npm test
npm run build
npm start
```

Deploy on a Node 24 capable Next.js host with TLS, or use Docker:

```sh
docker build -t stillwatch .
docker run --rm -p 3000:3000 --env-file .env.local stillwatch
```

Docker uses Next’s standalone output, a nonroot runtime, and includes public/WASM/static assets. Supply runtime server secrets through the host’s secret manager. Do not put credentials in `NEXT_PUBLIC_*` variables. Proxy TLS and configure exact `APP_ORIGIN`. The public app currently has no server inference image endpoint, no account system and no database dependency. Set HSTS at the TLS edge after validating your domain setup.

`db/schema.sql` is a PostgreSQL-ready tenant-keyed foundation with RLS enabled and no tenant-facing access grants. It is not connected to the guest app. Add authenticated scoped repositories, RLS policies, migrations, encryption/key management and access auditing before introducing cloud evidence. No auth, billing or team controls are exposed as fake features.

## Verification

```sh
npm run lint
npm run typecheck
npm test
npm audit --audit-level=high
npx playwright install chromium
npm run build
npm run test:e2e
```

Playwright uses a synthetic browser camera for lifecycle tests. Its inference smoke test downloads and executes the real model and embeds a real decoded test image; it does not prove detection accuracy in real scenes. Unit tests use explicit fixture detections to exercise color/count/tracking/stabilization/exit/return/cooldown and provider failure/retry behavior. Complete [the physical-device validation checklist](docs/VALIDATION.md) before launch. CI includes build, lint, strict typing, tests, audit and Chromium E2E checks. Docker execution and live provider delivery require their respective runtimes/credentials and are not implied by unit tests.

## Security and limitations

- CSP, permissions policy, no framing, MIME-sniffing protection and safe React rendering. Production permits inline scripts for Next hydration, a documented CSP tradeoff; use dynamic nonce-based rendering if your deployment requires a stricter script policy.
- Uploaded references require magic-byte/MIME validation, an 8 MB input bound, a pre-decode dimension/header check and 24 MP decode check and a 512 px analysis resize. SVG/HTML is rejected. Dimensions are inspected before decoding and checked again afterward. Browser decoders remain part of the trust boundary; use trusted reference sources.
- Notification requests have a 2 KB streaming read bound, strict schema, same-origin enforcement and no arbitrary user-provided destinations. No secret/image content is logged. Server timeout and provider failures return safe statuses.
- Keep the page visible. Mobile background cameras, lock-screen monitoring and guaranteed push are not available. This app has active-page notifications, **not server Web Push delivery**.
- COCO classes do not include packages. Natural language does not interpret arbitrary clothing, identity or complex spatial semantics.
- Reference matching is **appearance similarity, not verified identity or reliable face recognition**. A cosine score is not a calibrated probability. Similar clothing/background can cause false matches.
- Color estimates can reflect background or illumination. IoU tracking can swap IDs in crowds, or assign new IDs after long occlusion; it does not prove a returning object is the same physical object.
- No emergency or life-safety guarantees. Camera/phone/accuracy/provider tests must be run in the deployment environment.
- Privacy and terms pages are templates requiring operator/legal review before public commercial launch.

## Future SaaS roadmap

Keep guest monitoring independent while adding optional authentication and repository adapters, per-organization projects, billing/usage quotas, verified destinations, durable notification jobs and receipts, opt-in encrypted cloud evidence, explicit-consent sampled cloud inference, Web Push subscriptions, audit trails, webhook/API access, and validated replacement vision models. Remote or covert camera activation is intentionally outside scope.

## Named subjects

Use **Add subject** (or **Subjects** in the sidebar), upload 1–5 tightly cropped photos, enter a subject name and category, confirm permission and save. Choose **Use subject**, then **Start monitoring**. Matching boxes and alerts use your subject name. The library works before camera access. Up to 20 subjects can be saved locally, renamed, updated or deleted. Subject photos persist until explicitly deleted; event retention does not delete subject references. Deleting the selected subject stops monitoring and clears its active embeddings. Delete-all removes the full library. Matching remains appearance similarity within supported object categories, not verified identity.

## Custom objects (power banks, chargers, keys and other items)

Subject category defaults to **Custom object / anything**. Common categories are optional hints. Custom mode bypasses COCO class proposals and searches multi-scale windows across the frame using local spatial color/texture comparison, then verifies up to four diverse candidates with real MobileNet embeddings. Previous matches seed nearby searches for tracking and short occlusion recovery. No power-bank class or category prediction is fabricated. Scores combine measured appearance and embedding similarity and are not calibrated probabilities.

Use tightly cropped photos with visible markings/ports/texture and similar viewing angles. Featureless references produce a detail warning and cannot earn a high appearance score from color alone. Large rotation, scale/view changes, occlusion, reflections, small items and lookalikes can cause misses or false matches. Add multiple views. The bounded four-candidate search prioritizes interactive performance; custom mode is not suitable for exhaustive occupancy counts. Use person/category detection for counting.
