import { showHUD, getPreferenceValues, showToast, Toast } from "@raycast/api";
import { findSuperwhisperPath } from "./utils/paths";
import { launchExecutable, resolveVirtualKeyCodes, sendKeyPressIfProcessRunning } from "./utils/shell";
import { getToggleRecordingShortcut } from "./utils/preferences";

type Preferences = {
  superwhisperPath?: string;
  toggleShortcut?: string;
};

/**
 * Toggle a Superwhisper recording by simulating the configured global hotkey.
 * If Superwhisper isn't running, it is launched first (press again to record).
 */
export default async function main() {
  try {
    const prefs = getPreferenceValues<Preferences>();

    // Resolve the toggle shortcut: extension preference override > app's configured shortcut > "End"
    const shortcut = (prefs.toggleShortcut?.trim() || (await getToggleRecordingShortcut())) ?? "End";
    if (!resolveVirtualKeyCodes(shortcut)) {
      await showHUD(`Unrecognized shortcut "${shortcut}" - set a valid key in preferences`);
      return;
    }

    const toggleResult = await sendKeyPressIfProcessRunning("Superwhisper", shortcut);
    if (toggleResult === "sent") {
      await showHUD("Recording toggled");
      return;
    }

    if (toggleResult === "not_running") {
      const exePath = await findSuperwhisperPath(prefs.superwhisperPath);

      if (!exePath) {
        await showHUD("Superwhisper not found - set its path in extension preferences");
        return;
      }

      const launched = launchExecutable(exePath);
      await showHUD(launched ? "Superwhisper launched - press again to record" : "Failed to launch Superwhisper");
      return;
    }

    await showToast({
      style: Toast.Style.Failure,
      title: "Failed to toggle recording",
      message: `Could not send the "${shortcut}" key`,
    });
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : String(error);
    await showToast({ style: Toast.Style.Failure, title: "Failed to toggle recording", message: msg });
  }
}
