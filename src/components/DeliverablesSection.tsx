import React, { useEffect, useState } from "react";
import { Check, Copy, Download, FileCode2 } from "lucide-react";
import type { DeliverableFile } from "../types";
import { safeParseJsonResponse } from "../utils/fetchJson";

export const DeliverablesSection: React.FC = () => {
  const [files, setFiles] = useState<DeliverableFile[]>([]);
  const [activeId, setActiveId] = useState<string>("preprocessing");
  const [copied, setCopied] = useState<boolean>(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch("/api/deliverables")
      .then((res) => safeParseJsonResponse<{ files: DeliverableFile[] }>(res))
      .then((parsed) => {
        if (!active) return;
        if (!parsed.ok || !parsed.data) {
          throw new Error(parsed.errorMessage || "Impossible de charger les livrables Python.");
        }
        const list = parsed.data.files || [];
        setFiles(list);
        if (list.length > 0) setActiveId(list[0].id);
      })
      .catch((err) => {
        if (!active) return;
        setLoadError(err?.message || "Erreur de chargement.");
      });
    return () => {
      active = false;
    };
  }, []);

  const currentFile = files.find((f) => f.id === activeId) || files[0];

  const handleCopy = async () => {
    if (!currentFile) return;
    await navigator.clipboard.writeText(currentFile.content);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <section id="deliverables-section" className="bg-white border-b border-[#DCE6E0]">
      <div className="max-w-[1280px] mx-auto px-6 py-12">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-8 pb-5 border-b border-[#DCE6E0]">
          <div>
            <p className="text-xs font-mono text-[#1B7A57] mb-1.5">
              Réalisé par Chaymae RIFKI & Imane OUBOUNI · Python / OpenCV / TensorFlow / Flask
            </p>
            <h2 className="text-2xl font-semibold text-[#14221B] tracking-tight">
              Code source modulaire et livrables du projet
            </h2>
          </div>
          <p className="text-xs text-[#4A5D54] font-mono">
            TensorFlow 2.16.1 · OpenCV 4.9 · Scikit-learn 1.4.2 · Flask 3.0.3
          </p>
        </div>

        {loadError ? (
          <div className="p-4 rounded-lg bg-[#FFF1F2] border border-[#FECDD3] text-sm text-[#9F1239]">
            {loadError}
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
            {/* Liste des modules */}
            <div className="lg:col-span-4 bg-[#F8FAF9] border border-[#DCE6E0] rounded-xl p-3 space-y-1">
              {files.map((file) => {
                const isActive = currentFile?.id === file.id;
                return (
                  <button
                    key={file.id}
                    type="button"
                    onClick={() => setActiveId(file.id)}
                    className={`w-full text-left px-3 py-2.5 rounded-lg transition-colors flex items-center justify-between gap-2 cursor-pointer ${
                      isActive
                        ? "bg-white border border-[#DCE6E0] text-[#14221B]"
                        : "border border-transparent text-[#4A5D54] hover:bg-[#F0F5F2] hover:text-[#14221B]"
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <FileCode2
                        className={`w-4 h-4 shrink-0 ${
                          isActive ? "text-[#1B7A57]" : "text-[#6B7F75]"
                        }`}
                      />
                      <div className="min-w-0">
                        <p className="text-xs font-mono font-medium truncate">{file.path}</p>
                        <p className="text-[11px] text-[#6B7F75] truncate">{file.category}</p>
                      </div>
                    </div>
                    <span className="text-[11px] font-mono text-[#6B7F75] tabular-nums shrink-0">
                      {file.lines} L
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Aperçu code source */}
            <div className="lg:col-span-8 bg-[#F8FAF9] border border-[#DCE6E0] rounded-xl overflow-hidden flex flex-col">
              {currentFile && (
                <>
                  <div className="px-4 py-3 bg-white border-b border-[#DCE6E0] flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2 text-xs font-mono text-[#14221B]">
                      <span className="font-semibold">{currentFile.path}</span>
                      <span className="text-[#6B7F75]">·</span>
                      <span className="text-[#4A5D54]">{currentFile.category}</span>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={handleCopy}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white border border-[#DCE6E0] hover:border-[#9EB5A9] text-[#14221B] rounded-md cursor-pointer"
                      >
                        {copied ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-[#1B7A57]" />
                            <span>Copié</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5 text-[#4A5D54]" />
                            <span>Copier</span>
                          </>
                        )}
                      </button>

                      <a
                        href={`/api/deliverables/download?id=${encodeURIComponent(currentFile.id)}`}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#1B7A57] hover:bg-[#145E43] text-white rounded-md transition-colors"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Télécharger</span>
                      </a>
                    </div>
                  </div>

                  <pre className="p-4 text-xs font-mono text-[#14221B] overflow-x-auto max-h-[460px] leading-relaxed bg-[#F8FAF9]">
                    <code>{currentFile.content}</code>
                  </pre>
                </>
              )}
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
