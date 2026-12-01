import React, { useEffect, useRef, useState } from "react";
import type { AttentionRegion, ColormapType, ViewportLayer } from "../types";

interface GradCamCanvasProps {
  imageUrl: string;
  layer: ViewportLayer;
  colormap: ColormapType;
  opacity: number;
  attentionRegions?: AttentionRegion[];
  isLeaf?: boolean;
}

function colormapRGB(t: number, map: ColormapType): [number, number, number] {
  const v = Math.max(0, Math.min(1, t));
  if (map === "botanical") {
    if (v < 0.35) {
      const k = v / 0.35;
      return [Math.round(20 + 25 * k), Math.round(90 + 70 * k), Math.round(70 + 30 * k)];
    }
    if (v < 0.7) {
      const k = (v - 0.35) / 0.35;
      return [Math.round(45 + 195 * k), Math.round(160 + 20 * k), Math.round(100 - 70 * k)];
    }
    const k = (v - 0.7) / 0.3;
    return [Math.round(240 - 15 * k), Math.round(180 - 125 * k), Math.round(30 + 15 * k)];
  }
  if (map === "viridis") {
    if (v < 0.33) {
      const k = v / 0.33;
      return [Math.round(68 - 19 * k), Math.round(1 + 103 * k), Math.round(84 + 58 * k)];
    }
    if (v < 0.66) {
      const k = (v - 0.33) / 0.33;
      return [Math.round(49 + 41 * k), Math.round(104 + 80 * k), Math.round(142 - 42 * k)];
    }
    const k = (v - 0.66) / 0.34;
    return [Math.round(90 + 163 * k), Math.round(184 + 47 * k), Math.round(100 - 63 * k)];
  }
  const r = Math.max(0, Math.min(1, 1.5 - Math.abs(4 * v - 3)));
  const g = Math.max(0, Math.min(1, 1.5 - Math.abs(4 * v - 2)));
  const b = Math.max(0, Math.min(1, 1.5 - Math.abs(4 * v - 1)));
  return [Math.round(r * 255), Math.round(g * 255), Math.round(b * 255)];
}

function rgbToHsv(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;
  let h = 0;
  if (d !== 0) {
    if (max === rn) h = ((gn - bn) / d) % 6;
    else if (max === gn) h = (bn - rn) / d + 2;
    else h = (rn - gn) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  const s = max === 0 ? 0 : d / max;
  return [h, s, max];
}

export const GradCamCanvas: React.FC<GradCamCanvasProps> = ({
  imageUrl,
  layer,
  colormap,
  opacity,
  attentionRegions = [],
  isLeaf = true,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [dimensions, setDimensions] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const [maskedLeafPct, setMaskedLeafPct] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      if (cancelled || !canvasRef.current) return;
      const canvas = canvasRef.current;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      const targetW = 512;
      const aspect = img.naturalHeight / Math.max(1, img.naturalWidth);
      const targetH = Math.round(targetW * aspect);

      canvas.width = targetW;
      canvas.height = targetH;
      setDimensions({ w: img.naturalWidth, h: img.naturalHeight });

      ctx.clearRect(0, 0, targetW, targetH);
      ctx.drawImage(img, 0, 0, targetW, targetH);

      if (layer === "masked_leaf") {
        const imgData = ctx.getImageData(0, 0, targetW, targetH);
        const data = imgData.data;
        let keptPixels = 0;
        const total = targetW * targetH;

        for (let i = 0; i < data.length; i += 4) {
          const [h, s, v] = rgbToHsv(data[i], data[i + 1], data[i + 2]);
          const isGreenYellow = h >= 35 && h <= 175 && s >= 0.14 && v >= 0.12;
          const isNecroticLesion = h >= 10 && h < 38 && s >= 0.18 && v >= 0.08 && v <= 0.85;
          if (isGreenYellow || isNecroticLesion) {
            keptPixels++;
          } else {
            data[i] = 224;
            data[i + 1] = 232;
            data[i + 2] = 228;
          }
        }
        ctx.putImageData(imgData, 0, 0);
        setMaskedLeafPct(Math.round((keptPixels / total) * 100));
      } else {
        setMaskedLeafPct(null);
      }

      if (layer === "gradcam" && isLeaf && attentionRegions.length > 0) {
        const imgData = ctx.getImageData(0, 0, targetW, targetH);
        const data = imgData.data;
        const field = new Float32Array(targetW * targetH);
        let maxVal = 0.0001;

        for (let py = 0; py < targetH; py++) {
          const ny = py / targetH;
          for (let px = 0; px < targetW; px++) {
            const nx = px / targetW;
            let sum = 0;
            for (const reg of attentionRegions) {
              const dx = nx - reg.x;
              const dy = ny - reg.y;
              const sigma = Math.max(0.04, reg.radius);
              const distSq = dx * dx + dy * dy;
              sum += reg.intensity * Math.exp(-distSq / (2 * sigma * sigma));
            }
            const idx = py * targetW + px;
            field[idx] = sum;
            if (sum > maxVal) maxVal = sum;
          }
        }

        const alpha = Math.max(0, Math.min(1, opacity));
        for (let py = 0; py < targetH; py++) {
          for (let px = 0; px < targetW; px++) {
            const idx = py * targetW + px;
            const norm = Math.min(1, field[idx] / maxVal);
            if (norm < 0.08) continue;

            const localAlpha = alpha * Math.pow(norm, 0.75);
            const [cr, cg, cb] = colormapRGB(norm, colormap);
            const p = idx * 4;
            data[p] = Math.round((1 - localAlpha) * data[p] + localAlpha * cr);
            data[p + 1] = Math.round((1 - localAlpha) * data[p + 1] + localAlpha * cg);
            data[p + 2] = Math.round((1 - localAlpha) * data[p + 2] + localAlpha * cb);
          }
        }

        ctx.putImageData(imgData, 0, 0);

        ctx.strokeStyle = "rgba(255, 255, 255, 0.85)";
        ctx.lineWidth = 1.5;
        attentionRegions.slice(0, 4).forEach((reg) => {
          const cx = reg.x * targetW;
          const cy = reg.y * targetH;
          ctx.beginPath();
          ctx.arc(cx, cy, 5, 0, Math.PI * 2);
          ctx.stroke();
        });
      }
    };
    img.src = imageUrl;

    return () => {
      cancelled = true;
    };
  }, [imageUrl, layer, colormap, opacity, attentionRegions, isLeaf]);

  return (
    <div className="bg-[#F0F5F2] border border-[#DCE6E0] rounded-lg overflow-hidden">
      <div className="relative flex items-center justify-center p-4 min-h-[300px] max-h-[400px]">
        <canvas
          ref={canvasRef}
          className="max-h-[360px] w-auto max-w-full rounded border border-[#DCE6E0] bg-white object-contain"
        />

        {maskedLeafPct !== null && (
          <div className="absolute bottom-3 right-3 px-2.5 py-1 bg-white/95 border border-[#DCE6E0] text-[#14221B] text-[11px] font-mono tabular-nums rounded">
            Feuille isolée : {maskedLeafPct} %
          </div>
        )}
      </div>

      <div className="px-4 py-2 bg-white border-t border-[#E8F0EC] flex flex-wrap items-center justify-between gap-2 text-xs text-[#4A5D54]">
        <span className="font-mono tabular-nums">
          {dimensions.w > 0 ? `${dimensions.w} × ${dimensions.h} px` : "Chargement..."}
        </span>
        {layer === "gradcam" && isLeaf ? (
          <div className="flex items-center gap-2 font-mono text-[11px]">
            <span>Zone faible</span>
            <div
              className="w-20 h-2 rounded-sm border border-[#DCE6E0]"
              style={{
                background:
                  colormap === "jet"
                    ? "linear-gradient(90deg, #00008B, #00FFFF, #FFFF00, #FF0000)"
                    : colormap === "viridis"
                    ? "linear-gradient(90deg, #440154, #31688E, #35B779, #FDE725)"
                    : "linear-gradient(90deg, #145A46, #2DA064, #F0B41E, #E1372D)",
              }}
            />
            <span>Zone clé</span>
          </div>
        ) : (
          <span>
            {layer === "masked_leaf"
              ? "Test de robustesse au fond (arrière-plan neutralisé)"
              : "Aperçu de la feuille analysée"}
          </span>
        )}
      </div>
    </div>
  );
};
