import { ActionPanel, Action, showToast, Toast, Icon } from "@raycast/api";
import { useState } from "react";
import { ModeForm, resolveModeFormValues, ModeFormValues } from "./components/mode-form";
import { generateModeKey, buildModeDefinition, saveMode } from "./utils/modes";
import { createAndApplyMode, notifySuperwhisperModesChanged } from "./utils/mode-applier";
import { getPreferenceValues } from "@raycast/api";

type Preferences = {
  superwhisperPath?: string;
};

/**
 * Create a new Superwhisper mode.
 *
 * Two submit actions:
 *   - "Create & Apply" — saves the mode, reloads Superwhisper, and activates
 *     the new mode via deep link (no manual restart needed).
 *   - "Create Mode" — saves the mode without switching. Useful when creating
 *     several modes in a row; use Switch Active Mode or Create & Apply for
 *     the last one to load them into Superwhisper.
 */
export default function Command() {
  const [isSaving, setIsSaving] = useState(false);
  const prefs = getPreferenceValues<Preferences>();

  async function buildMode(values: ModeFormValues) {
    const key = await generateModeKey(values.name);
    return buildModeDefinition(key, values);
  }

  async function handleCreateAndApply(raw: Record<string, string | boolean>) {
    const values: ModeFormValues = resolveModeFormValues(raw);

    if (!values.name.trim()) {
      await showToast({ style: Toast.Style.Failure, title: "Name is required" });
      return;
    }

    setIsSaving(true);
    try {
      const mode = await buildMode(values);
      const { applied, restarted } = await createAndApplyMode(mode, prefs.superwhisperPath);

      if (applied) {
        await showToast({
          style: Toast.Style.Success,
          title: "Mode created & applied",
          message: restarted ? `${mode.name} — Superwhisper reloaded` : `${mode.name} — live update`,
        });
      } else if (restarted) {
        await showToast({
          style: Toast.Style.Success,
          title: "Mode created",
          message: `${mode.name} — saved, but could not activate automatically. Use Switch Active Mode.`,
        });
      } else {
        await showToast({
          style: Toast.Style.Success,
          title: "Mode created",
          message: `${mode.name} — could not reach Superwhisper. Set its path in extension preferences.`,
        });
      }
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : String(error);
      await showToast({ style: Toast.Style.Failure, title: "Failed to create mode", message: msg });
    } finally {
      setIsSaving(false);
    }
  }

  async function handleCreate(raw: Record<string, string | boolean>) {
    const values: ModeFormValues = resolveModeFormValues(raw);

    if (!values.name.trim()) {
      await showToast({ style: Toast.Style.Failure, title: "Name is required" });
      return;
    }

    setIsSaving(true);
    try {
      const mode = await buildMode(values);
      await saveMode(mode);
      await notifySuperwhisperModesChanged(mode.key);

      await showToast({
        style: Toast.Style.Success,
        title: "Mode created",
        message: `${mode.name} (${mode.key}) — use Create & Apply or Switch Active Mode to load it`,
      });
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : String(error);
      await showToast({ style: Toast.Style.Failure, title: "Failed to create mode", message: msg });
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <ModeForm
      isLoading={isSaving}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Create & Apply" icon={Icon.Bolt} onSubmit={handleCreateAndApply} />
          <Action.SubmitForm
            title="Create Mode"
            onSubmit={handleCreate}
            shortcut={{ modifiers: ["ctrl"], key: "enter" }}
          />
        </ActionPanel>
      }
    />
  );
}
