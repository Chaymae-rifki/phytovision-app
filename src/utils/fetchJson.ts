export interface SafeJsonResult<T = any> {
  ok: boolean;
  status: number;
  data: T | null;
  errorMessage: string | null;
  errorCode?: string | null;
  isGatewayHtml: boolean;
}

export async function warmupServer(): Promise<boolean> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch("/api/health", {
      method: "GET",
      credentials: "same-origin",
      signal: controller.signal,
    });
    if (!res.ok) return false;
    const text = await res.text();
    return text.trim().startsWith("{");
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

async function waitForServerReady(maxWaitMs = 5_000): Promise<boolean> {
  const started = Date.now();
  while (Date.now() - started < maxWaitMs) {
    if (await warmupServer()) return true;
    await new Promise((r) => setTimeout(r, 600));
  }
  return false;
}

export async function safeParseJsonResponse<T = any>(
  response: Response
): Promise<SafeJsonResult<T>> {
  const rawText = await response.text();
  const trimmed = rawText.trim();

  if (!trimmed) {
    return {
      ok: false,
      status: response.status || 503,
      data: null,
      errorMessage: `Réponse vide du serveur (HTTP ${response.status || 503}).`,
      errorCode: "EMPTY_RESPONSE",
      isGatewayHtml: false,
    };
  }

  const looksLikeHtml =
    trimmed.startsWith("<") ||
    /^<!doctype/i.test(trimmed) ||
    /^<html/i.test(trimmed);

  if (looksLikeHtml) {
    const status = response.status || 503;
    const isAuthRedirect =
      status === 401 ||
      status === 403 ||
      /accounts\.google\.com|ServiceLogin|Sign in/i.test(trimmed);

    if (isAuthRedirect) {
      return {
        ok: false,
        status,
        data: null,
        errorMessage: `Session expirée ou bloquée (HTTP ${status}). Actualisez la page (F5) pour continuer.`,
        errorCode: "SESSION_EXPIRED",
        isGatewayHtml: false,
      };
    }

    const titleMatch = trimmed.match(/<title[^>]*>([^<]+)<\/title>/i);
    const htmlTitle = titleMatch ? titleMatch[1].trim().slice(0, 80) : "";
    const detail = htmlTitle ? `HTTP ${status} — ${htmlTitle}` : `HTTP ${status}`;

    return {
      ok: false,
      status,
      data: null,
      errorMessage: `Le serveur est momentanément indisponible (${detail}).`,
      errorCode: "GATEWAY_HTML",
      isGatewayHtml: true,
    };
  }

  try {
    const parsed = JSON.parse(trimmed) as T & { error?: string; code?: string };
    return {
      ok: response.ok,
      status: response.status,
      data: parsed,
      errorMessage: response.ok
        ? null
        : parsed?.error || `Erreur serveur (HTTP ${response.status}).`,
      errorCode: parsed?.code ?? null,
      isGatewayHtml: false,
    };
  } catch {
    return {
      ok: false,
      status: response.status || 502,
      data: null,
      errorMessage: `Réponse inattendue du serveur (HTTP ${response.status || 502}).`,
      errorCode: "INVALID_JSON",
      isGatewayHtml: true,
    };
  }
}

export async function postJsonWithRetry<T = any>(
  url: string,
  payload: unknown,
  options?: { retries?: number; timeoutMs?: number }
): Promise<SafeJsonResult<T>> {
  const retries = options?.retries ?? 4;
  const timeoutMs = options?.timeoutMs ?? 30_000;

  let lastResult: SafeJsonResult<T> = {
    ok: false,
    status: 503,
    data: null,
    errorMessage: "Impossible de joindre le serveur.",
    errorCode: null,
    isGatewayHtml: false,
  };

  for (let attempt = 0; attempt <= retries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
      clearTimeout(timer);

      const parsed = await safeParseJsonResponse<T>(response);
      lastResult = parsed;

      if (parsed.ok) {
        return parsed;
      }

      if (
        parsed.errorCode === "MISSING_API_KEY" ||
        parsed.errorCode === "SESSION_EXPIRED"
      ) {
        return parsed;
      }

      const canRetry =
        attempt < retries &&
        (parsed.isGatewayHtml ||
          parsed.status === 502 ||
          parsed.status === 503 ||
          parsed.status === 504);

      if (!canRetry) {
        return parsed;
      }

      if (parsed.isGatewayHtml) {
        await waitForServerReady(2500);
      } else {
        await new Promise((r) => setTimeout(r, 500));
      }
    } catch (err: any) {
      clearTimeout(timer);
      const isTimeout = err?.name === "AbortError";
      lastResult = {
        ok: false,
        status: isTimeout ? 504 : 503,
        data: null,
        errorMessage: isTimeout
          ? "La requête a pris trop de temps (timeout)."
          : "Problème de connexion temporaire avec le serveur.",
        errorCode: isTimeout ? "TIMEOUT" : "NETWORK_ERROR",
        isGatewayHtml: false,
      };
      if (attempt < retries) {
        await waitForServerReady(2500);
      }
    }
  }

  return lastResult;
}
