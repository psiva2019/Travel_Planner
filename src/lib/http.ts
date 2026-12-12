/**
 * Safely reads a Fetch Response body as JSON without throwing on empty or non-JSON payloads
 * (e.g. gateway 502/504 timeouts).
 */
export async function safeReadJson<T = Record<string, unknown>>(
  res: Response
): Promise<T | null> {
  try {
    const text = await res.text();
    if (!text.trim()) return null;
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

/**
 * Fetch wrapper with AbortController timeout that normalizes DOMException
 * (whose `.message` is getter-only) into a standard Error so Next.js dev
 * error logging never throws `Cannot set property message`.
 */
export async function fetchWithTimeout(
  url: string,
  init: RequestInit = {},
  timeoutMs = 8000
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      throw new Error(`Request timed out after ${timeoutMs}ms (${url.split("?")[0]})`);
    }
    if (err instanceof Error) {
      throw new Error(err.message);
    }
    throw new Error("Network request failed");
  } finally {
    clearTimeout(timer);
  }
}
