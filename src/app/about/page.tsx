import Link from "next/link";
import {
  ArrowRight,
  Camera,
  LockKeyhole,
  ScanLine,
  ShieldCheck,
  Target,
} from "lucide-react";
export default function About() {
  return (
    <main className="docs">
      <header>
        <Link href="/" className="brand">
          <ScanLine size={28} />
          stillwatch
        </Link>
        <Link href="/guide">How it works</Link>
      </header>
      <section className="hero">
        <div className="eyebrow">YOUR SPACE. YOUR PEACE OF MIND.</div>
        <h1>
          A thoughtful extra
          <br />
          set of eyes.
        </h1>
        <p>
          Know when someone arrives. Watch for the dog by the door. Keep an eye
          on how busy your shop is. Turn the camera you already own into a
          private visual monitor.
        </p>
        <Link href="/" className="button">
          <Camera size={17} />
          Start monitoring <ArrowRight size={17} />
        </Link>
        <p className="muted">
          No account. No continuous recording. On your device.
        </p>
      </section>
      <div className="privacy-cards">
        <article>
          <Camera size={25} />
          <h3>Connect your camera</h3>
          <p>
            Your phone or laptop is all you need. Give permission and keep the
            page open.
          </p>
        </article>
        <article>
          <Target size={25} />
          <h3>Choose what matters</h3>
          <p>
            Detect an object, match its color, count people, or compare a
            reference.
          </p>
        </article>
        <article>
          <ShieldCheck size={25} />
          <h3>Get a quiet heads-up</h3>
          <p>
            A sound, an on-screen alert, or an optional local screenshot. You
            choose.
          </p>
        </article>
      </div>
      <h2>
        <LockKeyhole size={22} /> A private space should stay private.
      </h2>
      <p>
        We process video on your device, without uploading your live feed.
        Evidence capture is off until you turn it on. No identity databases, no
        hidden camera activation, no sensitive-trait inference.
      </p>
      <p>
        Detections are probabilistic and can be missed. Reference comparisons
        measure visual appearance and do not verify identity. Monitoring
        requires the page to remain visible and your device to stay active.
      </p>
      <Link className="button secondary" href="/guide">
        Explore the field guide <ArrowRight size={15} />
      </Link>
    </main>
  );
}
