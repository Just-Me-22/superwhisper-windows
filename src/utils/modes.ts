/**
 * Superwhisper mode management utilities
 * Modes are stored as individual JSON files in <dataDir>\modes\<key>.json
 * The ordered list of mode keys lives in <dataDir>\settings\settings.json (modeKeys)
 * Built-in modes (voice-to-text, message, super) have no JSON file on disk
 */

import * as fs from "fs";
import * as path from "path";
import { getModesDir, getSettingsFile, getModeFilePath } from "./paths";
import { readJsonFile, writeJsonFileFast, fileExists, ensureDirectoryExists, touchFile } from "./file-operations";
import { BUILTIN_MODE_NAMES } from "./constants";
import { titleCaseKey } from "./formatters";
import { bumpModesVersion } from "./modes-bus";

/**
 * A Superwhisper mode definition (file-backed or built-in)
 * Fields mirror the on-disk JSON; all optional fields are preserved on save
 */
export interface Mode {
  key: string;
  name: string;
  description?: string;
  type?: string;
  iconName?: string;
  voiceModelID?: string;
  language?: string;
  translateToEnglish?: boolean;
  literalPunctuation?: boolean;
  realtimeOutput?: boolean;
  languageModelEnabled?: boolean;
  languageModelID?: string;
  prompt?: string;
  promptExamples?: unknown[];
  contextTemplate?: string;
  useSystemAudio?: boolean;
  diarize?: boolean;
  adjustOutputVolume?: boolean;
  contextFromSelection?: boolean;
  contextFromClipboard?: boolean;
  contextFromActiveApplication?: boolean;
  activationApps?: unknown[];
  activationSites?: unknown[];
  pauseMediaPlayback?: boolean;
  playbackBehavior?: string;
  script?: string;
  scriptEnabled?: boolean;
  autoPaste?: boolean | null;
  autocapitalizeInsert?: boolean;
  shortcut?: string;
  version?: number;
  /** True when this mode has no JSON file on disk (shipped with the app) */
  isBuiltIn: boolean;
  /** Absolute path to the mode JSON file, or null for built-in modes */
  filePath: string | null;
  /** Any extra fields not modeled above (preserved verbatim on save) */
  [key: string]: unknown;
}

interface SuperwhisperSettings {
  vocabulary?: string[];
  favoriteModelIDs?: string[];
  modeKeys?: string[];
  replacements?: Array<{ id: string; original: string; with: string }>;
  [key: string]: unknown;
}

/**
 * Read and parse Superwhisper's settings.json
 */
export async function readSettings(): Promise<SuperwhisperSettings> {
  const settingsFile = getSettingsFile();
  if (!settingsFile || !fileExists(settingsFile)) {
    return {};
  }
  try {
    return await readJsonFile<SuperwhisperSettings>(settingsFile);
  } catch {
    return {};
  }
}

/**
 * Write Superwhisper's settings.json, preserving all existing fields
 */
export async function writeSettings(settings: SuperwhisperSettings): Promise<void> {
  const settingsFile = getSettingsFile();
  if (!settingsFile) throw new Error("Superwhisper data directory not found");
  ensureDirectoryExists(path.dirname(settingsFile));
  // Use fast write first (direct writeFileSync) — Superwhisper may have
  // settings.json open for reading while running. copy-modify-replace will
  // fail on a live file, but a direct write into the existing handle
  // typically succeeds on Windows when the holder shares read access.
  await writeJsonFileFast(settingsFile, settings);
}

/**
 * Get the ordered list of mode keys from settings.json
 */
export async function getModeKeys(): Promise<string[]> {
  const settings = await readSettings();
  return Array.isArray(settings.modeKeys) ? settings.modeKeys : [];
}

/**
 * Set the ordered list of mode keys in settings.json (preserving other fields)
 */
export async function setModeKeys(keys: string[]): Promise<void> {
  const settings = await readSettings();
  settings.modeKeys = keys;
  await writeSettings(settings);
}

/**
 * Build a built-in mode entry (no JSON file on disk)
 */
function buildBuiltinMode(key: string): Mode {
  return {
    key,
    name: BUILTIN_MODE_NAMES[key] ?? titleCaseKey(key),
    type: key === "voice-to-text" || key === "voice" ? "voice" : key === "message" ? "message" : "custom",
    language: "auto",
    voiceModelID: "sw-ultra-cloud-v1-east",
    isBuiltIn: true,
    filePath: null,
  };
}

function isBuiltinModeKey(key: string): boolean {
  return Object.prototype.hasOwnProperty.call(BUILTIN_MODE_NAMES, key);
}

function buildUnreadableMode(key: string, filePath: string): Mode {
  return {
    key,
    name: titleCaseKey(key),
    type: "custom",
    isBuiltIn: false,
    filePath,
    readError: true,
  };
}

/**
 * Parse a raw mode JSON object into a Mode, attaching metadata
 */
function parseModeObject(raw: Record<string, unknown>, filePath: string): Mode {
  const key = String(raw.key ?? path.basename(filePath, ".json"));
  const name = String(raw.name ?? titleCaseKey(key));
  const rest: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (k !== "key" && k !== "name") rest[k] = v;
  }
  return {
    key,
    name,
    isBuiltIn: false,
    filePath,
    ...rest,
  } as Mode;
}

/**
 * List all modes in the user's configured order.
 * Reads modeKeys from settings.json; for each key, loads the JSON file if present,
 * keeps known built-in modes, and prunes stale custom keys without mode files.
 */
export async function listModes(): Promise<Mode[]> {
  const modesDir = getModesDir();
  const modeKeys = await getModeKeys();
  const modes: Mode[] = [];
  const seen = new Set<string>();
  const staleCustomKeys = new Set<string>();

  for (const key of modeKeys) {
    if (seen.has(key)) continue;
    seen.add(key);

    const filePath = getModeFilePath(key);
    if (filePath && modesDir && fileExists(filePath)) {
      try {
        const raw = await readJsonFile<Record<string, unknown>>(filePath);
        modes.push(parseModeObject(raw, filePath));
      } catch {
        modes.push(buildUnreadableMode(key, filePath));
      }
    } else if (isBuiltinModeKey(key)) {
      modes.push(buildBuiltinMode(key));
    } else {
      staleCustomKeys.add(key);
    }
  }

  if (staleCustomKeys.size > 0) {
    await setModeKeys(modeKeys.filter((key) => !staleCustomKeys.has(key)));
  }

  // Include any orphaned mode files that exist on disk but aren't in modeKeys
  if (modesDir && fileExists(modesDir)) {
    const files = fs.readdirSync(modesDir).filter((f) => f.endsWith(".json"));
    for (const file of files) {
      const key = path.basename(file, ".json");
      if (seen.has(key)) continue;
      seen.add(key);
      const filePath = path.join(modesDir, file);
      try {
        const raw = await readJsonFile<Record<string, unknown>>(filePath);
        modes.push(parseModeObject(raw, filePath));
      } catch {
        // Skip unreadable files
      }
    }
  }

  return modes;
}

/**
 * Get a single mode by key
 */
export async function getMode(key: string): Promise<Mode | null> {
  const modes = await listModes();
  return modes.find((m) => m.key === key) ?? null;
}

/**
 * Generate a unique mode key that doesn't collide with existing keys.
 * Follows Superwhisper's "custom-mode-N" convention.
 */
export async function generateModeKey(preferredName?: string): Promise<string> {
  const existing = await getModeKeys();
  const existingSet = new Set(existing);

  // Try a slug based on the name first
  if (preferredName) {
    const slug = preferredName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 24);
    if (slug && !existingSet.has(slug)) {
      return slug;
    }
    if (slug && !existingSet.has(`${slug}-1`)) {
      return `${slug}-1`;
    }
  }

  // Fall back to custom-mode-N
  let maxN = 0;
  for (const k of existingSet) {
    const m = /^custom-mode-(\d+)$/.exec(k);
    if (m) {
      maxN = Math.max(maxN, parseInt(m[1]));
    }
  }

  for (let n = maxN + 1; n < maxN + 1000; n++) {
    const candidate = `custom-mode-${n}`;
    if (!existingSet.has(candidate)) {
      return candidate;
    }
  }

  // Extremely unlikely fallback
  return `custom-mode-${Date.now()}`;
}

/**
 * Build a full mode definition from a partial set of fields, filling sane defaults
 */
export function buildModeDefinition(key: string, fields: Partial<Mode>): Mode {
  return {
    key,
    name: fields.name ?? "New Mode",
    description: fields.description ?? "",
    type: fields.type ?? "voice",
    iconName: fields.iconName ?? "",
    voiceModelID: fields.voiceModelID ?? "sw-ultra-cloud-v1-east",
    language: fields.language ?? "auto",
    translateToEnglish: fields.translateToEnglish ?? false,
    literalPunctuation: fields.literalPunctuation ?? false,
    realtimeOutput: fields.realtimeOutput ?? false,
    languageModelEnabled: fields.languageModelEnabled ?? true,
    languageModelID: fields.languageModelID ?? "sw-gpt-4o",
    prompt: fields.prompt ?? "",
    promptExamples: fields.promptExamples ?? [],
    contextTemplate: fields.contextTemplate ?? "",
    useSystemAudio: fields.useSystemAudio ?? false,
    diarize: fields.diarize ?? false,
    adjustOutputVolume: fields.adjustOutputVolume ?? true,
    contextFromSelection: fields.contextFromSelection ?? true,
    contextFromClipboard: fields.contextFromClipboard ?? false,
    contextFromActiveApplication: fields.contextFromActiveApplication ?? true,
    activationApps: fields.activationApps ?? [],
    activationSites: fields.activationSites ?? [],
    playbackBehavior: fields.playbackBehavior ?? "keep",
    script: fields.script ?? "",
    scriptEnabled: fields.scriptEnabled ?? false,
    autoPaste: fields.autoPaste ?? null,
    autocapitalizeInsert: fields.autocapitalizeInsert ?? false,
    shortcut: fields.shortcut ?? "",
    isBuiltIn: false,
    filePath: null,
    version: 1,
  };
}

/**
 * Save a mode: writes its JSON file and ensures the key is registered in modeKeys.
 * Used for both creating new modes and updating existing ones.
 */
export async function saveMode(mode: Mode): Promise<void> {
  const modesDir = getModesDir();
  if (!modesDir) throw new Error("Superwhisper data directory not found");
  ensureDirectoryExists(modesDir);

  const filePath = getModeFilePath(mode.key);
  if (!filePath) throw new Error("Could not resolve mode file path");

  // Strip internal metadata before writing
  const payload: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(mode)) {
    if (k !== "isBuiltIn" && k !== "filePath" && k !== "readError") payload[k] = v;
  }
  // Ensure key/name are present
  payload.key = mode.key;
  payload.name = mode.name;
  if (mode.version === undefined) {
    payload.version = 1;
  }

  await writeJsonFileFast(filePath, payload);
  touchFile(filePath);

  // Register the key in modeKeys if missing
  const keys = await getModeKeys();
  if (!keys.includes(mode.key)) {
    keys.push(mode.key);
    await setModeKeys(keys);
  }

  const settingsFile = getSettingsFile();
  if (settingsFile) {
    touchFile(settingsFile);
  }

  // Signal list views to reload
  await bumpModesVersion();
}

/**
 * Update specific fields of an existing mode, preserving all other fields verbatim.
 * Reads the current file, applies overrides, and writes it back.
 */
export async function updateModeFields(key: string, overrides: Partial<Mode>): Promise<Mode> {
  const existing = await getMode(key);
  if (!existing) throw new Error(`Mode "${key}" not found`);
  if (existing.isBuiltIn) {
    throw new Error("Built-in modes cannot be edited. Create a new mode instead.");
  }

  const merged: Mode = { ...existing, ...overrides, key: existing.key, isBuiltIn: false, filePath: existing.filePath };
  await saveMode(merged);
  return merged;
}

/**
 * Delete a mode: removes its JSON file and unregisters it from modeKeys.
 * Built-in modes cannot be deleted (no file exists); only the modeKeys entry is removed.
 */
export async function deleteMode(key: string): Promise<void> {
  // Remove from modeKeys BEFORE deleting the file.
  // If the settings write fails (Superwhisper lock), the mode file is
  // still on disk and the mode stays editable — user can retry.
  // If we deleted the file first and THEN the settings write failed,
  // we'd end up with a "stuck" mode listed in modeKeys but with no
  // JSON file — it would appear as "Built-in" and become un-deletable.
  const keys = await getModeKeys();
  const next = keys.filter((k) => k !== key);
  if (next.length !== keys.length) {
    await setModeKeys(next);
  }

  const filePath = getModeFilePath(key);
  if (filePath && fileExists(filePath)) {
    const { deleteFileWithRetry } = await import("./file-operations");
    const deleted = await deleteFileWithRetry(filePath);
    if (!deleted) {
      // File couldn't be deleted — but the key is already removed from
      // modeKeys. Re-add the key so the mode doesn't become an orphan.
      await setModeKeys(keys);
      throw new Error("Could not delete mode file — it may be locked by Superwhisper.");
    }
  }

  // Touch settings.json so any filesystem watcher picks up the change
  const settingsFile = getSettingsFile();
  if (settingsFile) {
    touchFile(settingsFile);
  }

  await bumpModesVersion();
}
