import React, { useCallback, useEffect, useRef, useState } from "react";
import type { User } from "firebase/auth";
import {
  Camera,
  ExternalLink,
  ImagePlus,
  Loader2,
  LogIn,
  MessageSquare,
  RotateCcw,
  Send,
  X,
} from "lucide-react";
import type { AnalysisResult } from "../types";
import {
  createThumbnailDataUrl,
  extractClipboardImageFile,
  readBlobAsDataUrl,
  resizeImageDataUrl,
} from "../utils/imageUtils";
import { postJsonWithRetry } from "../utils/fetchJson";

export interface ChatSource {
  title: string;
  url: string;
}

export interface ChatMessage {
  id: string;
  role: "user" | "model";
  text: string;
  imageUrl?: string;
  sources?: ChatSource[];
}

interface PlantChatbotProps {
  isActiveTab: boolean;
  user: User | null;
  messages: ChatMessage[];
  activePlantContext: AnalysisResult | null;
  onClearContext: () => void;
  onSignIn: () => void;
  onAddMessage: (msg: ChatMessage, thumbnailUrl?: string) => Promise<void> | void;
  onClearChat: () => Promise<void> | void;
}

const STARTER_PROMPTS = [
  "Explique-moi comment présenter ce projet CNN + Grad-CAM au professeur.",
  "Quels sont les soins pour un olivier ou un citronnier malade ?",
  "Écris-moi un script Python clair pour charger et tester un modèle Keras.",
];

function renderFormattedMessage(text: string) {
  const lines = text.split("\n");
  return lines.map((line, lineIdx) => {
    const isHeading = /^#{1,3}\s+/.test(line);
    const cleanedLine = line.replace(/^#{1,3}\s+/, "");
    const segments = cleanedLine.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);

    const renderedSegments = segments.map((seg, segIdx) => {
      if (seg.startsWith("**") && seg.endsWith("**") && seg.length > 4) {
        return (
          <strong key={segIdx} className="font-semibold">
            {seg.slice(2, -2)}
          </strong>
        );
      }
      if (seg.startsWith("`") && seg.endsWith("`") && seg.length > 2) {
        return (
          <code
            key={segIdx}
            className="font-mono text-xs bg-[#E8F0EC] text-[#14221B] px-1 py-0.5 rounded"
          >
            {seg.slice(1, -1)}
          </code>
        );
      }
      return <React.Fragment key={segIdx}>{seg}</React.Fragment>;
    });

    if (isHeading) {
      return (
        <p key={lineIdx} className="font-semibold text-[#14221B] mt-2.5 mb-1">
          {renderedSegments}
        </p>
      );
    }

    return (
      <p key={lineIdx} className={cleanedLine.trim() === "" ? "h-2" : "leading-relaxed"}>
        {renderedSegments}
      </p>
    );
  });
}

export const PlantChatbot: React.FC<PlantChatbotProps> = ({
  isActiveTab,
  user,
  messages,
  activePlantContext,
  onClearContext,
  onSignIn,
  onAddMessage,
  onClearChat,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [inputText, setInputText] = useState<string>("");
  const [attachedImage, setAttachedImage] = useState<{
    dataUrl: string;
    mimeType: string;
    name: string;
  } | null>(null);

  const [cameraOpen, setCameraOpen] = useState<boolean>(false);
  const [isSending, setIsSending] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (isActiveTab) {
      messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages, isSending, isActiveTab]);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraOpen(false);
  }, []);

  useEffect(() => {
    return () => stopCamera();
  }, [stopCamera]);

  const openCamera = async () => {
    setErrorMsg(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setErrorMsg("Caméra non supportée par ce navigateur.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment", width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      });
      streamRef.current = stream;
      setCameraOpen(true);
      setTimeout(() => {
        if (videoRef.current) videoRef.current.srcObject = stream;
      }, 40);
    } catch {
      setErrorMsg("Accès à la caméra refusé ou indisponible.");
    }
  };

  const captureFromCamera = async () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return;
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const raw = canvas.toDataURL("image/jpeg", 0.9);
    const compressed = await resizeImageDataUrl(raw, 896, 0.85);
    setAttachedImage({
      dataUrl: compressed.dataUrl,
      mimeType: compressed.mimeType,
      name: `camera_${Date.now()}.jpg`,
    });
    stopCamera();
  };

  const handleAttachFile = useCallback(async (file: File) => {
    setErrorMsg(null);
    if (file.size > 5 * 1024 * 1024) {
      setErrorMsg("La photo dépasse 5 Mo.");
      return;
    }
    const mime = file.type.toLowerCase();
    const valid =
      mime === "image/jpeg" ||
      mime === "image/jpg" ||
      mime === "image/pjpeg" ||
      mime === "image/png" ||
      mime.startsWith("image/") ||
      /\.(jpe?g|jfif|png)$/i.test(file.name);

    if (!valid) {
      setErrorMsg("Format accepté : JPG, JPEG, JFIF ou PNG.");
      return;
    }

    try {
      const rawDataUrl = await readBlobAsDataUrl(file);
      const compressed = await resizeImageDataUrl(rawDataUrl, 896, 0.85);
      setAttachedImage({
        dataUrl: compressed.dataUrl,
        mimeType: compressed.mimeType,
        name: file.name || `capture_${Date.now()}.jpg`,
      });
    } catch {
      setErrorMsg("Impossible de lire l'image collée ou sélectionnée.");
    }
  }, []);

  // Support Ctrl+V / Cmd+V partout dans l'onglet Assistant IA
  useEffect(() => {
    if (!isActiveTab) return;
    const handleWindowPaste = (e: ClipboardEvent) => {
      const pastedImage = extractClipboardImageFile(e.clipboardData);
      if (pastedImage) {
        e.preventDefault();
        void handleAttachFile(pastedImage);
      }
    };
    window.addEventListener("paste", handleWindowPaste);
    return () => window.removeEventListener("paste", handleWindowPaste);
  }, [isActiveTab, handleAttachFile]);

  const handleInputPaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const pastedImage = extractClipboardImageFile(e.clipboardData);
    if (pastedImage) {
      e.preventDefault();
      void handleAttachFile(pastedImage);
    }
  };

  const sendMessage = async (overrideText?: string) => {
    const textToSend = (overrideText ?? inputText).trim();
    if (!textToSend && !attachedImage) return;

    setErrorMsg(null);
    const currentImage = attachedImage;
    const promptText =
      textToSend ||
      "Analyse cette image en détail : identifie l'espèce exacte, ses informations, son état et le traitement adapté.";

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: "user",
      text: promptText,
      imageUrl: currentImage?.dataUrl,
    };

    const historySnapshot = messages.slice(-12).map((m) => ({
      role: m.role,
      text: m.text,
    }));

    setInputText("");
    setAttachedImage(null);
    setIsSending(true);

    const thumbUrl = currentImage
      ? await createThumbnailDataUrl(currentImage.dataUrl, 200, 0.72)
      : undefined;
    await onAddMessage(userMsg, thumbUrl);

    try {
      const res = await postJsonWithRetry<{
        reply: string;
        imageUrl?: string;
        sources?: ChatSource[];
        error?: string;
      }>(
        "/api/chat",
        {
          message: promptText,
          history: historySnapshot,
          imageBase64: currentImage?.dataUrl,
          mimeType: currentImage?.mimeType,
          plantContext: activePlantContext
            ? {
                plantName: activePlantContext.plantName,
                diseaseName: activePlantContext.diseaseName,
                diseaseSummary: activePlantContext.diseaseSummary,
              }
            : null,
        },
        { retries: 0, timeoutMs: 25_000 }
      );

      if (!res.ok || !res.data) {
        throw new Error(res.errorMessage || "Impossible d'obtenir une réponse.");
      }

      const data = res.data;
      const botImageUrl =
        typeof data.imageUrl === "string" && data.imageUrl.trim() ? data.imageUrl.trim() : undefined;

      const botMsg: ChatMessage = {
        id: `m-${Date.now()}`,
        role: "model",
        text: data.reply,
        imageUrl: botImageUrl,
        sources: Array.isArray(data.sources) ? data.sources : [],
      };
      await onAddMessage(botMsg, botImageUrl);
    } catch (err: any) {
      setErrorMsg(err?.message || "Erreur de connexion avec l'assistant.");
    } finally {
      setIsSending(false);
    }
  };

  return (
    <section className="bg-[#F8FAF9] py-10">
      <div className="max-w-[960px] mx-auto px-6">
        <div className="mb-6 flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <p className="text-xs font-mono text-[#1B7A57] mb-1">
              Assistant IA Général & Botanique
            </p>
            <h1 className="text-2xl sm:text-3xl font-semibold text-[#14221B] tracking-tight">
              Posez n'importe quelle question ou envoyez une photo
            </h1>
            <p className="text-sm text-[#4A5D54] mt-1">
              Réponses précises sur tous les sujets (plantes, code, sciences, soutenance) en
              français, darija, arabe ou anglais.
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {!user && (
              <button
                type="button"
                onClick={onSignIn}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#E6F3ED] border border-[#A7F3D0] hover:bg-[#D1FAE5] text-[#065F46] rounded-lg cursor-pointer"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>Sauvegarder (Google)</span>
              </button>
            )}
            {messages.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setErrorMsg(null);
                  void onClearChat();
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white border border-[#DCE6E0] hover:bg-[#F0F5F2] text-[#4A5D54] rounded-lg cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Effacer la discussion</span>
              </button>
            )}
          </div>
        </div>

        {activePlantContext && activePlantContext.isLeaf && (
          <div className="mb-4 px-4 py-2.5 bg-[#E6F3ED] border border-[#A7F3D0] rounded-lg flex items-center justify-between gap-3 text-xs text-[#065F46]">
            <span>
              <strong>Contexte du scanner :</strong> {activePlantContext.plantName} (
              {activePlantContext.diseaseName})
            </span>
            <button
              type="button"
              onClick={onClearContext}
              title="Dissocier la plante"
              className="p-1 hover:bg-[#D1FAE5] rounded cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        <div className="bg-white border border-[#DCE6E0] rounded-xl overflow-hidden flex flex-col min-h-[500px] max-h-[670px]">
          <div className="flex-1 overflow-y-auto p-5 space-y-4">
            {messages.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center py-8 space-y-5">
                <div className="w-11 h-11 rounded-full bg-[#E6F3ED] text-[#1B7A57] flex items-center justify-center">
                  <MessageSquare className="w-5 h-5" />
                </div>
                <div className="max-w-md space-y-1.5">
                  <p className="text-sm font-semibold text-[#14221B]">
                    Assistant IA intelligent prêt à vous répondre
                  </p>
                  <p className="text-xs text-[#4A5D54] leading-relaxed">
                    Posez n'importe quelle question (sciences, IA, code, rédaction, culture
                    générale) ou joignez une photo de plante pour une analyse immédiate.
                  </p>
                </div>

                <div className="flex flex-col sm:flex-row flex-wrap justify-center gap-2 max-w-2xl">
                  {STARTER_PROMPTS.map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => void sendMessage(q)}
                      className="px-3 py-2 text-xs text-left bg-[#F8FAF9] border border-[#DCE6E0] hover:border-[#1B7A57] hover:bg-[#F0F5F2] text-[#14221B] rounded-lg transition-colors cursor-pointer"
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}
                >
                  <div
                    className={`max-w-[85%] rounded-xl px-4 py-3 text-sm ${
                      msg.role === "user"
                        ? "bg-[#1B7A57] text-white"
                        : "bg-[#F8FAF9] border border-[#DCE6E0] text-[#14221B]"
                    }`}
                  >
                    {msg.imageUrl && (
                      <img
                        src={msg.imageUrl}
                        alt="Illustration plante"
                        referrerPolicy="no-referrer"
                        onError={(e) => {
                          e.currentTarget.style.display = "none";
                        }}
                        className="max-h-56 w-auto rounded-lg mb-2.5 border border-black/10 object-cover bg-white"
                      />
                    )}
                    <div className="space-y-0.5">{renderFormattedMessage(msg.text)}</div>

                    {msg.sources && msg.sources.length > 0 && (
                      <div className="mt-3 pt-2.5 border-t border-[#DCE6E0] flex flex-wrap gap-2">
                        {msg.sources.map((src) => (
                          <a
                            key={src.url}
                            href={src.url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-[11px] text-[#1B7A57] hover:underline"
                          >
                            <ExternalLink className="w-3 h-3 shrink-0" />
                            <span className="truncate max-w-[200px]">{src.title}</span>
                          </a>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              ))
            )}

            {isSending && (
              <div className="flex justify-start">
                <div className="bg-[#F8FAF9] border border-[#DCE6E0] rounded-xl px-4 py-3 text-xs text-[#4A5D54] inline-flex items-center gap-2">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[#1B7A57]" />
                  <span>Réflexion et vérification en cours...</span>
                </div>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>

          {cameraOpen && (
            <div className="p-4 bg-[#F0F5F2] border-t border-[#DCE6E0]">
              <div className="max-w-sm mx-auto space-y-2.5">
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  className="w-full rounded-lg border border-[#DCE6E0] bg-[#14221B] aspect-[4/3] object-cover"
                />
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void captureFromCamera()}
                    className="flex-1 py-2 px-3 bg-[#1B7A57] hover:bg-[#145E43] text-white text-xs font-medium rounded-lg cursor-pointer"
                  >
                    Capturer la photo
                  </button>
                  <button
                    type="button"
                    onClick={stopCamera}
                    className="py-2 px-3 bg-white border border-[#DCE6E0] text-xs font-medium text-[#4A5D54] rounded-lg cursor-pointer"
                  >
                    Annuler
                  </button>
                </div>
              </div>
            </div>
          )}

          {attachedImage && (
            <div className="px-4 py-2.5 bg-[#F8FAF9] border-t border-[#E8F0EC] flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <img
                  src={attachedImage.dataUrl}
                  alt={attachedImage.name}
                  className="w-10 h-10 rounded object-cover border border-[#DCE6E0]"
                />
                <span className="text-xs text-[#14221B] font-mono truncate max-w-[240px]">
                  {attachedImage.name}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setAttachedImage(null)}
                className="p-1 text-[#4A5D54] hover:text-[#9F1239] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {errorMsg && (
            <div className="px-4 py-2 bg-[#FFF1F2] border-t border-[#FECDD3] text-xs text-[#9F1239]">
              {errorMsg}
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendMessage();
            }}
            className="p-3 bg-white border-t border-[#DCE6E0] flex items-center gap-2"
          >
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              title="Joindre une photo"
              className="p-2.5 text-[#4A5D54] hover:text-[#1B7A57] hover:bg-[#F0F5F2] rounded-lg transition-colors cursor-pointer shrink-0"
            >
              <ImagePlus className="w-5 h-5" />
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".jpg,.jpeg,.jfif,.png,image/jpeg,image/png"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void handleAttachFile(f);
                e.target.value = "";
              }}
            />

            <button
              type="button"
              onClick={() => (cameraOpen ? stopCamera() : void openCamera())}
              title="Prendre une photo avec la caméra"
              className="p-2.5 text-[#4A5D54] hover:text-[#1B7A57] hover:bg-[#F0F5F2] rounded-lg transition-colors cursor-pointer shrink-0"
            >
              <Camera className="w-5 h-5" />
            </button>

            <input
              type="text"
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              onPaste={handleInputPaste}
              placeholder="Posez votre question ou joignez une photo..."
              className="flex-1 bg-[#F8FAF9] border border-[#DCE6E0] focus:border-[#1B7A57] focus:outline-none rounded-lg px-3.5 py-2 text-sm text-[#14221B] placeholder:text-[#6B7F75]"
            />

            <button
              type="submit"
              disabled={isSending || (!inputText.trim() && !attachedImage)}
              className="px-4 py-2 bg-[#1B7A57] hover:bg-[#145E43] disabled:opacity-50 text-white text-sm font-medium rounded-lg inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
            >
              <Send className="w-4 h-4" />
              <span className="hidden sm:inline">Envoyer</span>
            </button>
          </form>
        </div>
      </div>
    </section>
  );
};
