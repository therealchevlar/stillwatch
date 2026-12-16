import Link from "next/link";
export default function Legal() {
  return (
    <main className="docs">
      <header>
        <Link className="brand" href="/">
          stillwatch
        </Link>
        <Link href="/">Back to monitor</Link>
      </header>
      <div className="eyebrow">
        OPERATOR TEMPLATES · REVIEW BEFORE PUBLIC LAUNCH
      </div>
      <h1>Privacy & responsible use</h1>
      <p>
        These are product-specific draft templates, not finalized legal advice.
        The deployment operator must add its legal identity, contact address,
        jurisdiction, effective date and applicable rights process before a
        commercial launch.
      </p>
      <h2>Privacy template</h2>
      <p>
        Stillwatch processes sampled camera frames locally in a browser worker.
        We do not receive or store your live video. Downloading the application
        and model assets discloses ordinary network metadata, such as your IP
        address, to the app host and model asset host.
      </p>
      <p>
        Guest rule settings and event metadata are stored in your browser using
        IndexedDB. Optional detection images and clips are stored there only
        when enabled. Evidence is not encrypted at rest by the app. Other users
        of the same browser profile may access it. Retention runs when the app
        is active; exported files must be deleted separately.
      </p>
      <p>
        Saved subject reference photos remain in this browser until the subject
        or all local data is deleted, with explicit permission. Uploaded
        reference images are decoded locally into appearance embeddings held
        only in worker memory. Saved subjects regenerate those embeddings when
        monitoring starts. They are not sent to an identity service, exposed in
        the UI as raw vectors, logged, or retained after stopping. Immediate
        reference deletion is available in target setup. This system does not
        establish anyone’s identity.
      </p>
      <p>
        If you enable email, SMS or WhatsApp, the configured server sends rule
        names and counts to the corresponding provider and the operator’s fixed
        recipient. Do not put personal or sensitive information in rule names.
        Review the provider’s own privacy terms. Provider delivery may involve
        international processing.
      </p>
      <p>
        “Delete all local data” removes guest settings, events, evidence and
        in-memory reference data and stops the camera. It does not revoke
        browser camera permissions, delete separately downloaded files, erase
        provider message records, or clear cached public application/model
        files. Browser site settings can clear those caches and revoke
        permissions.
      </p>
      <h2>Terms template</h2>
      <p>
        Use this product only in places and with images you are authorized to
        monitor or process. Obtain all required notices and permissions. Do not
        use it for covert surveillance, harassment, stalking, sensitive-trait
        inference, remote camera activation, public face-search databases or
        claims of verified identity.
      </p>
      <p>
        Detection and similarity are probabilistic, with false positives and
        missed detections. Tracking IDs are short-lived spatial associations and
        may change or swap after occlusion. This product is an awareness aid,
        not an emergency response, life-safety or guaranteed security service.
        Do not rely on it as the sole safeguard for people or property.
      </p>
      <p>
        Browsers and operating systems may restrict cameras, audio, background
        execution and notifications. Keeping the app installed does not
        guarantee background monitoring. External providers may charge fees,
        reject messages, or delay delivery.
      </p>
      <p>
        The operator must add its service description, support contact, billing
        terms if applicable, local warranty/liability provisions, dispute
        process and governing law before commercial publication. No
        subscriptions or payments are enabled in this version.
      </p>
      <h2>Responsible-use notice</h2>
      <p>
        Keep monitoring visible. Respect people’s privacy. Delete unneeded
        evidence. Verify important events directly. Use reference images with
        explicit permission, and treat all reference outputs as possible
        appearance matches.
      </p>
    </main>
  );
}
