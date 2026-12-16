"use client";
import Image from "next/image";
import { useEffect, useState } from "react";
import {
  ArrowRight,
  Check,
  ImagePlus,
  ShieldCheck,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { subjectCategories, categoryLabel } from "@/lib/vision";
import { validateReference } from "@/lib/images";
import {
  deleteSubject,
  saveSubject,
  subjects,
  type Subject,
} from "@/lib/store";
export function SubjectPhoto({ blob, name }: { blob: Blob; name: string }) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    const u =
      URL.createObjectURL(
        blob,
      ); /* Synchronize a browser-owned blob resource. */
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [blob]);
  return url ? (
    <Image src={url} alt={name} width={256} height={192} unoptimized />
  ) : null;
}
export default function SubjectLibrary({
  selectedId,
  onSelect,
  onDelete,
  onChanged,
}: {
  selectedId?: string;
  onSelect: (s: Subject) => void;
  onDelete: (id: string) => void;
  onChanged: () => void;
}) {
  const [items, setItems] = useState<Subject[]>([]),
    [name, setName] = useState(""),
    [object, setObject] = useState("custom object"),
    [photos, setPhotos] = useState<Blob[]>([]),
    [consent, setConsent] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [edit, setEdit] = useState<Subject | null>(null);
  useEffect(() => {
    void subjects()
      .then(setItems)
      .catch(() => setError("Local subjects could not be loaded."));
  }, []);
  const refresh = async () => {
    setItems(await subjects());
    onChanged();
  };
  const reset = () => {
    setEdit(null);
    setName("");
    setObject("custom object");
    setPhotos([]);
    setConsent(false);
  };
  return (
    <div className="modal-body subject-library">
      <div className="subject-intro">
        <span className="target-icon">
          <ImagePlus size={23} />
        </span>
        <div>
          <h3>Give a familiar face or object a name.</h3>
          <p>
            Upload photos now, then select the subject whenever you monitor.
          </p>
        </div>
      </div>
      {items.length > 0 && (
        <div className="subject-grid">
          {items.map((s) => (
            <article
              className={`subject-card ${selectedId === s.id ? "selected" : ""}`}
              key={s.id}
            >
              <SubjectPhoto
                blob={s.photos[0]}
                name={`Reference for ${s.name}`}
              />
              <div className="subject-card-body">
                <h3>
                  {s.name}
                  {selectedId === s.id && <Check size={14} />}
                </h3>
                <small>
                  {categoryLabel(s.object)} · {s.photos.length} photo
                  {s.photos.length === 1 ? "" : "s"}
                </small>
                <div className="subject-card-actions">
                  <button
                    className="button secondary"
                    onClick={() => onSelect(s)}
                  >
                    Use subject <ArrowRight size={13} />
                  </button>
                  <button
                    className="text-button"
                    onClick={() => {
                      setEdit(s);
                      setName(s.name);
                      setObject(s.object);
                      setPhotos(s.photos);
                      setConsent(true);
                    }}
                  >
                    Edit
                  </button>
                  <button
                    className="icon-button danger-text"
                    aria-label={`Delete subject ${s.name}`}
                    onClick={async () => {
                      try {
                        await deleteSubject(s.id);
                        onDelete(s.id);
                        if (edit?.id === s.id) reset();
                        await refresh();
                      } catch {
                        setError("Could not delete this subject.");
                      }
                    }}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
      <form
        className="subject-form"
        onSubmit={async (e) => {
          e.preventDefault();
          setError("");
          setBusy(true);
          try {
            if (!consent)
              throw new Error("Confirm permission before saving this subject.");
            const subject: Subject = {
              id: edit?.id ?? crypto.randomUUID(),
              name: name.trim(),
              object,
              photos,
              consentedAt: Date.now(),
              createdAt: edit?.createdAt ?? Date.now(),
            };
            await saveSubject(subject);
            await refresh();
            reset();
          } catch (ex) {
            setError((ex as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <div className="subject-form-heading">
          <h3>{edit ? "Edit subject" : "Add a subject"}</h3>
          {edit && (
            <button type="button" className="text-button" onClick={reset}>
              Cancel editing
            </button>
          )}
        </div>
        <div className="form-grid">
          <label className="field">
            Subject name
            <input
              required
              maxLength={60}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. My power bank, Alex, My backpack"
            />
          </label>
          <label className="field">
            Subject category
            <select
              aria-label="Subject category"
              value={object}
              onChange={(e) => setObject(e.target.value)}
            >
              {subjectCategories.map((c) => (
                <option key={c} value={c}>
                  {categoryLabel(c)}
                </option>
              ))}
            </select>
          </label>
        </div>
        <p className="inline-note">
          {object === "custom object"
            ? "For power banks, keys, chargers, packages or other items, keep Custom object / anything. The app searches for the uploaded appearance across the frame. Crop closely around the item; similar angles and good lighting work best. This can be slower and similar-looking items may match."
            : "This category helps locate the subject before comparing its appearance with your photos."}
        </p>
        <label className="upload-area">
          <Upload size={23} />
          <strong>
            {busy ? "Preparing photos…" : "Upload subject photos"}
          </strong>
          <span>
            1–5 tightly cropped photos · JPEG, PNG or WebP · 8 MB each
          </span>
          <input
            aria-label="Subject photos"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            multiple
            disabled={busy || photos.length >= 5}
            onChange={async (e) => {
              const files = Array.from(e.target.files ?? []);
              e.target.value = "";
              setError("");
              setBusy(true);
              try {
                if (files.length + photos.length > 5)
                  throw new Error("Choose up to five photos per subject.");
                const decoded: Blob[] = [];
                for (const file of files) {
                  await validateReference(file);
                  const original = await createImageBitmap(file);
                  try {
                    const scale = Math.min(
                      1,
                      512 / Math.max(original.width, original.height),
                    );
                    const c = document.createElement("canvas");
                    c.width = Math.max(1, Math.round(original.width * scale));
                    c.height = Math.max(1, Math.round(original.height * scale));
                    c.getContext("2d")!.drawImage(
                      original,
                      0,
                      0,
                      c.width,
                      c.height,
                    );
                    const blob = await new Promise<Blob | null>((r) =>
                      c.toBlob(r, "image/jpeg", 0.85),
                    );
                    if (!blob) throw new Error("Photo could not be decoded.");
                    decoded.push(blob);
                  } finally {
                    original.close();
                  }
                }
                setPhotos((p) => [...p, ...decoded]);
              } catch (ex) {
                setError((ex as Error).message);
              } finally {
                setBusy(false);
              }
            }}
          />
        </label>
        {photos.length > 0 && (
          <div className="subject-photo-strip">
            {photos.map((p, i) => (
              <div key={i}>
                <SubjectPhoto blob={p} name={`Subject photo ${i + 1}`} />
                <button
                  type="button"
                  aria-label={`Remove subject photo ${i + 1}`}
                  onClick={() => setPhotos((p) => p.filter((_, n) => n !== i))}
                >
                  <X size={13} />
                </button>
              </div>
            ))}
          </div>
        )}
        <label className="consent">
          <input
            type="checkbox"
            checked={consent}
            onChange={(e) => setConsent(e.target.checked)}
          />
          <span>
            I have permission to use these photos and monitor this subject. Save
            these reference photos on this browser so I can use this subject
            again.
          </span>
        </label>
        <div className="inline-note">
          <ShieldCheck size={15} /> Saved photos stay on this device until you
          delete the subject or all local data. Matching reports possible visual
          similarity; a name is your label and does not verify identity.
          Categories are optional hints; custom objects use visual reference
          search.
        </div>
        {error && (
          <div className="message error" role="alert">
            {error}
          </div>
        )}
        <button
          className="button full"
          type="submit"
          disabled={busy || !name.trim() || !photos.length || !consent}
        >
          <Check size={16} />
          {busy ? "Preparing…" : edit ? "Save subject changes" : "Save subject"}
        </button>
      </form>
    </div>
  );
}
