import React, { useEffect, useRef, useState } from "react";
import { RotateCw, ZoomIn, Check, X, Sliders } from "lucide-react";

const ASPECT_RATIOS = [
  { id: "original", label: "Original", ratio: null },
  { id: "1:1", label: "Square (1:1)", ratio: 1 },
  { id: "4:5", label: "Portrait (4:5)", ratio: 4 / 5 },
  { id: "16:9", label: "Landscape (16:9)", ratio: 16 / 9 },
];

const FILTERS = [
  { id: "none", label: "Original", brightness: 100, contrast: 100, saturate: 100 },
  { id: "mono", label: "Mono", brightness: 102, contrast: 118, saturate: 0 },
  { id: "warm", label: "Warm", brightness: 105, contrast: 106, saturate: 122 },
  { id: "crisp", label: "Crisp", brightness: 103, contrast: 120, saturate: 110 },
];

export default function ImageEditorModal({ isOpen, imageUrl, onClose, onSave }) {
  const canvasRef = useRef(null);
  const imgRef = useRef(null);
  const [aspectId, setAspectId] = useState("original");
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [brightness, setBrightness] = useState(100);
  const [contrast, setContrast] = useState(100);
  const [saturate, setSaturate] = useState(100);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!isOpen || !imageUrl) return;
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      imgRef.current = img;
      drawCanvas();
    };
    img.src = imageUrl;
  }, [isOpen, imageUrl]);

  useEffect(() => {
    if (isOpen && imgRef.current) {
      drawCanvas();
    }
  }, [aspectId, zoom, rotation, brightness, contrast, saturate]);

  const drawCanvas = () => {
    const canvas = canvasRef.current;
    const img = imgRef.current;
    if (!canvas || !img) return;

    const isRotatedOdd = rotation % 180 !== 0;
    const srcW = isRotatedOdd ? img.height : img.width;
    const srcH = isRotatedOdd ? img.width : img.height;

    const selected = ASPECT_RATIOS.find((a) => a.id === aspectId);
    const targetRatio = selected?.ratio || srcW / srcH;

    const maxOut = 1080;
    let outW = maxOut;
    let outH = Math.round(maxOut / targetRatio);
    if (outH > maxOut) {
      outH = maxOut;
      outW = Math.round(maxOut * targetRatio);
    }

    canvas.width = outW;
    canvas.height = outH;

    const ctx = canvas.getContext("2d");
    ctx.clearRect(0, 0, outW, outH);
    ctx.save();
    ctx.filter = `brightness(${brightness}%) contrast(${contrast}%) saturate(${saturate}%)`;
    ctx.translate(outW / 2, outH / 2);
    ctx.rotate((rotation * Math.PI) / 180);

    const coverScale = Math.max(outW / srcW, outH / srcH) * zoom;
    const drawW = img.width * coverScale;
    const drawH = img.height * coverScale;
    ctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
    ctx.restore();
  };

  if (!isOpen) return null;

  const handleApply = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    setSaving(true);
    canvas.toBlob(
      async (blob) => {
        try {
          if (blob && onSave) {
            const file = new File([blob], `edited_${Date.now()}.jpg`, { type: "image/jpeg" });
            await onSave(file);
          }
          onClose();
        } finally {
          setSaving(false);
        }
      },
      "image/jpeg",
      0.88
    );
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="w-full max-w-2xl rounded-3xl bg-white p-5 shadow-2xl space-y-4">
        <div className="flex items-center justify-between border-b border-[#ece8de] pb-3">
          <div className="flex items-center gap-2">
            <Sliders className="h-4 w-4 text-[#18181b]" />
            <h3 className="text-[15px] font-bold text-[#18181b]">Edit Image</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close image editor"
            className="rounded-full p-1.5 text-neutral-500 hover:bg-neutral-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex items-center justify-center rounded-2xl bg-[#111114] p-3 max-h-[340px] overflow-hidden">
          <canvas ref={canvasRef} className="max-h-[310px] max-w-full rounded-xl object-contain" />
        </div>

        {/* Aspect Ratio & Rotate */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-1.5">
            {ASPECT_RATIOS.map((ar) => (
              <button
                key={ar.id}
                type="button"
                onClick={() => setAspectId(ar.id)}
                className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                  aspectId === ar.id ? "bg-black text-white" : "bg-[#f4f2ee] text-[#3f3f46]"
                }`}
              >
                {ar.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => setRotation((r) => (r + 90) % 360)}
            className="flex items-center gap-1.5 rounded-full bg-[#f4f2ee] px-3 py-1 text-xs font-semibold text-[#18181b] hover:bg-[#e8e4da]"
          >
            <RotateCw className="h-3.5 w-3.5" />
            <span>Rotate 90°</span>
          </button>
        </div>

        {/* Filter Presets */}
        <div className="flex flex-wrap gap-1.5">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => {
                setBrightness(f.brightness);
                setContrast(f.contrast);
                setSaturate(f.saturate);
              }}
              className="rounded-full border border-[#ece8de] px-3 py-1 text-xs font-medium hover:bg-[#f4f2ee]"
            >
              {f.label}
            </button>
          ))}
        </div>

        {/* Sliders */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          <label className="space-y-1">
            <span className="flex items-center gap-1 font-medium text-[#71717a]">
              <ZoomIn className="h-3 w-3" /> Zoom ({zoom.toFixed(1)}x)
            </span>
            <input
              type="range"
              min="1"
              max="2.5"
              step="0.1"
              value={zoom}
              onChange={(e) => setZoom(parseFloat(e.target.value))}
              className="w-full"
            />
          </label>
          <label className="space-y-1">
            <span className="font-medium text-[#71717a]">Brightness ({brightness}%)</span>
            <input
              type="range"
              min="60"
              max="150"
              value={brightness}
              onChange={(e) => setBrightness(parseInt(e.target.value, 10))}
              className="w-full"
            />
          </label>
          <label className="space-y-1">
            <span className="font-medium text-[#71717a]">Contrast ({contrast}%)</span>
            <input
              type="range"
              min="60"
              max="150"
              value={contrast}
              onChange={(e) => setContrast(parseInt(e.target.value, 10))}
              className="w-full"
            />
          </label>
          <label className="space-y-1">
            <span className="font-medium text-[#71717a]">Saturation ({saturate}%)</span>
            <input
              type="range"
              min="0"
              max="180"
              value={saturate}
              onChange={(e) => setSaturate(parseInt(e.target.value, 10))}
              className="w-full"
            />
          </label>
        </div>

        <div className="flex justify-end gap-2 pt-2 border-t border-[#ece8de]">
          <button
            type="button"
            onClick={onClose}
            className="rounded-full border border-[#ece8de] px-4 py-2 text-xs font-semibold text-[#3f3f46]"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={handleApply}
            className="flex items-center gap-1.5 rounded-full bg-black px-5 py-2 text-xs font-semibold text-white hover:bg-neutral-800 disabled:opacity-50"
          >
            <Check className="h-3.5 w-3.5" />
            <span>{saving ? "Saving..." : "Apply Edit"}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
