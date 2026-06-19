import {
  List,
  ActionPanel,
  Action,
  Icon,
  showToast,
  Toast,
  confirmAlert,
  Alert,
  getPreferenceValues,
} from "@raycast/api";
import { useCallback, useEffect, useState } from "react";
import { ModeForm, resolveModeFormValues, ModeFormValues } from "./components/mode-form";
import { Mode, listModes } from "./utils/modes";
import { getActiveMode, setActiveMode } from "./utils/preferences";
import { applyModeLive, deleteModeAndReload, updateModeAndReload } from "./utils/mode-applier";
import { useModesVersion } from "./utils/modes-bus";

type Preferences = {
  superwhisperPath?: string;
};

function iconForType(type?: string): Icon {
  switch (type) {
    case "voice":
    case "voice-to-text":
      return Icon.Microphone;
    case "message":
      return Icon.Message;
    case "email":
      return Icon.Envelope;
    case "note":
      return Icon.Document;
    case "custom":
      return Icon.Gear;
    case "super":
      return Icon.Stars;
    case "chat":
      return Icon.SpeechBubble;
    default:
      return Icon.Circle;
  }
}

/**
 * List Superwhisper modes and edit any file-backed mode in a form.
 * Built-in modes (no JSON file) can be set active but not edited/deleted.
 * All existing mode fields are preserved on save (only form-exposed fields change).
 */
export default function Command() {
  const prefs = getPreferenceValues<Preferences>();
  const [modes, setModes] = useState<Mode[]>([]);
  const [activeMode, setActiveModeState] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<Mode | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const loadModes = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const [list, active] = await Promise.all([listModes(), getActiveMode()]);
      setModes(list);
      setActiveModeState(active);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to load modes");
      setModes([]);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadModes();
  }, [loadModes]);

  // Reload when another command (e.g. Create Mode) changes modes
  const modesVersion = useModesVersion();
  useEffect(() => {
    loadModes();
  }, [modesVersion, loadModes]);

  async function handleSave(raw: Record<string, string | boolean>) {
    if (!editing) return;
    const values: ModeFormValues = resolveModeFormValues(raw);
    if (!values.name.trim()) {
      await showToast({ style: Toast.Style.Failure, title: "Name is required" });
      return;
    }

    setIsSaving(true);
    try {
      const result = await updateModeAndReload(editing.key, values, { preference: prefs.superwhisperPath });
      const message = result.relaunched
        ? `${result.mode.name} - Superwhisper reloaded`
        : result.restarted
          ? `${result.mode.name} - saved, but Superwhisper could not be relaunched`
          : result.mode.name;
      await showToast({ style: Toast.Style.Success, title: "Mode saved", message });
      setEditing(null);
      await loadModes();
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : String(error);
      await showToast({ style: Toast.Style.Failure, title: "Failed to save mode", message: msg });
    } finally {
      setIsSaving(false);
    }
  }

  async function handleSaveAndApply(raw: Record<string, string | boolean>) {
    if (!editing) return;
    const values: ModeFormValues = resolveModeFormValues(raw);
    if (!values.name.trim()) {
      await showToast({ style: Toast.Style.Failure, title: "Name is required" });
      return;
    }

    setIsSaving(true);
    try {
      const result = await updateModeAndReload(editing.key, values, {
        preference: prefs.superwhisperPath,
        apply: true,
      });

      if (result.applied) {
        await showToast({
          style: Toast.Style.Success,
          title: "Saved & applied",
          message: result.relaunched ? `${result.mode.name} - Superwhisper reloaded` : result.mode.name,
        });
      } else {
        const message =
          result.restarted && !result.relaunched
            ? `${result.mode.name} - saved, but Superwhisper could not be relaunched`
            : `${result.mode.name} - saved, but could not apply automatically. Use Switch Active Mode.`;
        await showToast({
          style: Toast.Style.Success,
          title: "Mode saved",
          message,
        });
      }
      setEditing(null);
      await loadModes();
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : String(error);
      await showToast({ style: Toast.Style.Failure, title: "Failed to save mode", message: msg });
    } finally {
      setIsSaving(false);
    }
  }

  async function handleDelete(mode: Mode) {
    const confirmed = await confirmAlert({
      title: "Delete Mode",
      message: `Delete "${mode.name}"? This cannot be undone.`,
      primaryAction: { title: "Delete", style: Alert.ActionStyle.Destructive },
    });
    if (!confirmed) return;

    const remaining = modes.filter((m) => m.key !== mode.key);
    const fallbackActiveMode = remaining[0] ?? null;

    try {
      const result = await deleteModeAndReload(mode, fallbackActiveMode, prefs.superwhisperPath);

      if (activeMode === mode.key) {
        setActiveModeState(fallbackActiveMode?.key ?? null);
      }

      if (result.relaunched) {
        await showToast({
          style: Toast.Style.Success,
          title: "Mode deleted",
          message: `${mode.name} - Superwhisper reloaded`,
        });
      } else {
        await showToast({
          style: Toast.Style.Success,
          title: "Mode deleted",
          message: `${mode.name} - restart Superwhisper to see changes`,
        });
      }

      if (editing?.key === mode.key) setEditing(null);
      await loadModes();
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : String(error);
      await showToast({ style: Toast.Style.Failure, title: "Failed to delete mode", message: msg });
    }
  }

  async function handleSetActive(mode: Mode) {
    try {
      const liveOk = await applyModeLive(mode);
      if (liveOk) {
        setActiveModeState(mode.key);
        await showToast({ style: Toast.Style.Success, title: "Mode switched", message: mode.name });
      } else {
        await setActiveMode(mode.key);
        setActiveModeState(mode.key);
        await showToast({
          style: Toast.Style.Failure,
          title: "Live switch failed",
          message: `${mode.name} — written to prefs. Restart Superwhisper to apply.`,
        });
      }
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : String(error);
      await showToast({ style: Toast.Style.Failure, title: "Failed to set active mode", message: msg });
    }
  }

  if (editing) {
    return (
      <ModeForm
        key={editing.key}
        initialMode={editing}
        isLoading={isSaving}
        actions={
          <ActionPanel>
            <Action.SubmitForm title="Save Changes" onSubmit={handleSave} />
            <Action.SubmitForm
              title="Save & Apply"
              icon={Icon.Bolt}
              onSubmit={handleSaveAndApply}
              shortcut={{ modifiers: ["ctrl"], key: "enter" }}
            />
            <Action
              title="Delete Mode"
              icon={Icon.Trash}
              style={Action.Style.Destructive}
              onAction={() => handleDelete(editing)}
            />
            <Action
              title="Back to Mode List"
              icon={Icon.ChevronLeft}
              onAction={() => setEditing(null)}
              shortcut={{ modifiers: ["ctrl"], key: "b" }}
            />
          </ActionPanel>
        }
      />
    );
  }

  if (error) {
    return (
      <List>
        <List.EmptyView icon={Icon.Warning} title="Error Loading Modes" description={error} />
      </List>
    );
  }

  return (
    <List isLoading={isLoading}>
      {modes.length === 0 && !isLoading ? (
        <List.EmptyView
          icon={Icon.Microphone}
          title="No Modes Found"
          description="Create a mode with the 'Create Mode' command, or check that Superwhisper is installed."
        />
      ) : (
        modes.map((mode) => {
          const isActive = mode.key === activeMode;
          return (
            <List.Item
              key={mode.key}
              title={mode.name}
              subtitle={`${mode.type ?? "custom"}${mode.isBuiltIn ? " · Built-in" : " · Custom"}`}
              icon={iconForType(mode.type)}
              accessories={[
                { text: mode.key },
                ...(isActive ? [{ icon: Icon.Checkmark, tooltip: "Active" }] : []),
                ...(mode.voiceModelID ? [{ text: mode.voiceModelID, tooltip: "Voice model" }] : []),
              ]}
              actions={
                <ActionPanel>
                  {!mode.isBuiltIn ? (
                    <Action title="Edit Mode" icon={Icon.Pencil} onAction={() => setEditing(mode)} />
                  ) : (
                    <Action
                      title="Built-in Mode (Not Editable)"
                      icon={Icon.Lock}
                      onAction={async () => {
                        await showToast({ style: Toast.Style.Failure, title: "Built-in modes cannot be edited" });
                      }}
                    />
                  )}
                  <Action title="Set as Active Mode" icon={Icon.Checkmark} onAction={() => handleSetActive(mode)} />
                  {!mode.isBuiltIn && (
                    <Action
                      title="Delete Mode"
                      icon={Icon.Trash}
                      style={Action.Style.Destructive}
                      onAction={() => handleDelete(mode)}
                    />
                  )}
                  <Action.CopyToClipboard
                    title="Copy Mode Key"
                    content={mode.key}
                    shortcut={{ modifiers: ["ctrl"], key: "c" }}
                  />
                </ActionPanel>
              }
            />
          );
        })
      )}
    </List>
  );
}
