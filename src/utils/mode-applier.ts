/**
 * Live mode application for Superwhisper
 *
 * Superwhisper on Windows caches modes in memory. We first try to save,
 * refresh, and activate modes while the app stays open. If that cannot be
 * confirmed, we fall back to the slower stop/save/relaunch path so shutdown
 * cannot clobber modeKeys.
 */

import { findSuperwhisperPath } from "./paths";
import { getProcessPath, isProcessRunning, terminateProcess, launchExecutable, openUrlScheme } from "./shell";
import { getActiveMode, setActiveMode } from "./preferences";
import { deleteMode, saveMode, updateModeFields, Mode } from "./modes";
import { refreshModesLive, switchActiveMode } from "./mode-switcher";
import { touchFile } from "./file-operations";
import { getSettingsFile, getModeFilePath } from "./paths";
import { readSettings, writeSettings } from "./modes";

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

const SUPERWHISPER_EXIT_POLL_MS = 200;
const SUPERWHISPER_EXIT_MAX_POLLS = 15;
const SUPERWHISPER_STARTUP_WAIT_MS = 2500;
const MODE_APPLY_SETTLE_MS = 500;
const MODE_REFRESH_SETTLE_MS = 250;

async function waitForSuperwhisperExit(): Promise<void> {
  for (let i = 0; i < SUPERWHISPER_EXIT_MAX_POLLS; i++) {
    if (!(await isProcessRunning("Superwhisper"))) return;
    await sleep(SUPERWHISPER_EXIT_POLL_MS);
  }
}

/**
 * Best-effort signal that mode metadata changed on disk.
 * Superwhisper may pick this up without a restart on some platforms.
 */
export async function notifySuperwhisperModesChanged(modeKey?: string): Promise<void> {
  const settingsFile = getSettingsFile();
  if (settingsFile) {
    touchFile(settingsFile);
  }

  if (modeKey) {
    const modeFile = getModeFilePath(modeKey);
    if (modeFile) {
      touchFile(modeFile);
    }
  }

  // Re-write settings through the safe path so file watchers see a replace + touch.
  try {
    const settings = await readSettings();
    await writeSettings(settings);
  } catch {
    // Non-fatal — disk writes already happened in saveMode.
  }
}

/**
 * Activate a mode in the running Superwhisper app without restarting.
 * Uses the official superwhisper:// deep link first, then UI automation.
 */
async function activateModeLive(mode: Mode): Promise<boolean> {
  if (!mode.key?.trim()) return false;

  const url = `superwhisper://mode?key=${encodeURIComponent(mode.key)}`;
  await openUrlScheme(url);
  await sleep(MODE_APPLY_SETTLE_MS);

  const active = await getActiveMode();
  if (active === mode.key) return true;

  const switched = await switchActiveMode(mode);
  if (switched) {
    await sleep(MODE_APPLY_SETTLE_MS);
    if ((await getActiveMode()) === mode.key) return true;
  }

  return false;
}

/**
 * Activate a mode if possible, then write preferences.json as a last resort.
 * The preferences fallback is useful for eventual consistency, but it does
 * not prove the running app switched live.
 */
export async function applyModeLive(mode: Mode): Promise<boolean> {
  if (await activateModeLive(mode)) return true;
  if (!mode.key?.trim()) return false;
  await setActiveMode(mode.key);
  return true;
}

async function saveAndApplyWithoutRestart(mode: Mode): Promise<boolean> {
  await saveMode(mode);
  await notifySuperwhisperModesChanged(mode.key);
  await refreshModesLive();
  await sleep(MODE_REFRESH_SETTLE_MS);
  return activateModeLive(mode);
}

export interface CreateAndApplyResult {
  /** Superwhisper was relaunched to pick up the new mode */
  restarted: boolean;
  /** The new mode is active in Superwhisper */
  applied: boolean;
}

export interface UpdateAndReloadResult {
  /** Updated mode as written to disk */
  mode: Mode;
  /** Superwhisper was stopped before writing the edited mode */
  restarted: boolean;
  /** Superwhisper was launched again after the edit */
  relaunched: boolean;
  /** The edited mode is active in Superwhisper */
  applied: boolean;
}

/**
 * Persist a new or updated mode and apply it in Superwhisper.
 *
 * Fast path: save and apply while Superwhisper stays open.
 * Fallback: stop Superwhisper, save again, relaunch, then activate.
 */
export async function createAndApplyMode(mode: Mode, preference?: string): Promise<CreateAndApplyResult> {
  const wasRunning = await isProcessRunning("Superwhisper");
  if (wasRunning) {
    try {
      if (await saveAndApplyWithoutRestart(mode)) {
        return { restarted: false, applied: true };
      }
    } catch {
      // Fall through to the restart path below. It re-saves after exit.
    }
  }

  const exePath = wasRunning
    ? ((await getProcessPath("Superwhisper")) ?? (await findSuperwhisperPath(preference)))
    : await findSuperwhisperPath(preference);
  if (!exePath) {
    return { restarted: false, applied: false };
  }

  if (wasRunning) {
    await terminateProcess("Superwhisper");
    await waitForSuperwhisperExit();
  }

  await saveMode(mode);

  const launched = launchExecutable(exePath);
  if (!launched) {
    return { restarted: wasRunning, applied: false };
  }

  await sleep(SUPERWHISPER_STARTUP_WAIT_MS);
  const applied = await applyModeLive(mode);
  return { restarted: wasRunning, applied };
}

/**
 * Persist edits to an existing mode and make the running app load them.
 *
 * Superwhisper caches mode definitions in memory. A live switch can report
 * success when the active key matches even if the updated model/prompt fields
 * were not reloaded. For edits, stop the app before writing so it cannot
 * later flush stale cached mode data over the changed JSON, then relaunch.
 */
export async function updateModeAndReload(
  key: string,
  overrides: Partial<Mode>,
  options: { preference?: string; apply?: boolean } = {},
): Promise<UpdateAndReloadResult> {
  const wasRunning = await isProcessRunning("Superwhisper");
  const launchPath = wasRunning
    ? ((await getProcessPath("Superwhisper")) ?? (await findSuperwhisperPath(options.preference)))
    : await findSuperwhisperPath(options.preference);
  const canRestart = wasRunning && Boolean(launchPath);

  if (canRestart) {
    await terminateProcess("Superwhisper");
    await waitForSuperwhisperExit();
  }

  let mode: Mode;
  try {
    mode = await updateModeFields(key, overrides);
    await notifySuperwhisperModesChanged(mode.key);
  } catch (error) {
    if (canRestart && launchPath) {
      launchExecutable(launchPath);
    }
    throw error;
  }

  let relaunched = false;
  let applied = false;
  const shouldLaunch = Boolean(launchPath) && (canRestart || options.apply);

  if (shouldLaunch && launchPath) {
    relaunched = launchExecutable(launchPath);
    if (relaunched) {
      await sleep(SUPERWHISPER_STARTUP_WAIT_MS);
      if (options.apply) {
        applied = await applyModeLive(mode);
      }
    }
  } else if (options.apply) {
    applied = await applyModeLive(mode);
  }

  return { mode, restarted: canRestart, relaunched, applied };
}

export interface DeleteAndReloadResult {
  /** Superwhisper was running and was stopped before the delete. */
  restarted: boolean;
  /** Superwhisper was relaunched after the delete. */
  relaunched: boolean;
  /** A replacement active mode was applied after relaunch. */
  appliedFallback: boolean;
}

/**
 * Delete a mode while preventing Superwhisper from writing stale cached
 * modeKeys back over the deletion. If Superwhisper is running, stop it first,
 * delete from disk, then relaunch the same executable.
 */
export async function deleteModeAndReload(
  mode: Mode,
  fallbackActiveMode: Mode | null,
  preference?: string,
): Promise<DeleteAndReloadResult> {
  const wasRunning = await isProcessRunning("Superwhisper");
  const launchPath = wasRunning
    ? ((await getProcessPath("Superwhisper")) ?? (await findSuperwhisperPath(preference)))
    : await findSuperwhisperPath(preference);
  const canRestart = wasRunning && Boolean(launchPath);

  if (canRestart) {
    await terminateProcess("Superwhisper");
    await waitForSuperwhisperExit();
  }

  const active = await getActiveMode();
  const shouldMoveActive = active === mode.key;
  if (shouldMoveActive) {
    await setActiveMode(fallbackActiveMode?.key ?? "");
  }

  await deleteMode(mode.key);

  if (!canRestart || !launchPath) {
    await notifySuperwhisperModesChanged();
    return { restarted: false, relaunched: false, appliedFallback: false };
  }

  const relaunched = launchExecutable(launchPath);
  if (!relaunched) {
    return { restarted: true, relaunched: false, appliedFallback: false };
  }

  await sleep(SUPERWHISPER_STARTUP_WAIT_MS);
  const appliedFallback = shouldMoveActive && fallbackActiveMode ? await applyModeLive(fallbackActiveMode) : false;
  return { restarted: true, relaunched: true, appliedFallback };
}
