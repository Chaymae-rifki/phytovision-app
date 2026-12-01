import React from "react";
import type { User } from "firebase/auth";
import {
  Clock,
  Eye,
  Lock,
  LogIn,
  MessageSquare,
  Trash2,
} from "lucide-react";
import type { SavedChatDoc, SavedScanDoc } from "../firebase";

interface HistorySectionProps {
  user: User | null;
  scans: SavedScanDoc[];
  chatMessages: SavedChatDoc[];
  onSignIn: () => void;
  onOpenScan: (scan: SavedScanDoc) => void;
  onAskAboutScan: (scan: SavedScanDoc) => void;
  onDeleteScan: (scanId: string) => void;
  onOpenAssistant: () => void;
}

function formatDateTime(ms: number): string {
  try {
    return new Intl.DateTimeFormat("fr-FR", {
      day: "2-digit",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(ms));
  } catch {
    return "";
  }
}

function statusText(status: SavedScanDoc["status"]): {
  label: string;
  colorClass: string;
} {
  switch (status) {
    case "healthy":
      return { label: "● Saine", colorClass: "text-[#065F46]" };
    case "diseased":
      return { label: "▲ Malade", colorClass: "text-[#92400E]" };
    case "uncertain":
      return { label: "◆ Incertain", colorClass: "text-[#075985]" };
    default:
      return { label: "✖ Hors sujet", colorClass: "text-[#9F1239]" };
  }
}

export const HistorySection: React.FC<HistorySectionProps> = ({
  user,
  scans,
  chatMessages,
  onSignIn,
  onOpenScan,
  onAskAboutScan,
  onDeleteScan,
  onOpenAssistant,
}) => {
  return (
    <section className="bg-[#F8FAF9] py-10">
      <div className="max-w-[1160px] mx-auto px-6 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <p className="text-xs font-mono text-[#1B7A57] mb-1">
              Historique personnel · Compte Google (Gmail)
            </p>
            <h1 className="text-2xl sm:text-3xl font-semibold text-[#14221B] tracking-tight">
              Vos diagnostics et discussions enregistrés
            </h1>
            <p className="text-sm text-[#4A5D54] mt-1">
              Votre historique est privé et uniquement enregistré lorsque vous êtes connecté à
              votre compte Google.
            </p>
          </div>
        </div>

        {!user ? (
          <div className="bg-white border border-[#DCE6E0] rounded-xl p-10 text-center max-w-xl mx-auto space-y-4">
            <div className="w-12 h-12 rounded-full bg-[#E6F3ED] text-[#1B7A57] flex items-center justify-center mx-auto">
              <Lock className="w-5 h-5" />
            </div>
            <div className="space-y-1.5">
              <h2 className="text-lg font-semibold text-[#14221B]">
                Connectez votre compte Gmail pour voir votre historique
              </h2>
              <p className="text-xs text-[#4A5D54] leading-relaxed">
                Par confidentialité, l'historique des plantes analysées et des messages est
                activé uniquement après connexion avec Google. Reconnectez-vous à tout moment
                pour retrouver vos recherches.
              </p>
            </div>
            <button
              type="button"
              onClick={onSignIn}
              className="px-5 py-2.5 bg-[#1B7A57] hover:bg-[#145E43] text-white text-sm font-medium rounded-lg inline-flex items-center gap-2 cursor-pointer"
            >
              <LogIn className="w-4 h-4" />
              <span>Se connecter avec Google</span>
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Diagnostics enregistrés */}
            <div className="lg:col-span-8 bg-white border border-[#DCE6E0] rounded-xl p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-[#E8F0EC] pb-3">
                <h2 className="text-base font-semibold text-[#14221B]">
                  Plantes analysées ({scans.length})
                </h2>
                <span className="text-xs text-[#4A5D54] font-mono truncate max-w-[240px]">
                  {user.email}
                </span>
              </div>

              {scans.length === 0 ? (
                <div className="py-10 text-center space-y-2">
                  <Clock className="w-6 h-6 text-[#6B7F75] mx-auto" />
                  <p className="text-sm font-medium text-[#14221B]">
                    Aucune plante enregistrée pour ce compte
                  </p>
                  <p className="text-xs text-[#4A5D54]">
                    Chaque analyse effectuée maintenant que vous êtes connecté sera sauvegardée
                    ici automatiquement.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {scans.map((scan) => {
                    const st = statusText(scan.status);
                    return (
                      <div
                        key={scan.id}
                        className="p-3.5 rounded-lg border border-[#DCE6E0] bg-[#F8FAF9] flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                      >
                        <div className="flex items-start gap-3.5 min-w-0">
                          {scan.thumbnailDataUrl ? (
                            <img
                              src={scan.thumbnailDataUrl}
                              alt={scan.plantName}
                              className="w-16 h-16 rounded-lg object-cover border border-[#DCE6E0] shrink-0"
                            />
                          ) : (
                            <div className="w-16 h-16 rounded-lg bg-[#E6F3ED] border border-[#DCE6E0] shrink-0" />
                          )}
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-2.5 text-xs">
                              <span className={`font-semibold ${st.colorClass}`}>
                                {st.label}
                              </span>
                              <span className="text-[#6B7F75] font-mono tabular-nums">
                                {formatDateTime(scan.createdAtMs)}
                              </span>
                              <span className="text-[#4A5D54] font-mono tabular-nums">
                                {(scan.confidenceScore * 100).toFixed(0)} %
                              </span>
                            </div>
                            <p className="text-sm font-semibold text-[#14221B] truncate">
                              {scan.plantName || scan.fileName}
                            </p>
                            <p className="text-xs text-[#4A5D54] line-clamp-2">
                              {scan.diseaseName !== "Non applicable"
                                ? `${scan.diseaseName} — ${scan.diseaseSummary}`
                                : scan.diseaseSummary}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => onOpenScan(scan)}
                            className="px-3 py-1.5 text-xs font-medium bg-white border border-[#DCE6E0] hover:border-[#1B7A57] hover:bg-[#E6F3ED] text-[#14221B] rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5 text-[#1B7A57]" />
                            <span>Revoir</span>
                          </button>
                          {scan.isLeaf && (
                            <button
                              type="button"
                              onClick={() => onAskAboutScan(scan)}
                              className="px-3 py-1.5 text-xs font-medium bg-white border border-[#DCE6E0] hover:border-[#1B7A57] hover:bg-[#E6F3ED] text-[#14221B] rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                              title="Poser une question sur cette plante"
                            >
                              <MessageSquare className="w-3.5 h-3.5 text-[#1B7A57]" />
                              <span className="hidden sm:inline">Assistant</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onDeleteScan(scan.id)}
                            title="Supprimer de l'historique"
                            className="p-1.5 text-[#6B7F75] hover:text-[#9F1239] hover:bg-[#FFF1F2] rounded-lg cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Résumé des discussions enregistrées */}
            <div className="lg:col-span-4 bg-white border border-[#DCE6E0] rounded-xl p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-[#E8F0EC] pb-3">
                <h2 className="text-base font-semibold text-[#14221B]">
                  Messages Assistant IA ({chatMessages.length})
                </h2>
              </div>

              {chatMessages.length === 0 ? (
                <p className="text-xs text-[#4A5D54] leading-relaxed">
                  Vos questions et photos envoyées dans l'Assistant IA seront sauvegardées ici
                  automatiquement.
                </p>
              ) : (
                <div className="space-y-2.5 max-h-[380px] overflow-y-auto pr-1">
                  {chatMessages
                    .filter((m) => m.role === "user")
                    .slice(-8)
                    .reverse()
                    .map((m) => (
                      <div
                        key={m.id}
                        className="p-2.5 rounded-lg bg-[#F8FAF9] border border-[#E8F0EC] flex items-start gap-2.5"
                      >
                        {m.thumbnailDataUrl && (
                          <img
                            src={m.thumbnailDataUrl}
                            alt="Miniature"
                            className="w-10 h-10 rounded object-cover border border-[#DCE6E0] shrink-0"
                          />
                        )}
                        <div className="min-w-0">
                          <p className="text-[11px] font-mono text-[#6B7F75]">
                            {formatDateTime(m.createdAtMs)}
                          </p>
                          <p className="text-xs text-[#14221B] line-clamp-2 mt-0.5">{m.text}</p>
                        </div>
                      </div>
                    ))}
                </div>
              )}

              <button
                type="button"
                onClick={onOpenAssistant}
                className="w-full py-2.5 px-4 bg-[#1B7A57] hover:bg-[#145E43] text-white text-xs font-medium rounded-lg inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <MessageSquare className="w-4 h-4" />
                <span>Ouvrir la discussion complète</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
