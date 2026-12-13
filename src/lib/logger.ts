/**
 * Lightweight scoped logger with step timing.
 *
 * Usage:
 *   const log = createLogger("ai-provider");
 *   const done = log.step("call model", { model: "deepseek-chat" });
 *   ...
 *   done({ status: 200 });
 *
 * Output is prefixed with the scope so logs can be grepped, e.g. `[ai-provider]`.
 */

type LogLevel = "info" | "warn" | "error";

export interface ScopedLogger {
  info: (message: string, meta?: Record<string, unknown>) => void;
  warn: (message: string, meta?: Record<string, unknown>) => void;
  error: (message: string, meta?: Record<string, unknown>) => void;
  /** Logs "<step> started" and returns a finisher that logs duration + outcome. */
  step: (
    name: string,
    meta?: Record<string, unknown>
  ) => (result?: Record<string, unknown>) => void;
  /** Wraps an async operation, logging start/success/failure with duration. */
  time: <T>(
    name: string,
    fn: () => Promise<T>,
    meta?: Record<string, unknown>
  ) => Promise<T>;
}

function formatMeta(meta?: Record<string, unknown>): string {
  if (!meta) return "";
  const parts: string[] = [];
  for (const [key, value] of Object.entries(meta)) {
    if (value === undefined) continue;
    let rendered: string;
    if (typeof value === "string") {
      rendered = value.length > 120 ? `${value.slice(0, 117)}...` : value;
    } else if (typeof value === "object" && value !== null) {
      try {
        const json = JSON.stringify(value);
        rendered = json.length > 160 ? `${json.slice(0, 157)}...` : json;
      } catch {
        rendered = "[unserializable]";
      }
    } else {
      rendered = String(value);
    }
    parts.push(`${key}=${rendered}`);
  }
  return parts.length > 0 ? ` ${parts.join(" ")}` : "";
}

function emit(
  level: LogLevel,
  scope: string,
  message: string,
  meta?: Record<string, unknown>
) {
  const line = `[${scope}] ${message}${formatMeta(meta)}`;
  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.info(line);
}

export function createLogger(scope: string): ScopedLogger {
  return {
    info: (message, meta) => emit("info", scope, message, meta),
    warn: (message, meta) => emit("warn", scope, message, meta),
    error: (message, meta) => emit("error", scope, message, meta),

    step(name, meta) {
      const startedAt = Date.now();
      emit("info", scope, `${name} started`, meta);
      return (result) => {
        emit("info", scope, `${name} done`, {
          ...result,
          ms: Date.now() - startedAt,
        });
      };
    },

    async time(name, fn, meta) {
      const startedAt = Date.now();
      emit("info", scope, `${name} started`, meta);
      try {
        const value = await fn();
        emit("info", scope, `${name} done`, { ms: Date.now() - startedAt });
        return value;
      } catch (err) {
        emit("error", scope, `${name} failed`, {
          ms: Date.now() - startedAt,
          error: err instanceof Error ? err.message : String(err),
        });
        throw err;
      }
    },
  };
}
