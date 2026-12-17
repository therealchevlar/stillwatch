"use client";
import Image from "next/image";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  Camera,
  Check,
  Crop,
  ImagePlus,
  RotateCcw,
  ShieldCheck,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { subjectCategories, categoryLabel, type Track } from "@/lib/vision";
import {
  cropBlobToReference,
  validateReference,
  type NormalizedCrop,
} from "@/lib/images";
import {
  deleteSubject,
  saveSubject,
  subjects,
  type Subject,
} from "@/lib/store";

export type LiveFrameSnapshot = {
  blob: Blob;
  width: number;
  height: number;
  mirrored: boolean;
  tracks: Track[];
};

export function SubjectPhoto({
  blob,
  name,
  width = 256,
  height = 192,
  className,
}: {
  blob: Blob;
  name: string;
  width?: number;
  height?: number;
  className?: string;
}) {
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
    <Image
      src={url}
      alt={name}
      width={width}
      height={height}
      className={className}
      unoptimized
    />
  ) : null;
}

export function FrameCropper({
  frame,
  crop,
  onChange,
}: {
  frame: LiveFrameSnapshot;
  crop: NormalizedCrop | null;
  onChange: (crop: NormalizedCrop | null) => void;
}) {
  const stageRef = useRef<HTMLDivElement>(null);
  const dragStart = useRef<{ x: number; y: number } | null>(null);

  const pointFromEvent = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = stageRef.current?.getBoundingClientRect();
    if (!rect || !rect.width || !rect.height) return { x: 0, y: 0 };
    return {
      x: Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)),
      y: Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height)),
    };
  };

  return (
    <div className="frame-cropper">
      <div className="crop-chips">
        <span className="crop-hint">
          <Crop size={13} />
          {crop
            ? "Cropped region selected"
            : "Drag across the image to crop tightly, or keep full frame"}
        </span>
        {crop && (
          <button
            type="button"
            className="cal-chip"
            onClick={() => onChange(null)}
          >
            <RotateCcw size={12} /> Full frame
          </button>
        )}
        {frame.tracks.slice(0, 5).map((t) => {
          const [bx, by, bw, bh] = t.bbox;
          return (
            <button
              type="button"
              key={t.id}
              className="cal-chip"
              onClick={() =>
                onChange({
                  x: Math.max(0, Math.min(1, bx / frame.width)),
                  y: Math.max(0, Math.min(1, by / frame.height)),
                  w: Math.max(0.05, Math.min(1, bw / frame.width)),
                  h: Math.max(0.05, Math.min(1, bh / frame.height)),
                })
              }
            >
              Crop: {t.class} ({Math.round(t.score * 100)}%)
            </button>
          );
        })}
      </div>
      <div
        ref={stageRef}
        className="crop-stage"
        style={{ aspectRatio: `${frame.width}/${frame.height}` }}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          const p = pointFromEvent(e);
          dragStart.current = p;
          onChange({ x: p.x, y: p.y, w: 0.01, h: 0.01 });
        }}
        onPointerMove={(e) => {
          if (!dragStart.current) return;
          const p = pointFromEvent(e);
          const x = Math.min(dragStart.current.x, p.x);
          const y = Math.min(dragStart.current.y, p.y);
          const w = Math.abs(p.x - dragStart.current.x);
          const h = Math.abs(p.y - dragStart.current.y);
          onChange({ x, y, w, h });
        }}
        onPointerUp={() => {
          if (!dragStart.current) return;
          dragStart.current = null;
          if (crop && (crop.w < 0.04 || crop.h < 0.04)) {
            onChange(null);
          }
        }}
        onPointerCancel={() => {
          dragStart.current = null;
        }}
      >
        <SubjectPhoto
          blob={frame.blob}
          name="Captured camera frame"
          width={frame.width}
          height={frame.height}
          className="crop-image"
        />
        {crop && (
          <div
            className="crop-rect"
            style={{
              left: `${crop.x * 100}%`,
              top: `${crop.y * 100}%`,
              width: `${crop.w * 100}%`,
              height: `${crop.h * 100}%`,
            }}
          />
        )}
      </div>
    </div>
  );
}

export default function SubjectLibrary({
  selectedId,
  onSelect,
  onDelete,
  onChanged,
  liveActive,
  liveDeviceId,
  captureLiveFrame,
  getLiveStream,
}: {
  selectedId?: string;
  onSelect: (s: Subject) => void;
  onDelete: (id: string) => void;
  onChanged: () => void;
  liveActive?: boolean;
  liveDeviceId?: string;
  captureLiveFrame?: () => Promise<LiveFrameSnapshot | null>;
  getLiveStream?: () => MediaStream | null;
}) {
  const [items, setItems] = useState<Subject[]>([]),
    [name, setName] = useState(""),
    [object, setObject] = useState("custom object"),
    [photos, setPhotos] = useState<Blob[]>([]),
    [consent, setConsent] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [edit, setEdit] = useState<Subject | null>(null),
    [camOpen, setCamOpen] = useState(false),
    [camLoading, setCamLoading] = useState(false),
    [snapped, setSnapped] = useState<LiveFrameSnapshot | null>(null),
    [crop, setCrop] = useState<NormalizedCrop | null>(null);

  const camVideoRef = useRef<HTMLVideoElement | null>(null);
  const ownStreamRef = useRef<MediaStream | null>(null);

  const closeInlineCamera = useCallback(() => {
    if (ownStreamRef.current) {
      ownStreamRef.current.getTracks().forEach((t) => t.stop());
      ownStreamRef.current = null;
    }
    if (camVideoRef.current) {
      camVideoRef.current.srcObject = null;
    }
    setCamOpen(false);
    setCamLoading(false);
    setSnapped(null);
    setCrop(null);
  }, []);

  useEffect(() => {
    void subjects()
      .then(setItems)
      .catch(() => setError("Local subjects could not be loaded."));
    return () => {
      if (ownStreamRef.current) {
        ownStreamRef.current.getTracks().forEach((t) => t.stop());
        ownStreamRef.current = null;
      }
    };
  }, []);

  const attachMiniVideo = useCallback(
    (el: HTMLVideoElement | null) => {
      camVideoRef.current = el;
      if (!el || !camOpen) return;
      const activeStream = ownStreamRef.current ?? getLiveStream?.() ?? null;
      if (activeStream && el.srcObject !== activeStream) {
        el.srcObject = activeStream;
        void el.play().catch(() => {});
      }
    },
    [camOpen, getLiveStream],
  );

  const openInlineCamera = async () => {
    setError("");
    setSnapped(null);
    setCrop(null);
    const shared = liveActive ? getLiveStream?.() : null;
    if (shared) {
      setCamOpen(true);
      return;
    }
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      setError("Camera capture requires HTTPS or localhost.");
      return;
    }
    setCamLoading(true);
    setCamOpen(true);
    try {
      const s = await navigator.mediaDevices.getUserMedia({
        video: liveDeviceId
          ? { deviceId: { ideal: liveDeviceId } }
          : { facingMode: "environment" },
        audio: false,
      });
      ownStreamRef.current = s;
      if (camVideoRef.current) {
        camVideoRef.current.srcObject = s;
        await camVideoRef.current.play().catch(() => {});
      }
    } catch {
      closeInlineCamera();
      setError(
        "Camera permission was denied or no camera is available right now.",
      );
    } finally {
      setCamLoading(false);
    }
  };

  const snapFromInlineCamera = async () => {
    setError("");
    setCrop(null);
    if (liveActive && captureLiveFrame && !ownStreamRef.current) {
      const frame = await captureLiveFrame();
      if (frame) {
        setSnapped(frame);
        return;
      }
    }
    const v = camVideoRef.current;
    if (!v || !v.videoWidth || !v.videoHeight) {
      setError("Wait a moment for the camera image to appear.");
      return;
    }
    const c = document.createElement("canvas");
    c.width = v.videoWidth;
    c.height = v.videoHeight;
    c.getContext("2d")!.drawImage(v, 0, 0, c.width, c.height);
    const blob = await new Promise<Blob | null>((r) =>
      c.toBlob(r, "image/jpeg", 0.9),
    );
    if (!blob) {
      setError("Could not capture camera frame.");
      return;
    }
    setSnapped({
      blob,
      width: c.width,
      height: c.height,
      mirrored: false,
      tracks: [],
    });
  };

  const addSnappedPhoto = async () => {
    if (!snapped) return;
    setError("");
    setBusy(true);
    try {
      if (photos.length >= 5)
        throw new Error("Choose up to five photos per subject.");
      const refBlob = await cropBlobToReference(snapped.blob, crop, 512);
      setPhotos((p) => [...p, refBlob]);
      setSnapped(null);
      setCrop(null);
      if (photos.length + 1 >= 5) closeInlineCamera();
    } catch (ex) {
      setError((ex as Error).message);
    } finally {
      setBusy(false);
    }
  };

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
    closeInlineCamera();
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
            Upload photos or capture them live from your camera, then select the
            subject whenever you monitor.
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
        <div className="subject-source-grid">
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
                    decoded.push(await cropBlobToReference(file, null, 512));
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
          <button
            type="button"
            className="upload-area camera-capture-box"
            disabled={busy || photos.length >= 5}
            onClick={() => {
              if (camOpen) closeInlineCamera();
              else void openInlineCamera();
            }}
          >
            <Camera size={23} />
            <strong>
              {camOpen ? "Close camera capture" : "Capture from camera"}
            </strong>
            <span>
              {liveActive
                ? "Snap & crop straight from the live monitor camera"
                : "Open your camera to snap 1–5 live photos"}
            </span>
          </button>
        </div>

        {camOpen && (
          <div className="subject-cam-panel">
            {!snapped ? (
              <>
                <div className="subject-cam-stage">
                  <video
                    ref={attachMiniVideo}
                    autoPlay
                    muted
                    playsInline
                    aria-label="Subject capture camera preview"
                  />
                  {camLoading && (
                    <div className="subject-cam-loading">
                      Connecting camera…
                    </div>
                  )}
                </div>
                <div className="subject-cam-actions">
                  <button
                    type="button"
                    className="button"
                    disabled={camLoading}
                    onClick={() => void snapFromInlineCamera()}
                  >
                    <Camera size={15} />
                    Snap photo
                  </button>
                  <button
                    type="button"
                    className="button secondary"
                    onClick={closeInlineCamera}
                  >
                    Cancel
                  </button>
                </div>
              </>
            ) : (
              <>
                <FrameCropper frame={snapped} crop={crop} onChange={setCrop} />
                <div className="subject-cam-actions">
                  <button
                    type="button"
                    className="button"
                    disabled={busy || photos.length >= 5}
                    onClick={() => void addSnappedPhoto()}
                  >
                    <Check size={15} />
                    {crop ? "Add cropped photo" : "Add photo"}
                  </button>
                  <button
                    type="button"
                    className="button secondary"
                    onClick={() => {
                      setSnapped(null);
                      setCrop(null);
                    }}
                  >
                    <RotateCcw size={14} />
                    Retake
                  </button>
                  <button
                    type="button"
                    className="button secondary"
                    onClick={closeInlineCamera}
                  >
                    Done
                  </button>
                </div>
              </>
            )}
          </div>
        )}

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
