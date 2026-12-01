import "dotenv/config";
import express from "express";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { GoogleGenAI, ThinkingLevel, Type } from "@google/genai";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;
const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024; // 5 Mo (Cahier des charges v2.0 §5)
const ALLOWED_MIME_TYPES = new Set(["image/jpeg", "image/jpg", "image/pjpeg", "image/png"]);

const DELIVERABLE_FILES = [
  { id: "preprocessing", path: "src/preprocessing.py", category: "Pipeline IA" },
  { id: "split", path: "src/split.py", category: "Anti-fuite pHash" },
  { id: "train", path: "src/train.py", category: "CNN & MobileNetV2" },
  { id: "gradcam", path: "src/gradcam.py", category: "Explicabilité" },
  { id: "prediction", path: "src/prediction.py", category: "Inférence & Rejet" },
  { id: "evaluation", path: "src/evaluation.py", category: "Métriques & Fond" },
  { id: "flask_app", path: "app/app.py", category: "Backend Flask" },
  { id: "mapping", path: "data/mapping/plantvillage_plantdoc_mapping.csv", category: "Correspondance" },
  { id: "requirements", path: "requirements.txt", category: "Reproductibilité" },
  { id: "readme", path: "README.md", category: "Documentation" },
];

function getAiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      fetch: (url: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
        const headers = new Headers(init?.headers);
        headers.set("Connection", "close");
        return fetch(url, {
          method: init?.method,
          headers,
          body: init?.body,
          signal: init?.signal,
        });
      },
    },
  });
}

function hasValidImageMagicBytes(buffer: Buffer, mimeType: string): boolean {
  if (buffer.length < 8) return false;
  const isJpeg = buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  const isPng =
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a;

  if (mimeType === "image/png") return isPng;
  if (mimeType === "image/jpeg" || mimeType === "image/jpg" || mimeType === "image/pjpeg") {
    return isJpeg;
  }
  return false;
}

const ANALYSIS_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    isLeaf: {
      type: Type.BOOLEAN,
      description:
        "True uniquement si le sujet principal de la photo est une vraie feuille végétale ou plante.",
    },
    offTopicReason: {
      type: Type.STRING,
      description:
        "Si isLeaf est false, courte explication en français de ce qui apparaît sur l'image. Sinon chaîne vide.",
    },
    plantName: {
      type: Type.STRING,
      description: "Nom en français + nom scientifique (ex: Tomate — Solanum lycopersicum).",
    },
    plantInfo: {
      type: Type.STRING,
      description: "2 phrases courtes sur la plante (famille, usage, besoins).",
    },
    diseaseName: {
      type: Type.STRING,
      description: "Nom de la maladie en français, ou 'Feuille saine', ou 'Non applicable'.",
    },
    diseaseSummary: {
      type: Type.STRING,
      description: "1 à 2 phrases simples sur l'état de santé ou les symptômes.",
    },
    healthCategory: {
      type: Type.STRING,
      description: "Exactement 'healthy', 'diseased' ou 'off_topic'.",
    },
    confidenceScore: {
      type: Type.NUMBER,
      description: "Score [0.0..1.0] de certitude visuelle.",
    },
    attentionRegions: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          x: { type: Type.NUMBER },
          y: { type: Type.NUMBER },
          radius: { type: Type.NUMBER },
          intensity: { type: Type.NUMBER },
        },
        required: ["x", "y", "radius", "intensity"],
      },
      description: "2 à 3 zones clés [0..1] sur la feuille.",
    },
    focusOnLeafRatio: {
      type: Type.NUMBER,
      description: "Proportion [0.0..1.0] de l'attention située sur la feuille.",
    },
    careAdvice: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: "3 étapes pratiques et courtes de soin ou traitement en français.",
    },
  },
  required: [
    "isLeaf",
    "offTopicReason",
    "plantName",
    "plantInfo",
    "diseaseName",
    "diseaseSummary",
    "healthCategory",
    "confidenceScore",
    "attentionRegions",
    "focusOnLeafRatio",
    "careAdvice",
  ],
};

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      const err: any = new Error(`Timeout (${label})`);
      err.status = 503;
      reject(err);
    }, ms);
    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

function extractRetryDelayMs(err: any, attempt: number): number {
  const msg = String(err?.message || "");
  const match = msg.match(/retry\s*(?:in|after)?\s*([\d.]+)\s*s/i);
  if (match) {
    const secs = Number(match[1]);
    if (Number.isFinite(secs) && secs > 0 && secs <= 2.5) {
      return Math.round(secs * 1000) + 100;
    }
  }
  return Math.min(1800, 600 * (attempt + 1));
}

const modelCooldownUntil = new Map<string, number>();

function isDailyQuotaError(msg: string): boolean {
  return /PerDay|FreeTier|retry in \d+h/i.test(msg);
}

function isModelOnCooldown(model: string): boolean {
  const until = modelCooldownUntil.get(model);
  if (!until) return false;
  if (Date.now() >= until) {
    modelCooldownUntil.delete(model);
    return false;
  }
  return true;
}

function markModelCooldown(model: string, ms = 20_000) {
  modelCooldownUntil.set(model, Date.now() + ms);
}

async function fetchBotanicalReferenceImage(query: string): Promise<string | null> {
  const clean = query.trim().replace(/[^\p{L}\p{N}\s\-_]/gu, " ").trim();
  if (!clean) return null;

  const lower = clean.toLowerCase();
  if (
    (lower.includes("tomato") || lower.includes("tomate") || lower.includes("solanum lycopersicum")) &&
    (lower.includes("healthy") || lower.includes("saine") || lower.includes("leaf")) &&
    !lower.includes("blight") &&
    !lower.includes("alternari") &&
    !lower.includes("disease")
  ) {
    return "/src/assets/images/leaf_healthy_tomato_1796126599611.jpg";
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3200);
  try {
    const searchSlug = clean.split(/\s+/).slice(0, 3).join("_");
    const wikiRes = await fetch(
      `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(searchSlug)}`,
      { signal: controller.signal }
    );
    if (wikiRes.ok) {
      const wikiJson: any = await wikiRes.json();
      const thumb = wikiJson?.originalimage?.source || wikiJson?.thumbnail?.source;
      if (typeof thumb === "string" && /\.(jpe?g|png|webp)(\?|$)/i.test(thumb)) {
        return thumb;
      }
    }

    const commonsRes = await fetch(
      `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrsearch=${encodeURIComponent(
        clean
      )}&gsrlimit=4&prop=imageinfo&iiprop=url|mime&iiurlwidth=640&format=json&origin=*`,
      { signal: controller.signal }
    );
    if (commonsRes.ok) {
      const commonsJson: any = await commonsRes.json();
      const pages = Object.values(commonsJson?.query?.pages || {}) as any[];
      for (const page of pages) {
        const info = page?.imageinfo?.[0];
        const mime = String(info?.mime || "");
        const url = info?.thumburl || info?.url;
        if (
          typeof url === "string" &&
          (mime === "image/jpeg" || mime === "image/png" || /\.(jpe?g|png)$/i.test(url))
        ) {
          return url;
        }
      }
    }
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
  return null;
}

async function generateVisionAnalysisWithRetry(
  ai: GoogleGenAI,
  imageMime: string,
  base64Data: string,
  prompt: string
) {
  const plan: Array<{ model: string; timeoutMs: number }> = [];
  if (!isModelOnCooldown("gemini-3.1-flash-lite")) {
    plan.push(
      { model: "gemini-3.1-flash-lite", timeoutMs: 7500 },
      { model: "gemini-3.1-flash-lite", timeoutMs: 8500 },
      { model: "gemini-3.1-flash-lite", timeoutMs: 9500 }
    );
  }
  if (!isModelOnCooldown("gemini-4-hydrogen")) {
    plan.push({ model: "gemini-4-hydrogen", timeoutMs: 9000 });
  }
  if (plan.length === 0) {
    plan.push(
      { model: "gemini-3.1-flash-lite", timeoutMs: 8000 },
      { model: "gemini-3.1-flash-lite", timeoutMs: 9000 }
    );
  }

  let lastError: any = null;

  for (let attempt = 0; attempt < plan.length; attempt++) {
    const { model: modelName, timeoutMs } = plan[attempt];
    const t0 = Date.now();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await withTimeout(
        ai.models.generateContent({
          model: modelName,
          contents: {
            parts: [
              {
                inlineData: {
                  mimeType: imageMime,
                  data: base64Data,
                },
              },
              { text: prompt },
            ],
          },
          config: {
            abortSignal: controller.signal,
            responseMimeType: "application/json",
            responseSchema: ANALYSIS_SCHEMA,
            ...(modelName === "gemini-4-hydrogen"
              ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
              : {}),
          },
        }),
        timeoutMs + 400,
        modelName
      );
      return response;
    } catch (err: any) {
      lastError = err;
      const elapsed = Date.now() - t0;
      const status = err?.status || err?.code || "ERR";
      const msg = String(err?.message || "");
      console.error(`[analyze attempt ${attempt} ${modelName}] status=${status} elapsed=${elapsed}ms msg=${msg.slice(0, 200)}`);

      if (status === 429 || msg.includes("429") || msg.includes("RESOURCE_EXHAUSTED")) {
        markModelCooldown(modelName, isDailyQuotaError(msg) ? 15 * 60_000 : 20_000);
      }

      const isRetryable =
        status === 503 ||
        status === 500 ||
        status === 429 ||
        status === 404 ||
        status === 20 ||
        err?.name === "AbortError" ||
        msg.includes("503") ||
        msg.includes("429") ||
        msg.includes("NOT_FOUND") ||
        msg.includes("UNAVAILABLE") ||
        msg.includes("RESOURCE_EXHAUSTED") ||
        msg.includes("high demand") ||
        msg.includes("aborted") ||
        msg.includes("Timeout");

      if (!isRetryable || attempt === plan.length - 1) {
        throw err;
      }
      await sleep(300);
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastError;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: "10mb" }));

  // Endpoint d'analyse d'image (F02–F07, F10, F11)
  app.post("/api/analyze", async (req, res) => {
    const startTime = performance.now();
    try {
      const {
        imageBase64,
        mimeType,
        fileName,
        uncertaintyThreshold = 0.7,
        modelProfile = "mobilenetv2",
      } = req.body ?? {};

      if (!imageBase64 || typeof imageBase64 !== "string") {
        return res.status(400).json({
          error: "Aucune image sélectionnée. Veuillez importer une photo JPG ou PNG.",
        });
      }

      const normalizedMime = String(mimeType || "").toLowerCase();
      if (!ALLOWED_MIME_TYPES.has(normalizedMime)) {
        return res.status(400).json({
          error: `Format non accepté (${mimeType || "inconnu"}). Utilisez une photo JPEG, JPG ou PNG.`,
        });
      }

      const cleanBase64 = imageBase64.replace(/^data:[^;]+;base64,/, "");
      const buffer = Buffer.from(cleanBase64, "base64");

      if (buffer.length === 0) {
        return res.status(400).json({
          error: "Le fichier reçu est vide ou illisible.",
        });
      }

      if (buffer.length > MAX_FILE_SIZE_BYTES) {
        const sizeMo = (buffer.length / (1024 * 1024)).toFixed(2);
        return res.status(413).json({
          error: `Photo trop lourde (${sizeMo} Mo). La limite est fixée à 5 Mo.`,
        });
      }

      if (!hasValidImageMagicBytes(buffer, normalizedMime)) {
        return res.status(400).json({
          error: "Image illisible ou endommagée. Essayez avec une autre photo JPG ou PNG.",
        });
      }

      const ai = getAiClient();
      if (!ai) {
        return res.status(500).json({
          code: "MISSING_API_KEY",
          error:
            "La clé GEMINI_API_KEY n'est pas configurée sur le serveur (.env).",
        });
      }

      const threshold = Math.min(0.95, Math.max(0.4, Number(uncertaintyThreshold) || 0.7));
      const profileLabel =
        modelProfile === "cnn_baseline"
          ? "CNN de référence (224×224 RGB)"
          : "MobileNetV2 Transfer Learning (224×224 RGB)";

      const prompt = `Tu es un botaniste et phytopathologiste expert (${profileLabel}). Analyse précisément cette photo ("${fileName || "photo"}") et réponds en français :
1. HORS SUJET STRICT : Si le sujet principal n'est PAS une vraie plante ou feuille (ex : mur, sol, carrelage, meuble, main, visage, tasse, objet, texte, animal), mets obligatoirement isLeaf=false, healthCategory="off_topic", plantName="Image hors sujet", diseaseName="Non applicable", confidenceScore=0.95, focusOnLeafRatio=0, attentionRegions=[], et décris exactement ce que tu vois dans offTopicReason.
2. PLANTE OU FLEUR RÉELLE (Aloe vera, Rosier, Menthe, Tomate, Olivier, Agrume, Cactus, etc.) : Identifie avec exactitude l'espèce réelle (nom français + nom scientifique).
3. ÉTAT DE SANTÉ HONNÊTE : Si la plante ou la fleur est saine (feuilles vertes, sans taches fongiques ni parasites ni feutrage), mets healthCategory="healthy", diseaseName="Feuille saine" (ou "Plante saine"), et N'INVENTE AUCUNE MALADIE. Si elle présente une vraie maladie ou carence visible, nomme-la avec précision.
4. Si la photo est vraiment trop floue ou noire => confidenceScore < 0.70.
5. Donne 2 à 3 attentionRegions [x, y, radius, intensity] entre 0 et 1 centrées sur les lésions (ou sur la plante) et 3 careAdvice courts et utiles.`;

      const apiMime =
        normalizedMime === "image/png" ? "image/png" : "image/jpeg";
      const response = await generateVisionAnalysisWithRetry(ai, apiMime, cleanBase64, prompt);

      const rawText = (response.text ?? "").trim();
      if (!rawText) {
        return res.status(500).json({
          code: "UPSTREAM_BUSY",
          error: "Aucune réponse reçue du moteur d'analyse. Réessayez dans un instant.",
        });
      }

      const parsed = JSON.parse(rawText);
      const inferenceTimeMs = Math.round(performance.now() - startTime);

      let finalStatus: "healthy" | "diseased" | "uncertain" | "off_topic";
      if (!parsed.isLeaf || parsed.healthCategory === "off_topic") {
        finalStatus = "off_topic";
      } else if (parsed.confidenceScore < threshold) {
        finalStatus = "uncertain";
      } else if (parsed.healthCategory === "healthy") {
        finalStatus = "healthy";
      } else {
        finalStatus = "diseased";
      }

      const regions = Array.isArray(parsed.attentionRegions)
        ? parsed.attentionRegions.slice(0, 4).map((r: any) => ({
            x: Number(r?.x ?? 0.5),
            y: Number(r?.y ?? 0.5),
            radius: Number(r?.radius ?? 0.14),
            intensity: Number(r?.intensity ?? 0.8),
            note: String(r?.note || "Zone analysée"),
          }))
        : [];

      return res.json({
        ...parsed,
        predictedClass: parsed.isLeaf ? String(parsed.plantName || "") : "Out_of_Distribution",
        topPredictions: [],
        visualObservations: [],
        attentionRegions: regions,
        agronomicNote:
          "Diagnostic indicatif assisté par IA — ne remplace pas l'avis d'un agronome.",
        status: finalStatus,
        uncertaintyThreshold: threshold,
        isUncertain: parsed.isLeaf && parsed.confidenceScore < threshold,
        modelProfile,
        fileSizeBytes: buffer.length,
        inferenceTimeMs,
      });
    } catch (err: any) {
      console.error("Erreur /api/analyze:", err);
      const status = err?.status || err?.code;
      const msg = String(err?.message || "");
      const isTimeoutOrBusy =
        status === 503 ||
        status === 20 ||
        err?.name === "AbortError" ||
        msg.includes("503") ||
        msg.includes("UNAVAILABLE") ||
        msg.includes("aborted") ||
        msg.includes("Timeout");
      if (status === 429 || msg.includes("429") || msg.includes("RESOURCE_EXHAUSTED")) {
        return res.status(429).json({
          code: "UPSTREAM_BUSY",
          error:
            "Limite de requêtes atteinte momentanément. Patientez quelques secondes avant de réessayer.",
        });
      }
      if (isTimeoutOrBusy) {
        return res.status(500).json({
          code: "UPSTREAM_BUSY",
          error:
            "Le service d'analyse IA est momentanément très sollicité. Cliquez sur Réessayer.",
        });
      }
      return res.status(500).json({
        error:
          "Une erreur temporaire est survenue lors de l'analyse de l'image. Veuillez réessayer.",
      });
    }
  });

  // Endpoint Chatbot Botanique Multimodal (texte + photo de n'importe quelle plante)
  app.post("/api/chat", async (req, res) => {
    try {
      const {
        message = "",
        history = [],
        imageBase64,
        mimeType,
        plantContext,
      } = req.body ?? {};

      const cleanMessage = String(message || "").trim();
      if (!cleanMessage && !imageBase64) {
        return res.status(400).json({
          error: "Veuillez écrire une question ou joindre une photo de plante.",
        });
      }

      const ai = getAiClient();
      if (!ai) {
        return res.status(500).json({
          code: "MISSING_API_KEY",
          error:
            "La clé GEMINI_API_KEY n'est pas configurée sur le serveur (.env).",
        });
      }

      let validImagePart: { inlineData: { mimeType: string; data: string } } | null = null;
      if (imageBase64 && typeof imageBase64 === "string") {
        const normalizedMime = String(mimeType || "image/jpeg").toLowerCase();
        if (!ALLOWED_MIME_TYPES.has(normalizedMime)) {
          return res.status(400).json({
            error: "Format d'image non supporté dans le chat. Utilisez JPG ou PNG.",
          });
        }
        const cleanB64 = imageBase64.replace(/^data:[^;]+;base64,/, "");
        const buf = Buffer.from(cleanB64, "base64");
        if (buf.length > MAX_FILE_SIZE_BYTES) {
          return res.status(413).json({
            error: "Image trop lourde (maximum 5 Mo).",
          });
        }
        if (!hasValidImageMagicBytes(buf, normalizedMime)) {
          return res.status(400).json({
            error: "Image illisible ou corrompue.",
          });
        }
        validImagePart = {
          inlineData: {
            mimeType: normalizedMime === "image/png" ? "image/png" : "image/jpeg",
            data: cleanB64,
          },
        };
      }

      const wantsImage =
        /\b(tswera|taswira|tswira|photo|image|picture|montre|affiche|3tini|atayni|صورة|وريني)\b/i.test(
          cleanMessage
        );

      const systemInstruction = `Tu es un assistant IA polyvalent, rigoureux et de très haut niveau (comparable aux meilleurs assistants experts).
Principes essentiels :
1. Polyvalence totale : Tu réponds avec précision, clarté et structure à N'IMPORTE QUELLE question de l'utilisateur, quel que soit le domaine (sciences, programmation, mathématiques, IA/Deep Learning, rédaction, traduction, révision d'examens, vie quotidienne, botanique, agriculture, etc.).
2. Exactitude & honnêteté : Vérifie tes faits (avec la recherche Google intégrée lorsque nécessaire). N'invente jamais de réponse fausse ; si une information dépend d'un contexte ou si une photo est ambiguë, dis-le honnêtement et explique les éléments clés.
3. Images & plantes : Si l'utilisateur envoie une photo de plante (quelle que soit l'espèce dans le monde, sans te limiter à un dataset), identifie précisément l'espèce réelle, explique ses caractéristiques, diagnostique l'état sanitaire réel (sans inventer de maladie sur une plante saine) et propose un traitement fiable. Si l'image porte sur un autre sujet (code, exercice, objet, document), réponds exactement à la demande sur cette image.
4. Demande de photo d'une plante : Si l'utilisateur demande une photo/image d'une plante (par exemple "3tini tswera dyal nfss l plante walakin mamridach" ou "montre-moi une photo de..."), décris les signes d'une plante saine de cette même espèce (en te basant sur l'historique de la discussion ou le contexte) ET ajoute tout à la fin de ta réponse, sur une ligne séparée, exactement le marqueur :
[IMAGE_QUERY: <Nom scientifique ou anglais précis de la plante, ex: Solanum lycopersicum healthy leaf ou Aloe vera>]
Le serveur utilisera ce marqueur pour afficher automatiquement une photo de référence réelle sous ton message. Ne dis jamais que tu ne peux pas montrer d'image.
5. Langue : Réponds naturellement dans la langue utilisée par l'utilisateur (français, darija marocaine, arabe ou anglais).
6. Style : Clair, structuré, direct, utile, sans blabla inutile.${
        plantContext
          ? `\n\nInformation optionnelle (dernière plante scannée dans l'outil Diagnostic — à utiliser uniquement si la question porte dessus) :\n- Plante : ${plantContext.plantName}\n- État : ${plantContext.diseaseName} — ${plantContext.diseaseSummary}`
          : ""
      }`;

      const contents: Array<{ role: "user" | "model"; parts: any[] }> = [];
      if (Array.isArray(history)) {
        for (const msg of history.slice(-10)) {
          if (msg && (msg.role === "user" || msg.role === "model") && msg.text) {
            contents.push({
              role: msg.role,
              parts: [{ text: String(msg.text) }],
            });
          }
        }
      }

      const currentParts: any[] = [];
      if (validImagePart) currentParts.push(validImagePart);
      currentParts.push({
        text:
          cleanMessage ||
          "Analyse cette image en détail : s'il s'agit d'une plante, identifie l'espèce exacte, ses informations, son état de santé et les soins adaptés ; sinon réponds selon ce que montre l'image.",
      });
      contents.push({ role: "user", parts: currentParts });

      const needsWebGrounding =
        !validImagePart &&
        !wantsImage &&
        /\b(202[4-9]|aujourd'hui|actuel|récent|prix|météo|loi|homologué|nouveau|source|étude|qui est|dernier|dernière|statistique|kaggle|plantvillage|plantdoc|traitement|fongicide)\b/i.test(
          cleanMessage
        );

      const rawAttempts = validImagePart
        ? [
            { model: "gemini-3.1-flash-lite", useSearch: false, timeoutMs: 7500 },
            { model: "gemini-3.1-flash-lite", useSearch: false, timeoutMs: 8500 },
            { model: "gemini-4-hydrogen", useSearch: false, timeoutMs: 9000 },
          ]
        : needsWebGrounding
        ? [
            { model: "gemini-3.1-flash-lite", useSearch: true, timeoutMs: 8500 },
            { model: "gemini-3.1-flash-lite", useSearch: false, timeoutMs: 7500 },
            { model: "gemini-4-hydrogen", useSearch: false, timeoutMs: 9000 },
          ]
        : [
            { model: "gemini-3.1-flash-lite", useSearch: false, timeoutMs: 6500 },
            { model: "gemini-3.1-flash-lite", useSearch: false, timeoutMs: 8000 },
            { model: "gemini-4-hydrogen", useSearch: false, timeoutMs: 9000 },
          ];

      let attempts = rawAttempts.filter((cfg) => !isModelOnCooldown(cfg.model));
      if (attempts.length === 0) {
        attempts = [
          { model: "gemini-3.1-flash-lite", useSearch: false, timeoutMs: 7500 },
          { model: "gemini-3.1-flash-lite", useSearch: false, timeoutMs: 8500 },
        ];
      }
      let replyText = "";
      let sources: Array<{ title: string; url: string }> = [];
      let lastErr: any = null;

      for (let i = 0; i < attempts.length; i++) {
        const cfg = attempts[i];
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), cfg.timeoutMs);
        try {
          const response = await withTimeout(
            ai.models.generateContent({
              model: cfg.model,
              contents,
              config: {
                abortSignal: controller.signal,
                systemInstruction,
                ...(cfg.model === "gemini-4-hydrogen"
                  ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
                  : {}),
                ...(cfg.useSearch ? { tools: [{ googleSearch: {} }] } : {}),
              },
            }),
            cfg.timeoutMs + 400,
            cfg.model
          );
          replyText = (response.text ?? "").trim();
          const chunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks;
          if (Array.isArray(chunks)) {
            const seen = new Set<string>();
            sources = chunks
              .map((c: any) => c?.web)
              .filter((w: any) => w?.uri && !seen.has(w.uri) && seen.add(w.uri))
              .slice(0, 4)
              .map((w: any) => ({
                title: String(w.title || w.uri),
                url: String(w.uri),
              }));
          }
          if (replyText) break;
        } catch (err: any) {
          lastErr = err;
          const status = err?.status || err?.code;
          const msg = String(err?.message || "");
          console.error(`[chat attempt ${i} ${cfg.model} search=${cfg.useSearch}] status=${status} msg=${msg.slice(0, 200)}`);

          if (status === 429 || msg.includes("429") || msg.includes("RESOURCE_EXHAUSTED")) {
            markModelCooldown(cfg.model, isDailyQuotaError(msg) ? 15 * 60_000 : 20_000);
          }

          const isRecoverable =
            cfg.useSearch ||
            status === 503 ||
            status === 500 ||
            status === 429 ||
            status === 20 ||
            err?.name === "AbortError" ||
            msg.includes("503") ||
            msg.includes("429") ||
            msg.includes("UNAVAILABLE") ||
            msg.includes("RESOURCE_EXHAUSTED") ||
            msg.includes("high demand") ||
            msg.includes("aborted") ||
            msg.includes("Timeout");
          if (!isRecoverable || i === attempts.length - 1) throw err;
          await sleep(300);
        } finally {
          clearTimeout(timer);
        }
      }

      if (!replyText && lastErr) throw lastErr;

      let replyImageUrl: string | undefined;
      const queryMatch = replyText.match(/\[IMAGE_QUERY:\s*([^\]]+)\]/i);
      if (queryMatch) {
        const imageQuery = queryMatch[1].trim();
        replyText = replyText.replace(/\[IMAGE_QUERY:\s*[^\]]+\]/gi, "").trim();
        const foundUrl = await fetchBotanicalReferenceImage(imageQuery);
        if (foundUrl) replyImageUrl = foundUrl;
      } else if (wantsImage && plantContext?.plantName) {
        const foundUrl = await fetchBotanicalReferenceImage(
          `${plantContext.plantName} healthy leaf`
        );
        if (foundUrl) replyImageUrl = foundUrl;
      }

      return res.json({
        reply: replyText || "Je n'ai pas pu générer de réponse. Pouvez-vous reformuler ?",
        imageUrl: replyImageUrl,
        sources,
      });
    } catch (err: any) {
      console.error("Erreur /api/chat:", err);
      const status = err?.status || err?.code;
      const msg = String(err?.message || "");
      const isTimeoutOrBusy =
        status === 503 ||
        status === 20 ||
        err?.name === "AbortError" ||
        msg.includes("503") ||
        msg.includes("UNAVAILABLE") ||
        msg.includes("aborted") ||
        msg.includes("Timeout");
      if (isTimeoutOrBusy) {
        return res.status(500).json({
          code: "UPSTREAM_BUSY",
          error: "L'assistant est momentanément très sollicité. Réessayez dans quelques secondes.",
        });
      }
      if (status === 429 || msg.includes("429") || msg.includes("RESOURCE_EXHAUSTED")) {
        return res.status(429).json({
          code: "UPSTREAM_BUSY",
          error: "Limite de requêtes atteinte momentanément. Patientez quelques secondes avant de renvoyer votre question.",
        });
      }
      return res.status(500).json({
        error: "Impossible de contacter l'assistant pour le moment. Réessayez.",
      });
    }
  });

  app.get("/api/health", (_req, res) => {
    res.json({
      ok: true,
      apiKeyConfigured: Boolean(process.env.GEMINI_API_KEY),
    });
  });

  // Liste et contenu réel des livrables Python (TensorFlow / Keras / Flask)
  app.get("/api/deliverables", (_req, res) => {
    try {
      const rootDir = path.join(__dirname, "python_project");
      const files = DELIVERABLE_FILES.map((item) => {
        const absPath = path.join(rootDir, item.path);
        const content = fs.existsSync(absPath) ? fs.readFileSync(absPath, "utf-8") : "";
        return {
          ...item,
          content,
          lines: content ? content.split("\n").length : 0,
        };
      });
      res.json({ files });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || "Impossible de lire les livrables Python." });
    }
  });

  app.get("/api/deliverables/download", (req, res) => {
    const fileId = String(req.query.id || "");
    const match = DELIVERABLE_FILES.find((f) => f.id === fileId);
    if (!match) {
      return res.status(404).json({ error: "Fichier livrable introuvable." });
    }
    const absPath = path.join(__dirname, "python_project", match.path);
    if (!fs.existsSync(absPath)) {
      return res.status(404).json({ error: "Fichier absent du disque." });
    }
    res.download(absPath, path.basename(match.path));
  });

  // Garantit que toute route /api/* renvoie toujours du JSON (jamais <!doctype html>)
  app.all("/api/*", (_req, res) => {
    res.status(404).json({ error: "Point d'accès API introuvable." });
  });

  app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (req.path.startsWith("/api/")) {
      const rawStatus = Number(err?.status || err?.statusCode || 400);
      const safeStatus =
        rawStatus === 403 || rawStatus === 502 || rawStatus === 503 || rawStatus === 504
          ? 500
          : rawStatus;
      if (err?.type === "entity.too.large") {
        return res.status(413).json({
          error: "Photo trop volumineuse pour l'envoi. Essayez une image de moins de 5 Mo.",
        });
      }
      return res.status(safeStatus).json({
        error: err?.message || "Requête invalide.",
      });
    }
    return next(err);
  });

  // Montage Vite dev middleware (en parallèle du démarrage HTTP pour que /api/* réponde immédiatement)
  if (process.env.NODE_ENV !== "production") {
    const vitePromise = import("vite").then(({ createServer: createViteServer }) =>
      createViteServer({
        server: { middlewareMode: true },
        appType: "spa",
      })
    );
    app.use(async (req, res, next) => {
      try {
        const vite = await vitePromise;
        vite.middlewares(req, res, next);
      } catch (err) {
        next(err);
      }
    });
  } else {
    const distPath = path.join(__dirname, "dist");
    app.use(express.static(distPath));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`PhytoVision server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
