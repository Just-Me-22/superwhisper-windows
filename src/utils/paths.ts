/**
 * Superwhisper installation and data-path detection utilities
 * Resolves the executable, app data directory, modes, settings, and database
 */

import * as path from "path";
import * as fs from "fs";
import * as os from "os";
import { getRegistryValue } from "./shell";
import { SUPERWHISPER_APP_ID } from "./constants";

/**
 * Resolve candidate LOCALAPPDATA paths using multiple methods
 */
export function getLocalAppDataPaths(): string[] {
  const paths: string[] = [];

  if (process.env.LOCALAPPDATA) {
    paths.push(process.env.LOCALAPPDATA);
  }

  if (process.env.USERPROFILE) {
    const candidate = path.join(process.env.USERPROFILE, "AppData", "Local");
    if (!paths.includes(candidate)) paths.push(candidate);
  }

  try {
    const homeDir = os.homedir();
    if (homeDir) {
      const candidate = path.join(homeDir, "AppData", "Local");
      if (!paths.includes(candidate)) paths.push(candidate);
    }
  } catch {
    // Ignore
  }

  return paths;
}

/**
 * Resolve candidate ROAMINGAPPDATA paths
 */
export function getRoamingAppDataPaths(): string[] {
  const paths: string[] = [];

  if (process.env.APPDATA) {
    paths.push(process.env.APPDATA);
  }

  if (process.env.USERPROFILE) {
    const candidate = path.join(process.env.USERPROFILE, "AppData", "Roaming");
    if (!paths.includes(candidate)) paths.push(candidate);
  }

  return paths;
}

/**
 * Generate all candidate Superwhisper executable paths
 */
function getSuperwhisperExeCandidates(): string[] {
  const candidates: string[] = [];

  for (const localAppData of getLocalAppDataPaths()) {
    candidates.push(path.join(localAppData, "superwhisper", "Superwhisper.exe"));
    candidates.push(path.join(localAppData, "Superwhisper", "Superwhisper.exe"));
    candidates.push(path.join(localAppData, "Programs", "superwhisper", "Superwhisper.exe"));
  }

  if (process.env.PROGRAMFILES) {
    candidates.push(path.join(process.env.PROGRAMFILES, "superwhisper", "Superwhisper.exe"));
    candidates.push(path.join(process.env.PROGRAMFILES, "Superwhisper", "Superwhisper.exe"));
  }
  if (process.env["PROGRAMFILES(X86)"]) {
    candidates.push(path.join(process.env["PROGRAMFILES(X86)"], "superwhisper", "Superwhisper.exe"));
  }

  return candidates;
}

/**
 * Find the Superwhisper executable using a 4-strategy fallback:
 * 1. User preference (explicit path)
 * 2. Common installation paths in LOCALAPPDATA / Program Files
 * 3. Windows Registry (HKCU\Software\superwhisper\superwhisper default value)
 * 4. PATH search via "where"
 */
export async function findSuperwhisperPath(preference?: string): Promise<string | null> {
  // Strategy 1: User preference
  if (preference && preference.trim()) {
    const prefPath = preference.trim();
    if (fs.existsSync(prefPath)) {
      return prefPath;
    }
  }

  // Strategy 2: Common candidate paths
  for (const candidate of getSuperwhisperExeCandidates()) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }

  // Strategy 3: Windows Registry
  const regDefault = await getRegistryValue("HKEY_CURRENT_USER", "Software\\superwhisper\\superwhisper", "(default)");
  if (regDefault) {
    const regPath = path.join(regDefault.trim(), "Superwhisper.exe");
    if (fs.existsSync(regPath)) {
      return regPath;
    }
  }

  // Strategy 4: PATH search
  return null;
}

/**
 * Quick check whether Superwhisper appears to be installed
 */
export async function isSuperwhisperInstalled(preference?: string): Promise<boolean> {
  const exe = await findSuperwhisperPath(preference);
  return exe !== null;
}

/**
 * Resolve the Superwhisper app data directory (Tauri app data)
 * Located at %LOCALAPPDATA%\com.superwhisper.app
 */
export function getSuperwhisperDataDir(): string | null {
  for (const localAppData of getLocalAppDataPaths()) {
    const candidate = path.join(localAppData, SUPERWHISPER_APP_ID);
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  // Return the first candidate even if it doesn't exist yet (app may not have run)
  const localAppData = getLocalAppDataPaths()[0];
  return localAppData ? path.join(localAppData, SUPERWHISPER_APP_ID) : null;
}

/**
 * Resolve the modes directory: <dataDir>\modes
 */
export function getModesDir(): string | null {
  const dataDir = getSuperwhisperDataDir();
  return dataDir ? path.join(dataDir, "modes") : null;
}

/**
 * Resolve the settings file: <dataDir>\settings\settings.json
 */
export function getSettingsFile(): string | null {
  const dataDir = getSuperwhisperDataDir();
  return dataDir ? path.join(dataDir, "settings", "settings.json") : null;
}

/**
 * Resolve the preferences file: <dataDir>\preferences.json
 */
export function getPreferencesFile(): string | null {
  const dataDir = getSuperwhisperDataDir();
  return dataDir ? path.join(dataDir, "preferences.json") : null;
}

/**
 * Resolve the recordings database: <dataDir>\database\superwhisper.sqlite
 */
export function getDatabaseFile(): string | null {
  const dataDir = getSuperwhisperDataDir();
  return dataDir ? path.join(dataDir, "database", "superwhisper.sqlite") : null;
}

/**
 * Resolve the recordings directory: <dataDir>\recordings
 */
export function getRecordingsDir(): string | null {
  const dataDir = getSuperwhisperDataDir();
  return dataDir ? path.join(dataDir, "recordings") : null;
}

/**
 * Resolve the path to a specific mode's JSON file: <modesDir>\<key>.json
 */
export function getModeFilePath(modeKey: string): string | null {
  const modesDir = getModesDir();
  if (!modesDir) return null;
  const safeKey = path.basename(modeKey).replace(/[^a-zA-Z0-9_-]/g, "");
  return path.join(modesDir, `${safeKey}.json`);
}

/**
 * Resolve the path to a specific recording folder: <recordingsDir>\<folderName>
 */
export function getRecordingDir(folderName: string): string | null {
  const recordingsDir = getRecordingsDir();
  if (!recordingsDir) return null;
  const safeName = path.basename(folderName).replace(/[^a-zA-Z0-9_-]/g, "");
  return path.join(recordingsDir, safeName);
}
