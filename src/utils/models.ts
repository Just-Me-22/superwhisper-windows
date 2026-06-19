/**
 * Superwhisper model discovery utilities
 *
 * The app does not expose a public model catalog, but the recordings database
 * contains every voice/language model the user has actually used. We query it
 * for distinct model IDs and merge those with a conservative set of defaults
 * so the mode-creation form stays current without hard-coding the full catalog.
 */

import { spawn } from "child_process";
import * as fs from "fs";
import * as path from "path";
import * as os from "os";
import { Icon } from "@raycast/api";
import { getDatabaseFile } from "./paths";
import { fileExists } from "./file-operations";
import { getSqlite3Path } from "./recordings";
import {
  VOICE_MODEL_IDS,
  LANGUAGE_MODEL_IDS,
  VOICE_MODEL_DISPLAY_NAMES,
  LANGUAGE_MODEL_DISPLAY_NAMES,
} from "./constants";

export interface ModelInfo {
  key: string;
  name: string;
}

/**
 * Voice models known NOT to support realtime transcription in Superwhisper.
 * These are primarily local Whisper models that run on CPU/GPU after recording.
 * Selecting one of these will disable the realtime-output checkbox.
 */
export const NON_REALTIME_VOICE_MODELS = new Set([
  // Local OpenAI Whisper models
  "tiny",
  "tiny.en",
  "base",
  "base.en",
  "small",
  "small.en",
  "medium",
  "medium.en",
  "medium-distil",
  "large",
  "large-distil",
  "large-v3",
  "large-v3-turbo",
  // Local NVIDIA models (non-realtime variants)
  "nvidia_parakeet-v2_476MB",
  "nvidia_parakeet-v3_494MB",
]);

/**
 * Check whether a given voice model supports realtime output.
 * Custom model IDs are assumed to support realtime unless explicitly listed above.
 */
export function supportsRealtime(voiceModelID: string | undefined): boolean {
  if (!voiceModelID) return true;
  return !NON_REALTIME_VOICE_MODELS.has(voiceModelID);
}

/**
 * Get a human-readable display name for a voice or language model.
 * Falls back to the raw model ID if no display name is known.
 */
export function getModelDisplayName(modelId: string, kind: "voice" | "language"): string {
  if (kind === "voice") {
    return VOICE_MODEL_DISPLAY_NAMES[modelId] || modelId;
  }
  return LANGUAGE_MODEL_DISPLAY_NAMES[modelId] || modelId || "(none)";
}

/**
 * Verify that a bundled provider SVG icon exists somewhere on disk.
 * Returns the brand slug if found, or null.
 */
function iconExists(brand: string): boolean {
  const candidates: string[] = [];

  try {
    if (process.cwd()) candidates.push(path.resolve(process.cwd(), "assets", "icons", "models", `${brand}.svg`));
  } catch {
    /* ignore */
  }

  try {
    let dir = __dirname;
    for (let i = 0; i < 5 && dir; i++) {
      candidates.push(path.join(dir, "assets", "icons", "models", `${brand}.svg`));
      const parent = path.dirname(dir);
      if (parent === dir) break;
      dir = parent;
    }
  } catch {
    /* ignore */
  }

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return true;
  }
  return false;
}

/**
 * Pick an icon for a model.
 * Uses bundled provider SVGs where available, falling back to a cloud/local icon.
 */
export function getModelIcon(modelId: string): Icon | string {
  if (!modelId) return Icon.QuestionMark;

  const lower = modelId.toLowerCase();

  // Map model IDs to provider SVG files
  let brand: string | null = null;
  if (lower.includes("nvidia")) brand = "nvidia";
  else if (lower.includes("scribe")) brand = "elevenlabs";
  else if (lower.includes("deepgram")) brand = "deepgram";
  else if (lower.includes("claude")) brand = "anthropic";
  else if (lower.includes("gpt") || lower.includes("openai")) brand = "openai";
  else if (lower.includes("gemini")) brand = "google";
  else if (lower.includes("grok")) brand = "xai";
  else if (lower.includes("llama")) brand = "meta";
  else if (lower.includes("mistral")) brand = "mistral";
  else if (lower.includes("phi")) brand = "microsoft";
  else if (lower.includes("qwen")) brand = "alibaba";
  else if (lower.includes("deepseek")) brand = "deepseek";

  if (brand && iconExists(brand)) {
    // Return path relative to the extension's assets/ directory; Raycast resolves
    // Image.ImageLike sources relative to assets/.
    return `icons/models/${brand}.svg`;
  }

  // Local Whisper / NVIDIA / Llama / Mistral / Phi / bundled models
  const localPrefixes = [
    "tiny",
    "base",
    "small",
    "medium",
    "large",
    "nvidia_",
    "llama-",
    "mistral-",
    "phi-",
    "sl-1",
    "s1-mini",
  ];
  if (localPrefixes.some((p) => lower.startsWith(p))) {
    return Icon.Desktop;
  }

  // Ollama-style local UUIDs
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(modelId)) {
    return Icon.Desktop;
  }

  // Everything else is treated as a cloud/API model
  return Icon.Cloud;
}

/**
 * Copy the database (and WAL/SHM sidecars) to a temp file to avoid app locks.
 * Mirrors the helper in recordings.ts.
 */
function copyDatabaseToTemp(dbPath: string): string {
  const tempDir = os.tmpdir();
  const tempDb = path.join(tempDir, `sw_models_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.sqlite`);
  fs.copyFileSync(dbPath, tempDb);
  const wal = `${dbPath}-wal`;
  const shm = `${dbPath}-shm`;
  if (fs.existsSync(wal)) fs.copyFileSync(wal, `${tempDb}-wal`);
  if (fs.existsSync(shm)) fs.copyFileSync(shm, `${tempDb}-shm`);
  return tempDb;
}

/**
 * Execute a SQL query and return raw stdout.
 */
function execSqlite(sqlitePath: string, dbPath: string, query: string, timeoutMs = 10000): Promise<string> {
  return new Promise((resolve, reject) => {
    const proc = spawn(sqlitePath, ["-json", dbPath, query], {
      stdio: ["pipe", "pipe", "pipe"],
    });

    let stdout = "";
    let stderr = "";
    let settled = false;

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      try {
        proc.kill();
      } catch {
        // ignore
      }
      reject(new Error("sqlite3 query timed out"));
    }, timeoutMs);

    proc.stdout?.on("data", (data) => {
      stdout += data.toString();
    });

    proc.stderr?.on("data", (data) => {
      stderr += data.toString();
    });

    proc.on("close", (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (code === 0) {
        resolve(stdout);
        return;
      }
      reject(new Error(stderr.trim() || `sqlite3 exited with code ${code ?? "unknown"}`));
    });

    proc.on("error", (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(err instanceof Error ? err : new Error("Failed to start sqlite3"));
    });
  });
}

/**
 * Query distinct voice models from the database.
 * Returns an array of { key, name } sorted by name.
 */
async function queryVoiceModelsFromDb(): Promise<ModelInfo[]> {
  const dbPath = getDatabaseFile();
  if (!dbPath || !fileExists(dbPath)) return [];
  const sqlitePath = getSqlite3Path();
  if (!sqlitePath) return [];

  const tempDb = copyDatabaseToTemp(dbPath);
  try {
    const raw = await execSqlite(
      sqlitePath,
      tempDb,
      "SELECT DISTINCT model_key AS key, model_name AS name FROM recording WHERE model_key IS NOT NULL AND model_key != '' ORDER BY model_name;",
    );
    const parsed = JSON.parse(raw.trim() || "[]") as Array<{ key: string; name: string }>;
    return parsed.map((m) => ({ key: m.key, name: m.name || m.key }));
  } catch {
    return [];
  } finally {
    try {
      if (fs.existsSync(tempDb)) fs.unlinkSync(tempDb);
      if (fs.existsSync(`${tempDb}-wal`)) fs.unlinkSync(`${tempDb}-wal`);
      if (fs.existsSync(`${tempDb}-shm`)) fs.unlinkSync(`${tempDb}-shm`);
    } catch {
      // ignore cleanup errors
    }
  }
}

/**
 * Query distinct language models from the database.
 * Returns an array of { key, name } sorted by name.
 */
async function queryLanguageModelsFromDb(): Promise<ModelInfo[]> {
  const dbPath = getDatabaseFile();
  if (!dbPath || !fileExists(dbPath)) return [];
  const sqlitePath = getSqlite3Path();
  if (!sqlitePath) return [];

  const tempDb = copyDatabaseToTemp(dbPath);
  try {
    const raw = await execSqlite(
      sqlitePath,
      tempDb,
      "SELECT DISTINCT language_model_key AS key, language_model_name AS name FROM recording WHERE language_model_key IS NOT NULL AND language_model_key != '' ORDER BY language_model_name;",
    );
    const parsed = JSON.parse(raw.trim() || "[]") as Array<{ key: string; name: string }>;
    return parsed.map((m) => ({ key: m.key, name: m.name || m.key }));
  } catch {
    return [];
  } finally {
    try {
      if (fs.existsSync(tempDb)) fs.unlinkSync(tempDb);
      if (fs.existsSync(`${tempDb}-wal`)) fs.unlinkSync(`${tempDb}-wal`);
      if (fs.existsSync(`${tempDb}-shm`)) fs.unlinkSync(`${tempDb}-shm`);
    } catch {
      // ignore cleanup errors
    }
  }
}

/**
 * Merge database-discovered models with hardcoded defaults, removing duplicates.
 */
function mergeModels(discovered: ModelInfo[], defaults: string[]): ModelInfo[] {
  const seen = new Set<string>();
  const result: ModelInfo[] = [];

  for (const m of discovered) {
    if (!m.key || seen.has(m.key)) continue;
    seen.add(m.key);
    result.push(m);
  }

  for (const key of defaults) {
    if (!key || seen.has(key)) continue;
    seen.add(key);
    result.push({ key, name: key });
  }

  return result.sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Get all known voice models for the mode form.
 */
export async function getVoiceModels(): Promise<ModelInfo[]> {
  const discovered = await queryVoiceModelsFromDb();
  return mergeModels(discovered, VOICE_MODEL_IDS);
}

/**
 * Get all known language models for the mode form.
 */
export async function getLanguageModels(): Promise<ModelInfo[]> {
  const discovered = await queryLanguageModelsFromDb();
  return mergeModels(
    discovered,
    LANGUAGE_MODEL_IDS.filter((k) => k !== ""),
  );
}
