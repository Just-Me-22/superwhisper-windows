/**
 * High-level Superwhisper app control helpers
 * Composes path detection with process management
 */

import { findSuperwhisperPath } from "./paths";
import { isProcessRunning, terminateProcess, launchExecutable } from "./shell";

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Restart Superwhisper so that on-disk changes (modes, settings, preferences)
 * are reloaded. Terminates any running instance, waits for exit, then relaunches.
 * Returns true if the app was found and relaunched.
 *
 * Polls aggressively (200ms intervals) for a fast restart cycle.
 */
export async function restartSuperwhisper(preference?: string): Promise<boolean> {
  const exePath = await findSuperwhisperPath(preference);
  if (!exePath) return false;

  const wasRunning = await isProcessRunning("Superwhisper");
  if (wasRunning) {
    await terminateProcess("Superwhisper");
    // Wait for the process to fully exit (up to ~3s, polling every 200ms)
    for (let i = 0; i < 15; i++) {
      await sleep(200);
      if (!(await isProcessRunning("Superwhisper"))) break;
    }
  }

  return launchExecutable(exePath);
}

/**
 * Ensure Superwhisper is running, launching it if necessary.
 * Returns true if running (or newly launched).
 */
export async function ensureSuperwhisperRunning(preference?: string): Promise<boolean> {
  const exePath = await findSuperwhisperPath(preference);
  if (!exePath) return false;
  if (await isProcessRunning("Superwhisper")) return true;
  return launchExecutable(exePath);
}
