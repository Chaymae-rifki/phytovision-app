import { useEffect, useState } from "react";
import { onAuthStateChanged, type User } from "firebase/auth";
import { DeliverablesSection } from "./components/DeliverablesSection";
import {
  DetectionWorkbench,
  type LoadedScanPayload,
} from "./components/DetectionWorkbench";
import { HistorySection } from "./components/HistorySection";
import { Navbar, type NavSection } from "./components/Navbar";
import { PlantChatbot, type ChatMessage } from "./components/PlantChatbot";
import { ProtocolSection } from "./components/ProtocolSection";
import {
  auth,
  clearChatHistory,
  deleteScanHistory,
  ensureUserProfile,
  saveChatMessage,
  saveScanHistory,
  signInWithGoogle,
  signOutUser,
  subscribeChatHistory,
  subscribeScanHistory,
  type SavedChatDoc,
  type SavedScanDoc,
} from "./firebase";
import type { AnalysisResult } from "./types";

export default function App() {
  const [activeSection, setActiveSection] = useState<NavSection>("scanner");
  const [chatPlantContext, setChatPlantContext] = useState<AnalysisResult | null>(null);
  const [loadedScan, setLoadedScan] = useState<LoadedScanPayload | null>(null);

  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState<boolean>(true);
  const [authError, setAuthError] = useState<string | null>(null);

  const [cloudScans, setCloudScans] = useState<SavedScanDoc[]>([]);
  const [cloudChats, setCloudChats] = useState<SavedChatDoc[]>([]);
  const [pendingCloudChats, setPendingCloudChats] = useState<ChatMessage[]>([]);
  const [sessionChats, setSessionChats] = useState<ChatMessage[]>([]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setAuthLoading(false);
      if (currentUser) {
        setAuthError(null);
        void ensureUserProfile(currentUser).catch((err) => {
          console.error("Profile sync error:", err);
        });
      } else {
        setCloudScans([]);
        setCloudChats([]);
        setPendingCloudChats([]);
      }
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    if (!user) return;
    const unsubScans = subscribeScanHistory(user.uid, (items) => {
      setCloudScans(items);
    });
    const unsubChats = subscribeChatHistory(user.uid, (items) => {
      setCloudChats(items);
      // Nettoie les messages optimistes déjà synchronisés
      setPendingCloudChats((pending) =>
        pending.filter((pm) => {
          const pmTs = Number(pm.id.split("-")[1] || 0);
          return !items.some(
            (cm) =>
              cm.role === pm.role &&
              cm.text === pm.text &&
              Math.abs(cm.createdAtMs - pmTs) < 60_000
          );
        })
      );
    });
    return () => {
      unsubScans();
      unsubChats();
    };
  }, [user]);

  const handleSignIn = async () => {
    setAuthError(null);
    try {
      await signInWithGoogle();
    } catch (err: any) {
      const code = String(err?.code || "");
      if (
        code === "auth/popup-closed-by-user" ||
        code === "auth/cancelled-popup-request"
      ) {
        return;
      }
      if (code === "auth/popup-blocked") {
        setAuthError(
          "Le navigateur a bloqué la fenêtre Google. Autorisez les pop-ups pour ce site puis réessayez."
        );
        return;
      }
      if (code === "auth/unauthorized-domain") {
        setAuthError(
          `Ce domaine (${window.location.hostname}) n'est pas encore autorisé dans Firebase Auth (Authentication > Settings > Authorized domains).`
        );
        return;
      }
      if (code === "auth/operation-not-allowed") {
        setAuthError(
          "La connexion Google n'est pas activée dans ce projet Firebase (Authentication > Sign-in method > Google)."
        );
        return;
      }
      console.error("Google sign-in error:", err);
      setAuthError(
        `Impossible de finaliser la connexion Google (${code || "erreur réseau"}). Vérifiez les pop-ups et réessayez.`
      );
    }
  };

  const handleSignOut = async () => {
    setAuthError(null);
    await signOutUser();
  };

  const handleScanComplete = async ({
    fileName,
    thumbnailDataUrl,
    result,
  }: {
    fileName: string;
    thumbnailDataUrl: string;
    result: AnalysisResult;
  }) => {
    if (!user) return;
    try {
      await saveScanHistory(user.uid, fileName, thumbnailDataUrl, result);
    } catch (err) {
      console.error("Failed to save scan history:", err);
    }
  };

  const handleDeleteScan = async (scanId: string) => {
    if (!user) return;
    await deleteScanHistory(user.uid, scanId);
  };

  const handleOpenScanFromHistory = (scan: SavedScanDoc) => {
    const reconstructed: AnalysisResult = {
      isLeaf: scan.isLeaf,
      offTopicReason: scan.isLeaf ? "" : scan.diseaseSummary,
      predictedClass: scan.plantName,
      plantName: scan.plantName,
      plantInfo: scan.plantInfo,
      diseaseName: scan.diseaseName,
      diseaseSummary: scan.diseaseSummary,
      healthCategory:
        scan.status === "healthy"
          ? "healthy"
          : scan.status === "off_topic"
          ? "off_topic"
          : "diseased",
      status: scan.status,
      confidenceScore: scan.confidenceScore,
      uncertaintyThreshold: 0.7,
      isUncertain: scan.status === "uncertain",
      modelProfile: "mobilenetv2",
      topPredictions: [],
      attentionRegions: [
        {
          x: 0.5,
          y: 0.5,
          radius: 0.16,
          intensity: 0.8,
          note: "Zone principale analysée",
        },
      ],
      focusOnLeafRatio: scan.focusOnLeafRatio,
      visualObservations: [],
      careAdvice: scan.careAdvice,
      agronomicNote: scan.agronomicNote,
      fileSizeBytes: 0,
      inferenceTimeMs: 0,
    };

    setLoadedScan({
      key: Date.now(),
      imageUrl: scan.thumbnailDataUrl,
      fileName: scan.fileName,
      result: reconstructed,
    });
    setActiveSection("scanner");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleAskChatbotFromScan = (result: AnalysisResult) => {
    setChatPlantContext(result);
    setActiveSection("assistant");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleAskAboutHistoryScan = (scan: SavedScanDoc) => {
    setChatPlantContext({
      isLeaf: scan.isLeaf,
      offTopicReason: "",
      predictedClass: scan.plantName,
      plantName: scan.plantName,
      plantInfo: scan.plantInfo,
      diseaseName: scan.diseaseName,
      diseaseSummary: scan.diseaseSummary,
      healthCategory: scan.status === "healthy" ? "healthy" : "diseased",
      status: scan.status,
      confidenceScore: scan.confidenceScore,
      uncertaintyThreshold: 0.7,
      isUncertain: false,
      modelProfile: "mobilenetv2",
      topPredictions: [],
      attentionRegions: [],
      focusOnLeafRatio: scan.focusOnLeafRatio,
      visualObservations: [],
      careAdvice: scan.careAdvice,
      agronomicNote: scan.agronomicNote,
      fileSizeBytes: 0,
      inferenceTimeMs: 0,
    });
    setActiveSection("assistant");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleAddChatMessage = async (msg: ChatMessage, thumbnailUrl?: string) => {
    if (user) {
      // Affichage optimiste immédiat pendant l'enregistrement Firestore
      setPendingCloudChats((prev) => [...prev, msg]);
      try {
        await saveChatMessage(
          user.uid,
          msg.role,
          msg.text,
          thumbnailUrl,
          msg.sources
        );
      } catch (err) {
        console.error("Failed to persist chat message:", err);
      }
    } else {
      setSessionChats((prev) => [...prev, msg]);
    }
  };

  const handleClearChat = async () => {
    if (user) {
      setPendingCloudChats([]);
      await clearChatHistory(
        user.uid,
        cloudChats.map((c) => c.id)
      );
    } else {
      setSessionChats([]);
    }
  };

  const activeChatMessages: ChatMessage[] = user
    ? [
        ...cloudChats.map((c) => ({
          id: c.id,
          role: c.role,
          text: c.text,
          imageUrl: c.thumbnailDataUrl,
          sources: c.sources,
        })),
        ...pendingCloudChats,
      ]
    : sessionChats;

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAF9] text-[#14221B]">
      <Navbar
        activeSection={activeSection}
        onNavigate={setActiveSection}
        user={user}
        authLoading={authLoading}
        onSignIn={() => void handleSignIn()}
        onSignOut={() => void handleSignOut()}
      />

      {authError && (
        <div className="bg-[#FFF1F2] border-b border-[#FECDD3] px-6 py-2 text-xs text-[#9F1239] text-center">
          {authError}
        </div>
      )}

      <main className="flex-1">
        {/* Maintenus montés en mémoire pour ne jamais perdre l'état en changeant d'onglet */}
        <div className={activeSection === "scanner" ? "block" : "hidden"}>
          <DetectionWorkbench
            isActiveTab={activeSection === "scanner"}
            loadedScan={loadedScan}
            onScanComplete={handleScanComplete}
            onAskChatbot={handleAskChatbotFromScan}
          />
        </div>

        <div className={activeSection === "assistant" ? "block" : "hidden"}>
          <PlantChatbot
            isActiveTab={activeSection === "assistant"}
            user={user}
            messages={activeChatMessages}
            activePlantContext={chatPlantContext}
            onClearContext={() => setChatPlantContext(null)}
            onSignIn={() => void handleSignIn()}
            onAddMessage={handleAddChatMessage}
            onClearChat={handleClearChat}
          />
        </div>

        {activeSection === "historique" && (
          <HistorySection
            user={user}
            scans={user ? cloudScans : []}
            chatMessages={user ? cloudChats : []}
            onSignIn={() => void handleSignIn()}
            onOpenScan={handleOpenScanFromHistory}
            onAskAboutScan={handleAskAboutHistoryScan}
            onDeleteScan={(id) => void handleDeleteScan(id)}
            onOpenAssistant={() => setActiveSection("assistant")}
          />
        )}

        {activeSection === "methode" && <ProtocolSection />}
        {activeSection === "code" && <DeliverablesSection />}
      </main>

      <footer className="bg-white border-t border-[#DCE6E0]">
        <div className="max-w-[1160px] mx-auto px-6 py-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 text-xs text-[#4A5D54]">
          <span>
            PhytoVision · Réalisé par Chaymae RIFKI & Imane OUBOUNI · Encadré par Pr. Youness Idrissi Khamlichi
          </span>
          <span>Sujet #25 — Détection des maladies des plantes</span>
        </div>
      </footer>
    </div>
  );
}
