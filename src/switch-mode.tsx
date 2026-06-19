import { List, ActionPanel, Action, Icon, showToast, Toast } from "@raycast/api";
import { useCallback, useEffect, useState } from "react";
import { Mode, listModes } from "./utils/modes";
import { getActiveMode, setActiveMode } from "./utils/preferences";
import { applyModeLive } from "./utils/mode-applier";
import { useModesVersion } from "./utils/modes-bus";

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
 * List Superwhisper modes and set the active one.
 * Switches the mode live by driving Superwhisper's mode selector overlay
 * via UI Automation — no restart needed. Falls back to writing preferences.json
 * if the live switch fails.
 */
export default function Command() {
  const [modes, setModes] = useState<Mode[]>([]);
  const [activeMode, setActiveModeState] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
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
    load();
  }, [load]);

  // Reload when another command (e.g. Create Mode) changes modes
  const modesVersion = useModesVersion();
  useEffect(() => {
    load();
  }, [modesVersion, load]);

  async function handleSetActive(mode: Mode) {
    try {
      // Try live switching via the mode selector overlay first
      const liveOk = await applyModeLive(mode);
      if (liveOk) {
        setActiveModeState(mode.key);
        await showToast({ style: Toast.Style.Success, title: "Mode switched", message: mode.name });
        return;
      }

      // Fallback: write preferences.json (requires restart to take effect)
      await setActiveMode(mode.key);
      setActiveModeState(mode.key);
      await showToast({
        style: Toast.Style.Failure,
        title: "Live switch failed",
        message: `${mode.name} — written to prefs. Restart Superwhisper to apply.`,
      });
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : String(error);
      await showToast({ style: Toast.Style.Failure, title: "Failed to set active mode", message: msg });
    }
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
              title={isActive ? `${mode.name}` : mode.name}
              subtitle={`${mode.type ?? "custom"}${mode.isBuiltIn ? " · Built-in" : " · Custom"}`}
              icon={isActive ? Icon.Checkmark : iconForType(mode.type)}
              accessories={[
                { text: mode.key },
                ...(mode.voiceModelID ? [{ text: mode.voiceModelID, tooltip: "Voice model" }] : []),
              ]}
              actions={
                <ActionPanel>
                  <Action
                    title={isActive ? "Already Active" : "Set as Active Mode"}
                    icon={Icon.Checkmark}
                    onAction={() => (isActive ? undefined : handleSetActive(mode))}
                  />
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
