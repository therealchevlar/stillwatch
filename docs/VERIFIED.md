# Verification record

Verified locally on December 17, 2026, using Windows, Node.js 24.19.0 and Chromium 159.0.8154.6.

| Check | Result |
| --- | --- |
| Next.js production build | Passed |
| ESLint | Passed |
| Strict TypeScript | Passed |
| Vitest | 39 tests passed |
| Playwright against standalone production server | 14 tests passed in one final run |
| Automated WCAG A/AA workspace and target-dialog checks | Passed, including Escape and focus restoration |
| Dependency audit | Zero reported vulnerabilities |

Browser tests cover guest rules/preferences/deletion, camera granted/denied/missing, model-download failure, mobile layout/navigation, actual COCO-SSD frame processing, actual MobileNet reference embedding, invalid-image rejection, reference deletion, camera cleanup, notification origin/payload rejection, warm-cache offline inference, opt-in screenshot/clip capture, clip decoding, image download and individual evidence deletion.

Camera input in browser automation is a synthetic browser device. Evidence plumbing uses explicitly labeled fixture detections; a separate inference test executes the actual models without fixtures. These tests do not measure real-scene detection accuracy or validate physical phone cameras.

Unit tests additionally cover text/color/count parsing, track association, stabilization, absence grace, entry/exit/return/cooldown/repeat behavior, reference gating, upload dimension/size checks, provider errors/retry/idempotency, retention, history limits, reference-rule persistence and protection against deleted events being restored by late writes.

Docker was not executed because Docker is unavailable in this environment. No live paid-provider credentials were supplied, so actual inbox/handset delivery was not tested. Complete [VALIDATION.md](VALIDATION.md), configure operator access controls for public paid messaging, and finalize the legal templates before a commercial launch.

Named-subject update: verified photo upload before camera permission, naming, consent, saved local photos, rename/delete, selected-subject deletion stopping the camera, named bounding-box and alert metadata, and automatic reference rehydration through the real MobileNet model after refresh. The final real-model smoke passed in an isolated rerun after the synthetic camera disconnected in the combined run. Reference loading now uses TensorFlow’s direct Google Storage model graph rather than TF Hub redirects.

Custom-object update: the category now defaults to Custom object / anything. A real worker/model test matched a generated textured power-bank-shaped reference at its expected location in a larger frame and rejected a blank frame; no model or detection output was mocked in that test. This is a synthetic image validation, not a claim of measured accuracy on physical power banks. The real inference test runs in a separate fresh browser project to isolate Chromium simulated-camera state. The final full run passed all 14 browser tests.
