export const CHUNK_RELOAD_STORAGE_KEY = "feedwise:chunk-reload-at";
export const CHUNK_RELOAD_COOLDOWN_MS = 15_000;

const CHUNK_ERROR_PATTERNS = [
  /ChunkLoadError/i,
  /Loading chunk [\w-]+ failed/i,
  /Loading CSS chunk [\w-]+ failed/i,
  /Failed to fetch dynamically imported module/i,
  /Importing a module script failed/i,
  /error loading dynamically imported module/i,
  /Failed to load (?:script|stylesheet).*\/_next\/static\//i,
];

function extractErrorText(error: unknown): string {
  if (!error) return "";
  if (typeof error === "string") return error;
  if (error instanceof Error) {
    return `${error.name} ${error.message}`;
  }
  if (typeof error === "object") {
    const record = error as { name?: unknown; message?: unknown };
    const name = typeof record.name === "string" ? record.name : "";
    const message = typeof record.message === "string" ? record.message : "";
    return `${name} ${message}`.trim();
  }
  return "";
}

/**
 * Detects stale-deployment asset errors (missing JS/CSS chunks or failed dynamic imports)
 * that typically occur right after a container/build hash rollover.
 */
export function isChunkLoadError(error: unknown): boolean {
  const text = extractErrorText(error);
  if (!text) return false;
  return CHUNK_ERROR_PATTERNS.some((pattern) => pattern.test(text));
}

export interface ChunkReloadDeps {
  now?: () => number;
  storage?: Pick<Storage, "getItem" | "setItem"> | null;
  reload?: () => void;
}

/**
 * Reloads the page at most once per cooldown window when a stale-chunk error is hit.
 * Returns true if a reload was triggered, false if suppressed or unavailable.
 */
export function tryAutoReloadOnChunkError(error: unknown, deps: ChunkReloadDeps = {}): boolean {
  if (!isChunkLoadError(error)) return false;

  const now = deps.now ? deps.now() : Date.now();
  let storage: Pick<Storage, "getItem" | "setItem"> | null = null;
  if ("storage" in deps) {
    storage = deps.storage ?? null;
  } else if (typeof window !== "undefined") {
    try {
      storage = window.sessionStorage;
    } catch {
      storage = null;
    }
  }

  if (storage) {
    try {
      const raw = storage.getItem(CHUNK_RELOAD_STORAGE_KEY);
      const lastReloadAt = raw ? Number(raw) : Number.NaN;
      if (Number.isFinite(lastReloadAt) && now - lastReloadAt < CHUNK_RELOAD_COOLDOWN_MS) {
        return false;
      }
      storage.setItem(CHUNK_RELOAD_STORAGE_KEY, String(now));
    } catch {
      // Storage may be blocked in strict privacy modes; avoid reload loops when we can't persist state.
      return false;
    }
  } else {
    return false;
  }

  if (deps.reload) {
    deps.reload();
    return true;
  }
  if (typeof window !== "undefined" && typeof window.location?.reload === "function") {
    window.location.reload();
    return true;
  }
  return false;
}
