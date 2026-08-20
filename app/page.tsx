"use client";

import { useRef, useState } from "react";

type Advice = {
  object: string;
  destination: string;
  reason: string;
};

type TapMarker = { xPct: number; yPct: number } | null;

export default function Home() {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);

  const [imageDataUrl, setImageDataUrl] = useState<string | null>(null);
  const [marker, setMarker] = useState<TapMarker>(null);
  const [advice, setAdvice] = useState<Advice | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function handlePickClick() {
    fileInputRef.current?.click();
  }

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setAdvice(null);
    setError(null);
    setMarker(null);

    const reader = new FileReader();
    reader.onload = () => {
      setImageDataUrl(reader.result as string);
    };
    reader.readAsDataURL(file);

    // allow re-selecting the same file later
    e.target.value = "";
  }

  function handleReset() {
    setImageDataUrl(null);
    setMarker(null);
    setAdvice(null);
    setError(null);
  }

  async function handleImageTap(e: React.MouseEvent<HTMLImageElement>) {
    const img = imgRef.current;
    if (!img || loading) return;

    const rect = img.getBoundingClientRect();
    const tapX = e.clientX - rect.left;
    const tapY = e.clientY - rect.top;

    // Because the image uses object-fit: contain, the rendered image may be
    // letterboxed inside its box. Work out the actual drawn image rectangle
    // so tap coordinates map to the real photo, not the empty padding.
    const naturalW = img.naturalWidth;
    const naturalH = img.naturalHeight;
    const boxW = rect.width;
    const boxH = rect.height;

    const scale = Math.min(boxW / naturalW, boxH / naturalH);
    const drawnW = naturalW * scale;
    const drawnH = naturalH * scale;
    const offsetX = (boxW - drawnW) / 2;
    const offsetY = (boxH - drawnH) / 2;

    const xWithinImage = tapX - offsetX;
    const yWithinImage = tapY - offsetY;

    // Ignore taps that land on the letterbox padding, not the photo itself.
    if (
      xWithinImage < 0 ||
      yWithinImage < 0 ||
      xWithinImage > drawnW ||
      yWithinImage > drawnH
    ) {
      return;
    }

    const xPct = xWithinImage / drawnW; // 0..1, left→right
    const yPct = yWithinImage / drawnH; // 0..1, top→bottom

    setMarker({ xPct: tapX / boxW, yPct: tapY / boxH });
    setAdvice(null);
    setError(null);
    setLoading(true);

    try {
      const res = await fetch("/api/tidy", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          image: imageDataUrl,
          x: xPct,
          y: yPct,
        }),
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data?.error || "Something went wrong reading that spot.");
      }

      setAdvice(data);
    } catch (err: any) {
      setError(err.message || "Couldn't get advice for that spot. Try tapping again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="app-shell">
      <div className="top-bar">
        <div className="brand">
          Tidy<span>Tap</span>
        </div>
        <div className="tag">Tap · Identify · Sort</div>
      </div>

      <div className="stage">
        {!imageDataUrl && (
          <div className="empty-state">
            <div className="ring">📷</div>
            <h1>Photograph the mess</h1>
            <p>
              Take a photo of a cluttered space, then tap any object in it to
              find out where it belongs.
            </p>
          </div>
        )}

        {imageDataUrl && (
          <img
            ref={imgRef}
            src={imageDataUrl}
            alt="Room to tidy"
            onClick={handleImageTap}
          />
        )}

        {marker && (
          <div
            className="tap-marker"
            style={{
              left: `${marker.xPct * 100}%`,
              top: `${marker.yPct * 100}%`,
            }}
          />
        )}

        {loading && (
          <div className="status-line">
            <div className="spinner" />
            <span>Looking at that spot…</span>
          </div>
        )}

        {error && !loading && <div className="error-line">{error}</div>}
      </div>

      <div className="controls">
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          onChange={handleFileChange}
        />
        <button className="btn btn-primary" onClick={handlePickClick}>
          {imageDataUrl ? "Retake photo" : "Take / choose photo"}
        </button>
        {imageDataUrl && (
          <button className="btn btn-secondary" onClick={handleReset}>
            Clear
          </button>
        )}
      </div>

      {advice && (
        <div
          className="overlay-backdrop"
          onClick={() => setAdvice(null)}
        >
          <div className="advice-card" onClick={(e) => e.stopPropagation()}>
            <div className="handle" />
            <div className="row">
              <div>
                <p className="object-name">Identified</p>
                <h2>{advice.object}</h2>
              </div>
              <button className="close-x" onClick={() => setAdvice(null)} aria-label="Close">
                ✕
              </button>
            </div>
            <div className="destination">
              <span className="arrow">→</span>
              <span>{advice.destination}</span>
            </div>
            <p className="reason">{advice.reason}</p>
            <p className="meta">Tap elsewhere in the photo to check another object.</p>
          </div>
        </div>
      )}
    </div>
  );
}
