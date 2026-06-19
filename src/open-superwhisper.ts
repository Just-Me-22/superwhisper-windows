import { showHUD, getPreferenceValues, showToast, Toast } from "@raycast/api";
import { findSuperwhisperPath } from "./utils/paths";
import { isProcessRunning, launchExecutable, focusProcess } from "./utils/shell";

type Preferences = {
  superwhisperPath?: string;
};

/**
 * Open or focus the Superwhisper window.
 * If the app is already running, bring its window to the foreground;
 * otherwise launch it. (Superwhisper often runs tray-only — if focusing
 * the main window fails, relaunching surfaces it.)
 */
export default async function main() {
  try {
    const prefs = getPreferenceValues<Preferences>();
    const exePath = await findSuperwhisperPath(prefs.superwhisperPath);

    if (!exePath) {
      await showHUD("Superwhisper not found — set its path in extension preferences");
      return;
    }

    const running = await isProcessRunning("Superwhisper");
    if (running) {
      const focused = await focusProcess("Superwhisper");
      if (!focused) {
        launchExecutable(exePath);
      }
      await showHUD("Superwhisper focused");
    } else {
      launchExecutable(exePath);
      await showHUD("Superwhisper launched");
    }
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : String(error);
    await showToast({ style: Toast.Style.Failure, title: "Failed to open Superwhisper", message: msg });
  }
}
