import { initializeApp } from "firebase/app";
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  type User,
} from "firebase/auth";
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getFirestore,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from "firebase/firestore";
import firebaseConfig from "../firebase-applet-config.json";
import type { AnalysisResult } from "./types";

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: "select_account" });

export enum OperationType {
  CREATE = "create",
  UPDATE = "update",
  DELETE = "delete",
  LIST = "list",
  GET = "get",
  WRITE = "write",
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error("Firestore Error: ", JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, "test", "connection"));
  } catch (error) {
    if (
      error instanceof Error &&
      error.message.includes("the client is offline")
    ) {
      console.error("Please check your Firebase configuration.");
    }
  }
}
void testConnection();

function clampStr(val: unknown, maxLen: number, fallback = ""): string {
  const str = typeof val === "string" ? val : String(val ?? fallback);
  return str.slice(0, maxLen);
}

function clampNum(val: unknown, min = 0, max = 1): number {
  const num = Number(val);
  if (!Number.isFinite(num)) return min;
  return Math.min(max, Math.max(min, num));
}

const inFlightProfileSync = new Map<string, Promise<void>>();
const syncedProfileUids = new Set<string>();

export async function ensureUserProfile(user: User): Promise<void> {
  if (syncedProfileUids.has(user.uid)) return;

  const existingPromise = inFlightProfileSync.get(user.uid);
  if (existingPromise) return existingPromise;

  const syncTask = (async () => {
    const path = `users/${user.uid}`;
    const ref = doc(db, "users", user.uid);
    const displayName = clampStr(
      user.displayName || user.email?.split("@")[0] || "Utilisateur",
      120
    );
    const email = clampStr(user.email || "", 200);

    try {
      const snap = await getDoc(ref);
      if (!snap.exists()) {
        await setDoc(ref, {
          uid: user.uid,
          displayName,
          email,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        await updateDoc(ref, {
          displayName,
          email,
          updatedAt: serverTimestamp(),
        });
      }
      syncedProfileUids.add(user.uid);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    } finally {
      inFlightProfileSync.delete(user.uid);
    }
  })();

  inFlightProfileSync.set(user.uid, syncTask);
  return syncTask;
}

export async function signInWithGoogle(): Promise<User> {
  const cred = await signInWithPopup(auth, googleProvider);
  void ensureUserProfile(cred.user).catch((err) => {
    console.error("Deferred profile sync error:", err);
  });
  return cred.user;
}

export async function signOutUser(): Promise<void> {
  if (auth.currentUser) {
    syncedProfileUids.delete(auth.currentUser.uid);
  }
  await signOut(auth);
}

export interface SavedScanDoc {
  id: string;
  uid: string;
  fileName: string;
  thumbnailDataUrl: string;
  isLeaf: boolean;
  status: "healthy" | "diseased" | "uncertain" | "off_topic";
  plantName: string;
  plantInfo: string;
  diseaseName: string;
  diseaseSummary: string;
  confidenceScore: number;
  focusOnLeafRatio: number;
  careAdvice: string[];
  agronomicNote: string;
  createdAtMs: number;
}

export interface SavedChatDoc {
  id: string;
  uid: string;
  role: "user" | "model";
  text: string;
  thumbnailDataUrl?: string;
  sources?: Array<{ title: string; url: string }>;
  createdAtMs: number;
}

export async function saveScanHistory(
  uid: string,
  fileName: string,
  thumbnailDataUrl: string,
  result: AnalysisResult
): Promise<string> {
  if (auth.currentUser && auth.currentUser.uid === uid) {
    await ensureUserProfile(auth.currentUser);
  }

  const scanId = `scan_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const path = `users/${uid}/scans/${scanId}`;

  const safeAdvice = Array.isArray(result.careAdvice)
    ? result.careAdvice.slice(0, 6).map((s) => clampStr(s, 500))
    : [];

  const safeStatus = (["healthy", "diseased", "uncertain", "off_topic"] as const).includes(
    result.status
  )
    ? result.status
    : "uncertain";

  const payload = {
    uid,
    fileName: clampStr(fileName || "plante.jpg", 160),
    thumbnailDataUrl: clampStr(thumbnailDataUrl || "", 150000),
    isLeaf: Boolean(result.isLeaf),
    status: safeStatus,
    plantName: clampStr(result.plantName || "Non identifiée", 160),
    plantInfo: clampStr(result.plantInfo || "", 1200),
    diseaseName: clampStr(result.diseaseName || "Non applicable", 160),
    diseaseSummary: clampStr(result.diseaseSummary || result.offTopicReason || "", 1200),
    confidenceScore: clampNum(result.confidenceScore, 0, 1),
    focusOnLeafRatio: clampNum(result.focusOnLeafRatio, 0, 1),
    careAdvice: safeAdvice,
    agronomicNote: clampStr(
      result.agronomicNote || "Aide à l'identification par IA.",
      500
    ),
    createdAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, "users", uid, "scans", scanId), payload);
    return scanId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteScanHistory(uid: string, scanId: string): Promise<void> {
  const path = `users/${uid}/scans/${scanId}`;
  try {
    await deleteDoc(doc(db, "users", uid, "scans", scanId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeScanHistory(
  uid: string,
  onData: (items: SavedScanDoc[]) => void
): Unsubscribe {
  const path = `users/${uid}/scans`;
  const q = query(
    collection(db, "users", uid, "scans"),
    where("uid", "==", uid),
    limit(50)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const items: SavedScanDoc[] = snapshot.docs.map((d) => {
        const data = d.data();
        const ts = data.createdAt?.toMillis?.() ?? Date.now();
        return {
          id: d.id,
          uid: String(data.uid || uid),
          fileName: String(data.fileName || "plante.jpg"),
          thumbnailDataUrl: String(data.thumbnailDataUrl || ""),
          isLeaf: Boolean(data.isLeaf),
          status: data.status || "uncertain",
          plantName: String(data.plantName || ""),
          plantInfo: String(data.plantInfo || ""),
          diseaseName: String(data.diseaseName || ""),
          diseaseSummary: String(data.diseaseSummary || ""),
          confidenceScore: Number(data.confidenceScore ?? 0),
          focusOnLeafRatio: Number(data.focusOnLeafRatio ?? 0),
          careAdvice: Array.isArray(data.careAdvice) ? data.careAdvice.map(String) : [],
          agronomicNote: String(data.agronomicNote || ""),
          createdAtMs: ts,
        };
      });
      items.sort((a, b) => b.createdAtMs - a.createdAtMs);
      onData(items);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function saveChatMessage(
  uid: string,
  role: "user" | "model",
  text: string,
  thumbnailDataUrl?: string,
  sources?: Array<{ title: string; url: string }>
): Promise<string> {
  if (auth.currentUser && auth.currentUser.uid === uid) {
    await ensureUserProfile(auth.currentUser);
  }

  const messageId = `msg_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const path = `users/${uid}/chats/${messageId}`;

  const payload: Record<string, unknown> = {
    uid,
    role,
    text: clampStr(text, 15000),
    createdAt: serverTimestamp(),
  };

  if (thumbnailDataUrl) {
    payload.thumbnailDataUrl = clampStr(thumbnailDataUrl, 150000);
  }
  if (Array.isArray(sources) && sources.length > 0) {
    payload.sources = sources.slice(0, 6).map((s) => ({
      title: clampStr(s.title, 300),
      url: clampStr(s.url, 1000),
    }));
  }

  try {
    await setDoc(doc(db, "users", uid, "chats", messageId), payload);
    return messageId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteChatMessage(uid: string, messageId: string): Promise<void> {
  const path = `users/${uid}/chats/${messageId}`;
  try {
    await deleteDoc(doc(db, "users", uid, "chats", messageId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function clearChatHistory(uid: string, messageIds: string[]): Promise<void> {
  if (messageIds.length === 0) return;
  const path = `users/${uid}/chats`;
  try {
    const batch = writeBatch(db);
    for (const id of messageIds.slice(0, 200)) {
      batch.delete(doc(db, "users", uid, "chats", id));
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeChatHistory(
  uid: string,
  onData: (items: SavedChatDoc[]) => void
): Unsubscribe {
  const path = `users/${uid}/chats`;
  const q = query(
    collection(db, "users", uid, "chats"),
    where("uid", "==", uid),
    limit(100)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const items: SavedChatDoc[] = snapshot.docs.map((d) => {
        const data = d.data();
        const ts = data.createdAt?.toMillis?.() ?? Date.now();
        return {
          id: d.id,
          uid: String(data.uid || uid),
          role: data.role === "user" ? "user" : "model",
          text: String(data.text || ""),
          thumbnailDataUrl: data.thumbnailDataUrl
            ? String(data.thumbnailDataUrl)
            : undefined,
          sources: Array.isArray(data.sources) ? data.sources : undefined,
          createdAtMs: ts,
        };
      });
      items.sort((a, b) => a.createdAtMs - b.createdAtMs);
      onData(items);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}
