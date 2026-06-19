/**
 * Superwhisper preferences utilities
 * preferences.json holds the active mode, global hotkeys, and app settings
 */

import * as path from "path";
import { getPreferencesFile } from "./paths";
import { readJsonFile, writeJsonFileSafely, fileExists, ensureDirectoryExists } from "./file-operations";

export interface SuperwhisperPreferences {
  activeMode?: string;
  toggleRecordingShortcut?: string;
  pushToTalkShortcut?: string;
  cancelRecordingShortcut?: string;
  modeSelectShortcut?: string;
  clickToTalkShortcut?: string;
  launchAtLogin?: boolean;
  autoPasteEnabled?: boolean;
  enablePasteResult?: boolean;
  useDefaultInputDevice?: boolean;
  audioInputDeviceId?: string;
  audioInputDeviceLabel?: string;
  hasCompletedOnboarding?: boolean;
  [key: string]: unknown;
}

/**
 * Read and parse Superwhisper's preferences.json
 */
export async function readPreferences(): Promise<SuperwhisperPreferences> {
  const prefsFile = getPreferencesFile();
  if (!prefsFile || !fileExists(prefsFile)) {
    return {};
  }
  try {
    return await readJsonFile<SuperwhisperPreferences>(prefsFile);
  } catch {
    return {};
  }
}

/**
 * Write Superwhisper's preferences.json, preserving all existing fields
 */
export async function writePreferences(prefs: SuperwhisperPreferences): Promise<void> {
  const prefsFile = getPreferencesFile();
  if (!prefsFile) throw new Error("Superwhisper data directory not found");
  ensureDirectoryExists(path.dirname(prefsFile));
  await writeJsonFileSafely(prefsFile, prefs);
}

/**
 * Get the currently active mode key
 */
export async function getActiveMode(): Promise<string | null> {
  const prefs = await readPreferences();
  return prefs.activeMode ?? null;
}

/**
 * Set the active mode key in preferences.json (preserving other fields)
 */
export async function setActiveMode(modeKey: string): Promise<void> {
  const prefs = await readPreferences();
  prefs.activeMode = modeKey;
  await writePreferences(prefs);
}

/**
 * Get a named shortcut from preferences (e.g. "toggleRecordingShortcut")
 */
export async function getShortcut(name: keyof SuperwhisperPreferences | string): Promise<string | null> {
  const prefs = await readPreferences();
  const value = prefs[name as string];
  if (typeof value === "string" && value.trim()) {
    return value.trim();
  }
  return null;
}

/**
 * Get the configured toggle-recording shortcut, falling back to "End"
 */
export async function getToggleRecordingShortcut(): Promise<string> {
  return (await getShortcut("toggleRecordingShortcut")) ?? "End";
}

/**
 * Get the configured push-to-talk shortcut, falling back to "Home"
 */
export async function getPushToTalkShortcut(): Promise<string> {
  return (await getShortcut("pushToTalkShortcut")) ?? "Home";
}
