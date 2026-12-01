import React from "react";
import { ArrowRight, Camera, ShieldCheck } from "lucide-react";
import { SIMPLE_WORKFLOW_STEPS } from "../data/projectProtocolData";

interface HeroSectionProps {
  onStartDetection: () => void;
  onExploreMethod: () => void;
}

export const HeroSection: React.FC<HeroSectionProps> = ({
  onStartDetection,
  onExploreMethod,
}) => {
  return (
    <section className="bg-[#F8FAF9] border-b border-[#DCE6E0]">
      <div className="max-w-[1200px] mx-auto px-6 py-12 lg:py-16">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
          <div className="lg:col-span-7 flex flex-col justify-between">
            <div>
              <p className="text-xs font-mono text-[#1B7A57] tracking-wide mb-4">
                Projet IA · Sujet #25 · Pr. Youness Idrissi Khamlichi
              </p>

              <h1
                className="text-3xl sm:text-4xl lg:text-[2.65rem] font-semibold text-[#14221B] tracking-tight leading-[1.15] mb-5 max-w-2xl"
                style={{ textWrap: "balance" }}
              >
                Identifiez votre plante et détectez ses maladies en quelques secondes
              </h1>

              <p className="text-base text-[#4A5D54] leading-relaxed max-w-[62ch] mb-8">
                Photographiez directement une feuille avec votre caméra ou importez une image.
                L'intelligence artificielle (CNN / MobileNetV2) reconnaît la plante, vérifie
                son état de santé, explique la zone analysée via Grad-CAM et vous donne des
                conseils pratiques pour la protéger.
              </p>

              <div className="flex flex-wrap items-center gap-4 mb-10">
                <button
                  type="button"
                  onClick={onStartDetection}
                  className="inline-flex items-center gap-2.5 px-6 py-3 text-sm font-medium text-white bg-[#1B7A57] hover:bg-[#145E43] rounded-lg transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Camera className="w-4 h-4" />
                  <span>Scanner ou importer une feuille</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={onExploreMethod}
                  className="inline-flex items-center gap-2 px-5 py-3 text-sm font-medium text-[#14221B] bg-white border border-[#DCE6E0] hover:border-[#9EB5A9] hover:bg-[#F0F5F2] rounded-lg transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span>Méthode & sources des données</span>
                </button>
              </div>
            </div>

            <div className="pt-5 border-t border-[#DCE6E0] flex items-start gap-2.5 text-sm text-[#4A5D54]">
              <ShieldCheck className="w-4 h-4 text-[#1B7A57] shrink-0 mt-0.5" />
              <span>
                Outil académique d'aide à l'identification : rejette automatiquement les photos
                qui ne sont pas des feuilles et signale les résultats incertains.
              </span>
            </div>
          </div>

          <div className="lg:col-span-5 flex">
            <div className="w-full bg-white border border-[#DCE6E0] rounded-xl p-4 flex flex-col justify-between">
              <div className="flex items-center justify-between text-xs text-[#4A5D54] mb-3 pb-2.5 border-b border-[#E8F0EC]">
                <span className="font-medium text-[#14221B]">Exemple d'analyse foliaire</span>
                <span className="font-mono tabular-nums">PlantVillage</span>
              </div>

              <div className="relative flex-1 min-h-[250px] rounded-lg overflow-hidden bg-[#F0F5F2] border border-[#E8F0EC]">
                <img
                  src="/src/assets/images/leaf_early_blight_1796126601497.jpg"
                  alt="Feuille de tomate présentant des lésions d'alternariose"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#0D1A14]/85 via-[#0D1A14]/45 to-transparent p-4 text-white">
                  <p className="text-xs font-mono text-[#A7F3D0] mb-0.5">
                    Tomate · Alternariose détectée
                  </p>
                  <p className="text-xs text-[#E2EBE6] leading-snug">
                    Identification de la plante, carte Grad-CAM des taches et recommandations d'entretien.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Parcours en 4 étapes simples */}
        <div className="mt-10 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {SIMPLE_WORKFLOW_STEPS.map((step) => (
            <div
              key={step.index}
              className="bg-white border border-[#DCE6E0] rounded-xl p-5"
            >
              <p className="text-xs font-mono font-semibold text-[#1B7A57] mb-2">
                {step.index}.
              </p>
              <h2 className="text-base font-semibold text-[#14221B] mb-1.5">{step.title}</h2>
              <p className="text-xs text-[#4A5D54] leading-relaxed">{step.description}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
};
