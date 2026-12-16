import Link from "next/link";
import { ArrowRight, ScanLine } from "lucide-react";
export default function Guide() {
  return (
    <main className="docs">
      <header>
        <Link href="/" className="brand">
          <ScanLine size={27} />
          stillwatch
        </Link>
        <Link href="/">Back to workspace</Link>
      </header>
      <div className="eyebrow">STILLWATCH FIELD GUIDE</div>
      <h1>A calmer way to keep an eye out.</h1>
      <p>
        Use your phone or laptop camera to watch for objects, count people, and
        get a heads-up when something changes. No account required.
      </p>
      <Link className="button" href="/">
        Open live monitor <ArrowRight size={16} />
      </Link>
      <h2>Start in under a minute</h2>
      <ol>
        <li>Open the live monitor on HTTPS (or localhost for development).</li>
        <li>
          Enable the camera. If denied, open your browser’s site permissions,
          allow camera access, then retry.
        </li>
        <li>
          Create a target using categories, a supported description, a reference
          image, or a frozen camera crop.
        </li>
        <li>
          Test the alarm, choose notifications, and optionally enable
          screenshots or clips.
        </li>
        <li>Keep this page visible and the device awake while monitoring.</li>
      </ol>
      <h2>What the model understands</h2>
      <p>
        COCO-SSD detects general objects such as people, cars, trucks, bicycles,
        dogs, cats, bags, and bottles. Color rules use the dominant color in the
        center of each detected object. Mixed colors, shadows, reflections,
        small objects, occlusion and poor lighting can affect accuracy. Text
        rules are a transparent class/color/count parser, not an open-ended
        language model. Packages and descriptions such as “person wearing a blue
        shirt” are not supported as text semantics.
      </p>
      <h2>Named subjects</h2>
      <p>
        Choose Add subject or Subjects in the workspace. Upload photos, give the
        subject a name, choose its category, confirm permission and save. No
        camera is needed to create a subject. Choose Use subject, then start
        monitoring. Saved photos remain locally until deleted and load
        automatically on your next session. Track labels and alerts use your
        subject name. You can edit or delete subjects from the library.
      </p>
      <h2>Session-only reference comparisons</h2>
      <p>
        Start your camera and wait for the model, then pause analysis to add
        references. Upload one tightly cropped image at a time, up to five JPEG,
        PNG or WebP images. Confirm you have permission. MobileNet compares the
        appearance of detected objects against references entirely on this
        device.
      </p>
      <p>
        “Possible match” is a cosine similarity score, not a probability or a
        verified identity. Similar clothing and backgrounds can produce false
        matches. This is not face identification. Use multiple views and
        validate in your environment. Delete references at any time; stopping or
        refreshing clears them. A reference target must be re-added after
        refresh.
      </p>
      <h2>Events and evidence</h2>
      <p>
        The default is metadata only. Screenshots are captured only when a rule
        triggers and the option is enabled. Clips require a separate opt-in. An
        active MediaRecorder uses a bounded memory buffer; untriggered segments
        are discarded every three seconds. A triggered clip may contain zero to
        three seconds before detection, plus your chosen post-detection
        duration. No microphone audio is captured. Clip support and codec depend
        on the browser.
      </p>
      <p>
        Stopping cancels unfinished clips. Local events are limited to 200, with
        a configurable 1–30 day retention period applied when the app opens,
        checks retention, or writes an event. Closed apps cannot run timed
        deletion. Downloads are outside the app’s retention scope.
      </p>
      <h2 id="browsers">Browser and device support</h2>
      <table>
        <thead>
          <tr>
            <th>Feature</th>
            <th>Desktop Chrome / Edge / Firefox</th>
            <th>Android Chrome</th>
            <th>Safari / iOS</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>Camera and local detection</td>
            <td>Current versions, HTTPS</td>
            <td>Current versions, HTTPS</td>
            <td>
              Current versions with OffscreenCanvas and ImageBitmap; device
              validation required
            </td>
          </tr>
          <tr>
            <td>WASM / CPU worker</td>
            <td>WASM preferred; CPU fallback</td>
            <td>WASM preferred</td>
            <td>Feature checked at startup</td>
          </tr>
          <tr>
            <td>Camera switching / torch</td>
            <td>Available cameras / usually no torch</td>
            <td>Device-dependent rear camera torch</td>
            <td>Device-dependent; unsupported controls hidden</td>
          </tr>
          <tr>
            <td>System notifications</td>
            <td>Permission required</td>
            <td>Permission required</td>
            <td>
              May require home-screen installation and a supported OS; test on
              device
            </td>
          </tr>
          <tr>
            <td>Event clips</td>
            <td>MediaRecorder; WebM preferred</td>
            <td>Device-dependent codecs</td>
            <td>MP4 fallback if exposed</td>
          </tr>
          <tr>
            <td>Background monitoring</td>
            <td>Analysis pauses in hidden tabs</td>
            <td>Not guaranteed</td>
            <td>Not guaranteed</td>
          </tr>
        </tbody>
      </table>
      <p>
        Install via the browser’s install option, or use Share → Add to Home
        Screen on supported iOS devices. Installation does not bypass camera
        suspension. This app supports active-page system notifications; it does
        not include a server Web Push subscription service.
      </p>
      <h2>Offline use</h2>
      <p>
        The service worker caches the application shell, WASM and successfully
        fetched model assets after first use. First-time inference requires
        internet. Browser cache eviction can require another download. External
        email and messaging require connectivity.
      </p>
      <h2 id="providers">Notification provider setup</h2>
      <p>
        Local alerts work without credentials. Operators can copy{" "}
        <code>.env.example</code> to <code>.env.local</code> and configure
        server-only variables. Restart the server after changing them. No
        recipient or secret is accepted from the client.
      </p>
      <h3>Email · Resend</h3>
      <p>
        Verify a sender domain in Resend. Set <code>RESEND_API_KEY</code>,{" "}
        <code>EMAIL_FROM</code>, and the fixed allowlisted <code>EMAIL_TO</code>
        . Email sends use idempotency keys and bounded transient retries.
      </p>
      <h3>SMS · Twilio</h3>
      <p>
        Set <code>TWILIO_ACCOUNT_SID</code>, <code>TWILIO_AUTH_TOKEN</code>,{" "}
        <code>TWILIO_SMS_FROM</code> and <code>TWILIO_SMS_TO</code>, using E.164
        numbers. Complete provider registration and recipient consent
        requirements for your region. Trial accounts have provider restrictions.
      </p>
      <h3>WhatsApp · Official Twilio channel</h3>
      <p>
        Use an approved WhatsApp sender and approved Content Template. Set{" "}
        <code>TWILIO_WHATSAPP_FROM</code> and <code>TWILIO_WHATSAPP_TO</code>{" "}
        with the <code>whatsapp:</code> prefix, plus{" "}
        <code>TWILIO_CONTENT_SID</code>. The template must have variable 1 for
        the rule name and variable 2 for the count. Use only opted-in
        recipients. SMS and WhatsApp are not automatically retried on ambiguous
        failures to avoid duplicate paid messages.
      </p>
      <h3>Production protection</h3>
      <p>
        Set <code>APP_ORIGIN</code> to the exact public origin and configure{" "}
        <code>UPSTASH_REDIS_REST_URL</code> and{" "}
        <code>UPSTASH_REDIS_REST_TOKEN</code>. Without shared rate limiting,
        production external channels stay disabled. All deployments are limited
        to five requests per minute globally. This single-operator integration
        is not a public multitenant messaging relay; add authenticated quotas,
        verified recipients and durable queues before enabling paid channels on
        a public SaaS.
      </p>
      <p>
        To validate adapter flow without sending, use{" "}
        <code>NOTIFICATION_MODE=development</code>. Status will explicitly
        report <code>development-only</code>. A live provider response of
        “accepted” means provider acceptance, not final delivery to the handset
        or inbox.
      </p>
      <h2>Troubleshooting</h2>
      <ul>
        <li>Camera busy: close other camera apps and try again.</li>
        <li>
          Disconnected device: reconnect, select the camera, then restart.
        </li>
        <li>
          Model load failure: check network, model-host access and CSP. Retry
          starting.
        </li>
        <li>
          Low performance: enable low-power mode and reduce processing rate.
        </li>
        <li>
          No alarm: unmute, raise volume and click Test alert to unlock browser
          audio.
        </li>
        <li>
          No notification: check OS and browser permission. On-screen alerts
          remain available.
        </li>
        <li>
          Storage full: download needed evidence, delete old events, and reduce
          retention.
        </li>
      </ul>
      <p>
        <Link href="/legal">Read privacy and terms templates</Link> · Use
        cameras responsibly and with permission.
      </p>
    </main>
  );
}
