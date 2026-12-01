import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  FileWarning,
  HeartPulse,
  ImagePlus,
  Leaf,
  Loader2,
  MessageSquare,
  RefreshCw,
  Upload,
  VideoOff,
  XCircle,
} from "lucide-react";
import { SAMPLE_SPECIMENS } from "../data/projectProtocolData";
import type { AnalysisResult, ViewportLayer } from "../types";
import {
  createThumbnailDataUrl,
  extractClipboardImageFile,
  readBlobAsDataUrl,
  resizeImageDataUrl,
} from "../utils/imageUtils";
import { postJsonWithRetry, warmupServer } from "../utils/fetchJson";
import { GradCamCanvas } from "./GradCamCanvas";

const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024;
const ALLOWED_TYPES = new Set([
  "image/jpeg",
  "image/jpg",
  "image/pjpeg",
  "image/png",
]);

type CaptureMode = "upload" | "camera";

export interface LoadedScanPayload {
  key: number;
  imageUrl: string;
  fileName: string;
  result: AnalysisResult;
}

interface DetectionWorkbenchProps {
  isActiveTab: boolean;
  loadedScan?: LoadedScanPayload | null;
  onScanComplete?: (payload: {
    fileName: string;
    thumbnailDataUrl: string;
    result: AnalysisResult;
  }) => void;
  onAskChatbot?: (result: AnalysisResult) => void;
}

function getImageCacheKey(base64Str: string): string {
  return `${base64Str.length}:${base64Str.slice(0, 120)}:${base64Str.slice(-120)}`;
}

export const DetectionWorkbench: React.FC<DetectionWorkbenchProps> = ({
  isActiveTab,
  loadedScan,
  onScanComplete,
  onAskChatbot,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const analysisCacheRef = useRef<Map<string, AnalysisResult>>(new Map());

  const [captureMode, setCaptureMode] = useState<CaptureMode>("upload");
  const [cameraActive, setCameraActive] = useState<boolean>(false);
  const [facingMode, setFacingMode] = useState<"environment" | "user">("environment");
  const [cameraError, setCameraError] = useState<string | null>(null);

  const [selectedImageUrl, setSelectedImageUrl] = useState<string>(
    SAMPLE_SPECIMENS[1].imageUrl
  );
  const [selectedFileName, setSelectedFileName] = useState<string>("tomate_alternariose.jpg");
  const [selectedMimeType, setSelectedMimeType] = useState<string>("image/jpeg");
  const [selectedBase64, setSelectedBase64] = useState<string | null>(null);
  const [selectedFileSize, setSelectedFileSize] = useState<number>(0);

  const [activeLayer, setActiveLayer] = useState<ViewportLayer>("original");
  const [isAnalyzing, setIsAnalyzing] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [errorCanRetry, setErrorCanRetry] = useState<boolean>(true);
  const [result, setResult] = useState<AnalysisResult | null>(null);
  const [isDragging, setIsDragging] = useState<boolean>(false);

  useEffect(() => {
    if (!loadedScan) return;
    setCaptureMode("upload");
    setErrorMsg(null);
    setSelectedImageUrl(loadedScan.imageUrl || SAMPLE_SPECIMENS[1].imageUrl);
    setSelectedFileName(loadedScan.fileName);
    setSelectedMimeType("image/jpeg");
    setSelectedBase64(null);
    setResult(loadedScan.result);
    setActiveLayer(loadedScan.result.isLeaf ? "gradcam" : "original");
  }, [loadedScan]);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
  }, []);

  useEffect(() => {
    void warmupServer();
    return () => {
      stopCamera();
    };
  }, [stopCamera]);

  const startCamera = async (mode: "environment" | "user" = facingMode) => {
    setCameraError(null);
    stopCamera();

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraError(
        "La caméra n'est pas disponible sur ce navigateur. Utilisez « Importer une photo »."
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: mode,
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
        audio: false,
      });
      streamRef.current = stream;
      setCameraActive(true);
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
      }, 40);
    } catch {
      setCameraError(
        "Accès à la caméra refusé. Autorisez la caméra ou importez une photo depuis votre appareil."
      );
      setCameraActive(false);
    }
  };

  const handleCapturePhoto = async () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) return;

    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const rawDataUrl = canvas.toDataURL("image/jpeg", 0.9);
    const compressed = await resizeImageDataUrl(rawDataUrl, 896, 0.85);

    setSelectedImageUrl(compressed.dataUrl);
    setSelectedBase64(compressed.dataUrl);
    setSelectedMimeType("image/jpeg");
    setSelectedFileName(`photo_camera_${Date.now()}.jpg`);
    setSelectedFileSize(compressed.approxBytes);
    setResult(null);
    setErrorMsg(null);
    setActiveLayer("original");
    stopCamera();
    setCaptureMode("upload");
  };

  const handleFileSelection = useCallback(async (file: File) => {
    setErrorMsg(null);
    setResult(null);
    setActiveLayer("original");

    const mime = file.type.toLowerCase();
    const isJpegExt = /\.(jpe?g|jfif)$/i.test(file.name);
    const isPngExt = /\.png$/i.test(file.name);
    const validMime =
      ALLOWED_TYPES.has(mime) ||
      mime.startsWith("image/") ||
      (!mime && (isJpegExt || isPngExt));

    if (!validMime) {
      setErrorCanRetry(false);
      setErrorMsg("Format non supporté. Choisissez une image JPG, JPEG ou PNG (5 Mo max).");
      return;
    }

    if (file.size > MAX_FILE_SIZE_BYTES) {
      const mb = (file.size / (1024 * 1024)).toFixed(2);
      setErrorCanRetry(false);
      setErrorMsg(`Photo trop lourde (${mb} Mo). La limite est de 5 Mo.`);
      return;
    }

    try {
      const rawDataUrl = await readBlobAsDataUrl(file);
      const compressed = await resizeImageDataUrl(rawDataUrl, 896, 0.85);

      setSelectedImageUrl(compressed.dataUrl);
      setSelectedBase64(compressed.dataUrl);
      setSelectedFileName(file.name || `capture_${Date.now()}.jpg`);
      setSelectedMimeType(compressed.mimeType);
      setSelectedFileSize(compressed.approxBytes);
    } catch (err: any) {
      setErrorCanRetry(false);
      setErrorMsg(err?.message || "Image illisible ou endommagée. Essayez une autre photo.");
    }
  }, []);

  // Support Ctrl+V / Cmd+V directement dans le Scanner
  useEffect(() => {
    if (!isActiveTab) return;
    const onGlobalPaste = (e: ClipboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA")) {
        return;
      }
      const pastedFile = extractClipboardImageFile(e.clipboardData);
      if (pastedFile) {
        e.preventDefault();
        stopCamera();
        setCaptureMode("upload");
        void handleFileSelection(pastedFile);
      }
    };
    window.addEventListener("paste", onGlobalPaste);
    return () => window.removeEventListener("paste", onGlobalPaste);
  }, [isActiveTab, handleFileSelection, stopCamera]);

  const handleSampleSelect = (sampleId: string) => {
    const sample = SAMPLE_SPECIMENS.find((s) => s.id === sampleId);
    if (!sample) return;
    stopCamera();
    setCaptureMode("upload");
    setErrorMsg(null);
    setResult(null);
    setActiveLayer("original");
    setSelectedImageUrl(sample.imageUrl);
    setSelectedFileName(`${sample.id}.jpg`);
    setSelectedMimeType("image/jpeg");
    setSelectedBase64(null);
    setSelectedFileSize(0);
  };

  const loadImageUrlAsBase64 = useCallback(async (url: string) => {
    const res = await fetch(url);
    if (!res.ok) throw new Error("Impossible de charger l'image.");
    const blob = await res.blob();
    const raw = await readBlobAsDataUrl(blob);
    const compressed = await resizeImageDataUrl(raw, 896, 0.85);
    return { b64: compressed.dataUrl, bytes: compressed.approxBytes };
  }, []);

  const runAnalysis = async () => {
    if (!selectedImageUrl) {
      setErrorCanRetry(false);
      setErrorMsg("Veuillez d'abord importer ou prendre une photo de feuille.");
      return;
    }

    setErrorMsg(null);
    setErrorCanRetry(true);
    setIsAnalyzing(true);

    try {
      let payloadBase64 = selectedBase64;
      let payloadSize = selectedFileSize;

      if (!payloadBase64) {
        const loaded = await loadImageUrlAsBase64(selectedImageUrl);
        payloadBase64 = loaded.b64;
        payloadSize = loaded.bytes;
        setSelectedFileSize(loaded.bytes);
      }

      const cacheKey = getImageCacheKey(payloadBase64);
      const cached = analysisCacheRef.current.get(cacheKey);
      let analysisResult: AnalysisResult;

      if (cached) {
        analysisResult = cached;
      } else {
        const fastPayload = await resizeImageDataUrl(payloadBase64, 384, 0.74);
        const attemptRes = await postJsonWithRetry<AnalysisResult>(
          "/api/analyze",
          {
            imageBase64: fastPayload.dataUrl,
            mimeType: fastPayload.mimeType,
            fileName: selectedFileName,
            fileSize: payloadSize,
            uncertaintyThreshold: 0.7,
            modelProfile: "mobilenetv2",
          },
          { retries: 1, timeoutMs: 22_000 }
        );

        if (!attemptRes.ok || !attemptRes.data) {
          if (
            attemptRes.errorCode === "MISSING_API_KEY" ||
            attemptRes.errorCode === "SESSION_EXPIRED"
          ) {
            setErrorCanRetry(false);
          }
          throw new Error(
            attemptRes.errorMessage ||
              "Le service est momentanément sollicité. Réessayez dans un instant."
          );
        }

        analysisResult = attemptRes.data;
        analysisCacheRef.current.set(cacheKey, analysisResult);
      }

      setResult(analysisResult);
      setActiveLayer(analysisResult.isLeaf ? "gradcam" : "original");

      if (onScanComplete) {
        const thumb = await createThumbnailDataUrl(payloadBase64, 200, 0.72);
        onScanComplete({
          fileName: selectedFileName,
          thumbnailDataUrl: thumb,
          result: analysisResult,
        });
      }
    } catch (err: any) {
      setErrorMsg(
        err?.message || "Le service est momentanément indisponible. Réessayez dans un instant."
      );
    } finally {
      setIsAnalyzing(false);
    }
  };

  const renderStatusBanner = (res: AnalysisResult) => {
    if (res.status === "off_topic") {
      return (
        <div className="p-4 rounded-lg bg-[#FFF1F2] border border-[#FECDD3] text-[#9F1239]">
          <div className="flex items-center gap-2 font-semibold text-sm mb-1">
            <XCircle className="w-4 h-4 shrink-0" />
            <span>✖ Ce n'est pas une plante ou une feuille</span>
          </div>
          <p className="text-xs leading-relaxed text-[#881337]">
            {res.offTopicReason ||
              "L'image ne montre pas une plante ou une feuille végétale. Veuillez importer ou prendre une photo de plante."}
          </p>
        </div>
      );
    }

    if (res.status === "uncertain") {
      return (
        <div className="p-4 rounded-lg bg-[#F0F9FF] border border-[#BAE6FD] text-[#075985]">
          <div className="flex items-center gap-2 font-semibold text-sm mb-1">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>◆ Résultat incertain — reprenez une photo plus nette</span>
          </div>
          <p className="text-xs leading-relaxed text-[#0C4A6E]">
            La confiance ({(res.confidenceScore * 100).toFixed(0)} %) est trop faible pour
            confirmer le diagnostic avec certitude.
          </p>
        </div>
      );
    }

    if (res.status === "healthy") {
      return (
        <div className="p-4 rounded-lg bg-[#ECFDF5] border border-[#A7F3D0] text-[#065F46]">
          <div className="flex items-center gap-2 font-semibold text-sm mb-1">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>● Plante en bonne santé</span>
          </div>
          <p className="text-xs leading-relaxed text-[#047857]">
            {res.diseaseSummary || "Aucun symptôme de maladie détecté sur cette feuille."}
          </p>
        </div>
      );
    }

    return (
      <div className="p-4 rounded-lg bg-[#FFFBEB] border border-[#FDE68A] text-[#92400E]">
        <div className="flex items-center gap-2 font-semibold text-sm mb-1">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>▲ Maladie détectée : {res.diseaseName}</span>
        </div>
        <p className="text-xs leading-relaxed text-[#78350F]">{res.diseaseSummary}</p>
      </div>
    );
  };

  return (
    <section className="bg-[#F8FAF9] py-10">
      <div className="max-w-[1160px] mx-auto px-6">
        {/* En-tête court et limpide */}
        <div className="mb-8 flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <p className="text-xs font-mono text-[#1B7A57] mb-1.5">
              Pipeline Vision · OpenCV (HSV) · TensorFlow CNN / MobileNetV2 · Grad-CAM
            </p>
            <h1 className="text-2xl sm:text-3xl font-semibold text-[#14221B] tracking-tight">
              Analysez votre plante en deux étapes
            </h1>
            <p className="text-sm text-[#4A5D54] mt-1.5 max-w-2xl">
              Importez une photo ou utilisez la caméra pour normaliser l'image (224×224 RGB),
              isoler la feuille, identifier l'espèce, détecter la maladie et obtenir le
              traitement adapté.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* ÉTAPE 1 : Choisir ou photographier la feuille */}
          <div className="lg:col-span-5 bg-white border border-[#DCE6E0] rounded-xl p-5 space-y-4">
            <h2 className="text-base font-semibold text-[#14221B]">
              1. Choisir ou photographier la feuille
            </h2>

            <div className="grid grid-cols-2 gap-1 p-1 bg-[#E8F0EC] rounded-lg">
              <button
                type="button"
                onClick={() => {
                  setCaptureMode("upload");
                  stopCamera();
                }}
                className={`py-2 px-3 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  captureMode === "upload"
                    ? "bg-white text-[#14221B] shadow-xs"
                    : "text-[#4A5D54] hover:text-[#14221B]"
                }`}
              >
                Importer une photo
              </button>
              <button
                type="button"
                onClick={() => setCaptureMode("camera")}
                className={`py-2 px-3 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  captureMode === "camera"
                    ? "bg-white text-[#14221B] shadow-xs"
                    : "text-[#4A5D54] hover:text-[#14221B]"
                }`}
              >
                Utiliser la caméra
              </button>
            </div>

            {captureMode === "upload" ? (
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDragging(false);
                  const dropped = e.dataTransfer.files?.[0];
                  if (dropped) void handleFileSelection(dropped);
                }}
                onClick={() => fileInputRef.current?.click()}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    fileInputRef.current?.click();
                  }
                }}
                className={`border border-dashed rounded-lg p-6 text-center cursor-pointer transition-colors ${
                  isDragging
                    ? "border-[#1B7A57] bg-[#E6F3ED]"
                    : "border-[#B6C8BE] bg-[#F8FAF9] hover:border-[#1B7A57] hover:bg-[#F0F5F2]"
                }`}
              >
                <Upload className="w-6 h-6 text-[#1B7A57] mx-auto mb-2" />
                <p className="text-sm font-medium text-[#14221B]">
                  Cliquez ici pour choisir une image
                </p>
                <p className="text-xs text-[#4A5D54] mt-1">
                  JPG, JPEG ou PNG · Taille max 5 Mo
                </p>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".jpg,.jpeg,.jfif,.png,image/jpeg,image/png"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) void handleFileSelection(file);
                    e.target.value = "";
                  }}
                />
              </div>
            ) : (
              <div className="space-y-3">
                {cameraActive ? (
                  <div className="space-y-2.5">
                    <div className="relative rounded-lg overflow-hidden bg-[#14221B] border border-[#DCE6E0] aspect-[4/3]">
                      <video
                        ref={videoRef}
                        autoPlay
                        playsInline
                        muted
                        className="w-full h-full object-cover"
                      />
                      <div className="pointer-events-none absolute inset-6 border-2 border-dashed border-white/75 rounded-lg flex items-end justify-center pb-2">
                        <span className="text-[11px] bg-[#14221B]/75 text-white px-2.5 py-0.5 rounded">
                          Placez la feuille au centre
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void handleCapturePhoto()}
                        className="flex-1 py-2.5 px-4 bg-[#1B7A57] hover:bg-[#145E43] text-white text-xs font-medium rounded-lg inline-flex items-center justify-center gap-2 cursor-pointer"
                      >
                        <Camera className="w-4 h-4" />
                        <span>Prendre la photo</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const next = facingMode === "environment" ? "user" : "environment";
                          setFacingMode(next);
                          void startCamera(next);
                        }}
                        title="Changer de caméra"
                        className="p-2.5 bg-white border border-[#DCE6E0] hover:bg-[#F0F5F2] text-[#14221B] rounded-lg cursor-pointer"
                      >
                        <RefreshCw className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={stopCamera}
                        title="Fermer la caméra"
                        className="p-2.5 bg-white border border-[#DCE6E0] hover:bg-[#FFF1F2] text-[#9F1239] rounded-lg cursor-pointer"
                      >
                        <VideoOff className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="bg-[#F8FAF9] border border-[#DCE6E0] rounded-lg p-6 text-center space-y-3">
                    <Camera className="w-6 h-6 text-[#1B7A57] mx-auto" />
                    <p className="text-sm font-medium text-[#14221B]">
                      Photographier directement la plante
                    </p>
                    <button
                      type="button"
                      onClick={() => void startCamera(facingMode)}
                      className="px-4 py-2 bg-[#1B7A57] hover:bg-[#145E43] text-white text-xs font-medium rounded-lg inline-flex items-center gap-2 cursor-pointer"
                    >
                      <Camera className="w-4 h-4" />
                      <span>Ouvrir la caméra</span>
                    </button>
                    {cameraError && (
                      <p className="text-xs text-[#9F1239] pt-1">{cameraError}</p>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Bouton principal */}
            <button
              type="button"
              onClick={() => void runAnalysis()}
              disabled={isAnalyzing}
              className="w-full py-3 px-4 bg-[#1B7A57] hover:bg-[#145E43] disabled:opacity-60 text-white text-sm font-medium rounded-lg transition-colors flex items-center justify-center gap-2 cursor-pointer"
            >
              {isAnalyzing ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Analyse en cours...</span>
                </>
              ) : (
                <>
                  <ImagePlus className="w-4 h-4" />
                  <span>Analyser la plante</span>
                </>
              )}
            </button>

            {errorMsg && (
              <div
                role="alert"
                className="p-3 rounded-lg bg-[#FFF1F2] border border-[#FECDD3] text-xs text-[#9F1239] space-y-2"
              >
                <div className="flex items-start gap-2">
                  <FileWarning className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{errorMsg}</span>
                </div>
                {errorCanRetry && (
                  <button
                    type="button"
                    onClick={() => void runAnalysis()}
                    className="px-2.5 py-1 bg-white border border-[#FECDD3] hover:bg-[#FFE4E6] text-[#9F1239] rounded font-medium cursor-pointer"
                  >
                    Réessayer maintenant
                  </button>
                )}
              </div>
            )}

            {/* Exemples prêts pour tester rapidement */}
            <div className="pt-3 border-t border-[#E8F0EC]">
              <p className="text-xs font-medium text-[#4A5D54] mb-2">
                Ou essayez avec un exemple :
              </p>
              <div className="grid grid-cols-2 gap-2">
                {SAMPLE_SPECIMENS.map((sample) => {
                  const isSelected = selectedImageUrl === sample.imageUrl;
                  return (
                    <button
                      key={sample.id}
                      type="button"
                      onClick={() => handleSampleSelect(sample.id)}
                      className={`flex items-center gap-2 p-2 rounded-lg border text-left transition-colors cursor-pointer ${
                        isSelected
                          ? "border-[#1B7A57] bg-[#E6F3ED]"
                          : "border-[#DCE6E0] bg-[#F8FAF9] hover:bg-[#F0F5F2]"
                      }`}
                    >
                      <img
                        src={sample.imageUrl}
                        alt={sample.title}
                        referrerPolicy="no-referrer"
                        className="w-9 h-9 rounded object-cover shrink-0 border border-[#DCE6E0]"
                      />
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-[#14221B] truncate">
                          {sample.title}
                        </p>
                        <p className="text-[11px] text-[#4A5D54] truncate">
                          {sample.expectedCategory}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Conseils simples de prise de photo */}
            <div className="pt-3 border-t border-[#E8F0EC]">
              <p className="text-xs font-semibold text-[#14221B] mb-1.5">
                Comment prendre une bonne photo ?
              </p>
              <ul className="space-y-1 text-xs text-[#4A5D54]">
                <li>· Une seule feuille bien centrée dans l'image.</li>
                <li>· Lumière naturelle (évitez le flash ou les ombres fortes).</li>
                <li>· Photo nette montrant clairement les taches ou nervures.</li>
              </ul>
            </div>
          </div>

          {/* ÉTAPE 2 : Aperçu + Résultat clair */}
          <div className="lg:col-span-7 space-y-5">
            <div className="bg-white border border-[#DCE6E0] rounded-xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-base font-semibold text-[#14221B]">
                  2. Résultat de l'analyse
                </h2>

                {result && result.isLeaf && (
                  <div className="flex items-center gap-1 p-1 bg-[#E8F0EC] rounded-lg">
                    {(
                      [
                        { id: "original", label: "Photo" },
                        { id: "gradcam", label: "Zones détectées (Grad-CAM)" },
                        { id: "masked_leaf", label: "Feuille isolée" },
                      ] as { id: ViewportLayer; label: string }[]
                    ).map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setActiveLayer(tab.id)}
                        className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                          activeLayer === tab.id
                            ? "bg-white text-[#14221B] shadow-xs"
                            : "text-[#4A5D54] hover:text-[#14221B]"
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <GradCamCanvas
                imageUrl={selectedImageUrl}
                layer={result && result.isLeaf ? activeLayer : "original"}
                colormap="jet"
                opacity={0.5}
                attentionRegions={result?.attentionRegions}
                isLeaf={result ? result.isLeaf : false}
              />

              {result ? (
                <div className="space-y-4 pt-2">
                  {renderStatusBanner(result)}

                  {result.isLeaf && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="bg-[#F8FAF9] border border-[#DCE6E0] rounded-lg p-4">
                        <div className="flex items-center gap-1.5 text-xs font-medium text-[#1B7A57] mb-1">
                          <Leaf className="w-3.5 h-3.5" />
                          <span>Nom de la plante</span>
                        </div>
                        <p className="text-base font-semibold text-[#14221B] mb-1.5">
                          {result.plantName}
                        </p>
                        <p className="text-xs text-[#4A5D54] leading-relaxed">
                          {result.plantInfo}
                        </p>
                      </div>

                      <div className="bg-[#F8FAF9] border border-[#DCE6E0] rounded-lg p-4 flex flex-col justify-between">
                        <div>
                          <p className="text-xs font-medium text-[#4A5D54] mb-1">
                            État & Maladie
                          </p>
                          <p className="text-base font-semibold text-[#14221B]">
                            {result.diseaseName}
                          </p>
                          <p className="text-xs text-[#4A5D54] mt-1 leading-relaxed">
                            {result.diseaseSummary}
                          </p>
                        </div>
                        <div className="mt-3 pt-2.5 border-t border-[#DCE6E0] flex items-center justify-between text-xs font-mono tabular-nums text-[#4A5D54]">
                          <span>Confiance : {(result.confidenceScore * 100).toFixed(0)} %</span>
                          <span>Focus feuille : {(result.focusOnLeafRatio * 100).toFixed(0)} %</span>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Traitement & conseils pour sauver la plante */}
                  <div className="bg-[#ECFDF5] border border-[#A7F3D0] rounded-lg p-4">
                    <div className="flex items-center gap-2 text-sm font-semibold text-[#065F46] mb-2">
                      <HeartPulse className="w-4 h-4 shrink-0" />
                      <span>
                        {result.status === "healthy"
                          ? "Conseils pour garder votre plante en bonne santé"
                          : result.status === "off_topic"
                          ? "Comment obtenir un bon diagnostic ?"
                          : "Traitement et conseils pour sauver la plante"}
                      </span>
                    </div>
                    <ol className="space-y-1.5 text-xs text-[#064E3B] leading-relaxed">
                      {result.careAdvice.map((step, i) => (
                        <li key={i} className="flex gap-2">
                          <span className="font-mono font-semibold shrink-0">0{i + 1}.</span>
                          <span>{step}</span>
                        </li>
                      ))}
                    </ol>
                  </div>

                  {result.isLeaf && onAskChatbot && (
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
                      <p className="text-[11px] text-[#6B7F75]">{result.agronomicNote}</p>
                      <button
                        type="button"
                        onClick={() => onAskChatbot(result)}
                        className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-[#1B7A57] bg-[#E6F3ED] hover:bg-[#D1FAE5] border border-[#A7F3D0] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <MessageSquare className="w-3.5 h-3.5" />
                        <span>Poser une question à l'assistant sur cette plante</span>
                      </button>
                    </div>
                  )}
                  {(!result.isLeaf || !onAskChatbot) && (
                    <p className="text-[11px] text-[#6B7F75]">{result.agronomicNote}</p>
                  )}
                </div>
              ) : (
                <div className="p-5 bg-[#F8FAF9] border border-[#E8F0EC] rounded-lg text-center text-sm text-[#4A5D54]">
                  Cliquez sur <strong className="font-medium text-[#14221B]">Analyser la plante</strong> pour voir le nom de la plante, ses informations, la maladie détectée et les conseils de traitement.
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
