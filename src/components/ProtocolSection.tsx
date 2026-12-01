import React from "react";
import { ExternalLink } from "lucide-react";
import { DATASET_AND_TECH_REFERENCES } from "../data/projectProtocolData";

const SIMPLE_PIPELINE = [
  {
    step: "01",
    title: "Préparation OpenCV & HSV",
    detail:
      "Chaque photo est redimensionnée en 224×224 RGB. Un filtrage couleur HSV (OpenCV) permet d'isoler la feuille et d'ignorer le fond.",
  },
  {
    step: "02",
    title: "Données propres sans fuite (pHash)",
    detail:
      "Les photos identiques ou quasi-identiques sont regroupées avant la séparation Train / Validation / Test (70% / 15% / 15%) pour éviter un score artificiel.",
  },
  {
    step: "03",
    title: "Modèle CNN & MobileNetV2",
    detail:
      "Comparaison entre un CNN classique et MobileNetV2 (Transfer Learning) avec gestion du déséquilibre des classes.",
  },
  {
    step: "04",
    title: "Explication Grad-CAM & Rejet",
    detail:
      "La carte thermique Grad-CAM montre les taches observées par le modèle. Les images hors sujet (non plantes) ou floues sont rejetées.",
  },
];

export const ProtocolSection: React.FC = () => {
  return (
    <section className="bg-[#F8FAF9] py-10">
      <div className="max-w-[1160px] mx-auto px-6 space-y-8">
        <div>
          <p className="text-xs font-mono text-[#1B7A57] mb-1">
            Projet IA #25 · Chaymae RIFKI & Imane OUBOUNI · Encadrant : Pr. Youness Idrissi Khamlichi
          </p>
          <h1 className="text-2xl sm:text-3xl font-semibold text-[#14221B] tracking-tight">
            Méthode utilisée et sources des données
          </h1>
          <p className="text-sm text-[#4A5D54] mt-1.5 max-w-2xl">
            Comment fonctionne l'application en 4 étapes simples, avec les datasets et outils
            officiels utilisés.
          </p>
        </div>

        {/* 4 étapes simples */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {SIMPLE_PIPELINE.map((item) => (
            <div key={item.step} className="bg-white border border-[#DCE6E0] rounded-xl p-5">
              <p className="text-xs font-mono font-semibold text-[#1B7A57] mb-1.5">
                Étape {item.step}
              </p>
              <h2 className="text-sm font-semibold text-[#14221B] mb-1.5">{item.title}</h2>
              <p className="text-xs text-[#4A5D54] leading-relaxed">{item.detail}</p>
            </div>
          ))}
        </div>

        {/* Tableau court et clair */}
        <div className="bg-white border border-[#DCE6E0] rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E8F0EC]">
            <h2 className="text-base font-semibold text-[#14221B]">
              Résumé rapide des deux modèles étudiés
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-[#F8FAF9] border-b border-[#DCE6E0] text-[#4A5D54]">
                  <th className="py-2.5 px-4 font-semibold">Élément</th>
                  <th className="py-2.5 px-4 font-semibold">CNN de base</th>
                  <th className="py-2.5 px-4 font-semibold">MobileNetV2 (Recommandé)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E8F0EC]">
                <tr>
                  <td className="py-3 px-4 font-medium text-[#1B7A57]">Principe</td>
                  <td className="py-3 px-4 text-[#4A5D54]">Réseau entraîné de zéro (4 blocs Conv2D)</td>
                  <td className="py-3 px-4 text-[#14221B]">Modèle préentraîné adapté aux plantes (Transfer Learning)</td>
                </tr>
                <tr>
                  <td className="py-3 px-4 font-medium text-[#1B7A57]">Entrée image</td>
                  <td className="py-3 px-4 text-[#4A5D54]">224 × 224 RGB normalisée [0, 1]</td>
                  <td className="py-3 px-4 text-[#14221B]">224 × 224 RGB + masquage de fond OpenCV HSV</td>
                </tr>
                <tr>
                  <td className="py-3 px-4 font-medium text-[#1B7A57]">Atout principal</td>
                  <td className="py-3 px-4 text-[#4A5D54]">Simple pour comparer les performances</td>
                  <td className="py-3 px-4 text-[#14221B]">Plus rapide, plus précis et plus léger pour le web</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        {/* Sources officielles */}
        <div className="bg-white border border-[#DCE6E0] rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E8F0EC]">
            <h2 className="text-base font-semibold text-[#14221B]">
              Sources des datasets et bibliothèques
            </h2>
          </div>
          <div className="divide-y divide-[#E8F0EC]">
            {DATASET_AND_TECH_REFERENCES.map((ref) => (
              <div
                key={ref.name}
                className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 hover:bg-[#F8FAF9]"
              >
                <div>
                  <p className="text-sm font-semibold text-[#14221B]">{ref.name}</p>
                  <p className="text-xs text-[#4A5D54] mt-0.5">{ref.role}</p>
                </div>
                <a
                  href={ref.url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1B7A57] hover:underline shrink-0"
                >
                  <span>Ouvrir la source</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
};
