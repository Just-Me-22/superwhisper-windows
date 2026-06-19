/**
 * Shared Superwhisper mode editor form (presentational)
 * Used by both the Create Mode and Edit Mode commands to avoid field duplication.
 * The parent supplies the ActionPanel (with Action.SubmitForm items) and resolves
 * the submitted values via `resolveModeFormValues`.
 */

import { Form, ActionPanel, Icon } from "@raycast/api";
import { ReactNode, useState } from "react";
import { Mode } from "../utils/modes";
import {
  VOICE_MODEL_IDS,
  LANGUAGE_MODEL_IDS,
  MODE_TYPES,
  MODE_LANGUAGES,
  LANGUAGE_LABELS,
  PLAYBACK_BEHAVIORS,
  PLAYBACK_BEHAVIOR_LABELS,
} from "../utils/constants";
import { supportsRealtime, getModelDisplayName, getModelIcon } from "../utils/models";

const CUSTOM_VALUE = "__custom__";
const CUSTOM_SHORTCUT_KEY = "__custom_shortcut_key__";
const SHORTCUT_KEYS = [
  ...Array.from({ length: 24 }, (_, i) => `F${i + 1}`),
  ...Array.from({ length: 10 }, (_, i) => `Digit${i}`),
  ...Array.from({ length: 26 }, (_, i) => `Key${String.fromCharCode(65 + i)}`),
  "Backquote",
  "Minus",
  "Equal",
  "Slash",
  "Backslash",
  "Comma",
  "Period",
  "Semicolon",
  "Quote",
  "Escape",
  "Enter",
  "Space",
  "Tab",
  "Backspace",
  "Delete",
  "Home",
  "End",
  "PageUp",
  "PageDown",
  "ArrowUp",
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
  "Numpad0",
  "Numpad1",
  "Numpad2",
  "Numpad3",
  "Numpad4",
  "Numpad5",
  "Numpad6",
  "Numpad7",
  "Numpad8",
  "Numpad9",
];

function supportsLanguageModelForType(type: string | undefined): boolean {
  return type !== "voice" && type !== "voice-to-text";
}

function normalizeShortcut(shortcut: string): string {
  const raw = shortcut.trim();
  if (!raw) return "";

  const parts = raw.replace(/\s+/g, "").split("+").filter(Boolean);
  if (parts.length === 0) return "";

  const key = parts.pop() ?? "";
  const modifiers = parts.map(normalizeShortcutModifier);
  return [...modifiers, normalizeShortcutKey(key)].filter(Boolean).join("+");
}

function resolveShortcutFromRaw(raw: RawFormValues): string {
  if (typeof raw.recordingShortcut === "string" && raw.recordingShortcut.trim()) {
    return normalizeShortcut(raw.recordingShortcut);
  }

  const key =
    raw.shortcutKey === CUSTOM_SHORTCUT_KEY
      ? String(raw.customShortcutKey || "").trim()
      : String(raw.shortcutKey || "");
  if (!key) return "";

  const modifiers = [
    raw.shortcutControl ? "Control" : "",
    raw.shortcutShift ? "Shift" : "",
    raw.shortcutAlt ? "Alt" : "",
    raw.shortcutSuper ? "Super" : "",
  ].filter(Boolean);

  return normalizeShortcut([...modifiers, key].join("+"));
}

function normalizeShortcutModifier(modifier: string): string {
  const normalized = modifier.toLowerCase();
  if (normalized === "ctrl" || normalized === "control") return "Control";
  if (normalized === "alt" || normalized === "option" || normalized === "opt") return "Alt";
  if (normalized === "shift") return "Shift";
  if (normalized === "cmd" || normalized === "command" || normalized === "meta" || normalized === "win") {
    return "Super";
  }
  return modifier;
}

function normalizeShortcutKey(key: string): string {
  if (/^f([1-9]|1[0-9]|2[0-4])$/i.test(key)) return key.toUpperCase();
  if (/^digit[0-9]$/i.test(key)) return `Digit${key.slice(-1)}`;
  if (/^key[a-z]$/i.test(key)) return `Key${key.slice(-1).toUpperCase()}`;
  if (/^[0-9]$/.test(key)) return `Digit${key}`;
  if (/^[a-z]$/i.test(key)) return `Key${key.toUpperCase()}`;

  const aliases: Record<string, string> = {
    "`": "Backquote",
    backtick: "Backquote",
    "-": "Minus",
    "=": "Equal",
    "/": "Slash",
    "\\": "Backslash",
    ",": "Comma",
    ".": "Period",
    ";": "Semicolon",
    "'": "Quote",
    escape: "Escape",
    esc: "Escape",
    enter: "Enter",
    return: "Enter",
    space: "Space",
    tab: "Tab",
    backspace: "Backspace",
    delete: "Delete",
    del: "Delete",
    home: "Home",
    end: "End",
    pageup: "PageUp",
    pagedown: "PageDown",
    up: "ArrowUp",
    down: "ArrowDown",
    left: "ArrowLeft",
    right: "ArrowRight",
  };
  return aliases[key.toLowerCase()] ?? key;
}

function shortcutKeyTitle(key: string): string {
  if (/^Digit[0-9]$/.test(key)) return key.slice(-1);
  if (/^Key[A-Z]$/.test(key)) return key.slice(-1);
  if (/^Numpad[0-9]$/.test(key)) return `Numpad ${key.slice(-1)}`;

  const titles: Record<string, string> = {
    Backquote: "`",
    Minus: "-",
    Equal: "=",
    Slash: "/",
    Backslash: "\\",
    Comma: ",",
    Period: ".",
    Semicolon: ";",
    Quote: "'",
    ArrowUp: "Arrow Up",
    ArrowDown: "Arrow Down",
    ArrowLeft: "Arrow Left",
    ArrowRight: "Arrow Right",
    PageUp: "Page Up",
    PageDown: "Page Down",
  };
  return titles[key] ?? key;
}

function parseShortcut(shortcut: string | undefined) {
  const parts = normalizeShortcut(shortcut ?? "")
    .split("+")
    .filter(Boolean);
  const key = parts.pop() ?? "";
  const modifiers = new Set(parts);

  return {
    control: modifiers.has("Control"),
    shift: modifiers.has("Shift"),
    alt: modifiers.has("Alt"),
    super: modifiers.has("Super"),
    key: SHORTCUT_KEYS.includes(key) || !key ? key : CUSTOM_SHORTCUT_KEY,
    customKey: SHORTCUT_KEYS.includes(key) ? "" : key,
  };
}

export interface ModeFormValues {
  name: string;
  description: string;
  type: string;
  prompt: string;
  voiceModelID: string;
  customVoiceModelID: string;
  languageModelEnabled: boolean;
  languageModelID: string;
  customLanguageModelID: string;
  language: string;
  translateToEnglish: boolean;
  literalPunctuation: boolean;
  realtimeOutput: boolean;
  useSystemAudio: boolean;
  diarize: boolean;
  contextFromSelection: boolean;
  contextFromClipboard: boolean;
  contextFromActiveApplication: boolean;
  playbackBehavior: string;
  activationApps: string[];
  activationSites: string[];
  shortcut: string;
  autoPaste: boolean | null;
  autocapitalizeInsert: boolean;
  /** Allow spreading into Partial<Mode> which has an index signature */
  [key: string]: string | boolean | string[] | null | undefined;
}

/** Raw values submitted by Action.SubmitForm (strings/booleans from the form fields) */
type RawFormValues = Record<string, string | boolean>;

/**
 * Resolve raw form values into a clean ModeFormValues object,
 * folding the "Custom…" model fields into the final model IDs.
 */
export function resolveModeFormValues(raw: RawFormValues): ModeFormValues {
  const voiceModelID =
    raw.voiceModelID === CUSTOM_VALUE ? String(raw.customVoiceModelID || "").trim() : String(raw.voiceModelID || "");
  const languageModelID =
    raw.languageModelID === CUSTOM_VALUE
      ? String(raw.customLanguageModelID || "").trim()
      : String(raw.languageModelID || "");

  const autoPasteRaw = raw.autoPaste;
  const autoPaste =
    autoPasteRaw === "on" ? true : autoPasteRaw === "off" ? false : initialAutoPasteFromRaw(autoPasteRaw);

  return {
    name: String(raw.name || "").trim(),
    description: String(raw.description || "").trim(),
    type: String(raw.type || "voice"),
    prompt: String(raw.prompt || ""),
    voiceModelID,
    customVoiceModelID: "",
    languageModelEnabled: Boolean(raw.languageModelEnabled),
    languageModelID,
    customLanguageModelID: "",
    language: String(raw.language || "auto"),
    translateToEnglish: Boolean(raw.translateToEnglish),
    literalPunctuation: Boolean(raw.literalPunctuation),
    realtimeOutput: Boolean(raw.realtimeOutput),
    useSystemAudio: Boolean(raw.useSystemAudio),
    diarize: Boolean(raw.diarize),
    contextFromSelection: Boolean(raw.contextFromSelection),
    contextFromClipboard: Boolean(raw.contextFromClipboard),
    contextFromActiveApplication: Boolean(raw.contextFromActiveApplication),
    playbackBehavior: String(raw.playbackBehavior || "keep"),
    activationApps: Array.isArray(raw.activationApps) ? raw.activationApps.map(String) : [],
    activationSites: Array.isArray(raw.activationSites) ? raw.activationSites.map(String) : [],
    shortcut: resolveShortcutFromRaw(raw),
    autoPaste,
    autocapitalizeInsert: Boolean(raw.autocapitalizeInsert),
  };
}

function initialAutoPasteFromRaw(value: unknown): boolean | null {
  if (value === true || value === "true") return true;
  if (value === false || value === "false") return false;
  return null;
}

interface ModeFormProps {
  /** Existing mode to prefill (for editing); omit for creation */
  initialMode?: Mode;
  /** ActionPanel (with Action.SubmitForm items) supplied by the parent */
  actions?: ReactNode;
  /** Show a loading spinner */
  isLoading?: boolean;
}

/**
 * Resolve a model id into a (dropdown value, custom text) pair
 */
function resolveModelState(modelId: string | undefined, known: string[]): [string, string] {
  const id = modelId ?? "";
  if (id && known.includes(id)) return [id, ""];
  return [CUSTOM_VALUE, id];
}

export function ModeForm({ initialMode, actions, isLoading }: ModeFormProps) {
  const initialType = initialMode?.type ?? "voice";
  const initialShortcut = parseShortcut(initialMode?.shortcut);
  const [name, setName] = useState(initialMode?.name ?? "");
  const [shortcutControl, setShortcutControl] = useState(initialShortcut.control);
  const [shortcutShift, setShortcutShift] = useState(initialShortcut.shift);
  const [shortcutAlt, setShortcutAlt] = useState(initialShortcut.alt);
  const [shortcutSuper, setShortcutSuper] = useState(initialShortcut.super);
  const [shortcutKey, setShortcutKey] = useState(initialShortcut.key);
  const [customShortcutKey, setCustomShortcutKey] = useState(initialShortcut.customKey);
  const [voiceModel, setVoiceModel] = useState(() => resolveModelState(initialMode?.voiceModelID, VOICE_MODEL_IDS)[0]);
  const [customVoiceModel, setCustomVoiceModel] = useState(
    () => resolveModelState(initialMode?.voiceModelID, VOICE_MODEL_IDS)[1],
  );
  const [languageModel, setLanguageModel] = useState(
    () => resolveModelState(initialMode?.languageModelID, LANGUAGE_MODEL_IDS)[0],
  );
  const [customLanguageModel, setCustomLanguageModel] = useState(
    () => resolveModelState(initialMode?.languageModelID, LANGUAGE_MODEL_IDS)[1],
  );
  const [realtimeOutput, setRealtimeOutput] = useState(initialMode?.realtimeOutput ?? false);
  const [modeType, setModeType] = useState(initialType);
  const [languageModelEnabled, setLanguageModelEnabled] = useState(
    initialMode?.languageModelEnabled ?? supportsLanguageModelForType(initialType),
  );
  const [languageModelTouched, setLanguageModelTouched] = useState(false);

  const effectiveVoiceModelID = voiceModel === CUSTOM_VALUE ? customVoiceModel : voiceModel;
  const realtimeSupported = supportsRealtime(effectiveVoiceModelID);
  const llmSupported = supportsLanguageModelForType(modeType);

  function handleTypeChange(value: string) {
    setModeType(value);
    if (!supportsLanguageModelForType(value)) {
      setLanguageModelEnabled(false);
    } else if (!languageModelTouched && initialMode?.languageModelEnabled === undefined) {
      setLanguageModelEnabled(true);
    }
  }

  function handleLanguageModelEnabledChange(value: boolean) {
    setLanguageModelTouched(true);
    setLanguageModelEnabled(value);
  }

  function handleVoiceModelChange(value: string) {
    setVoiceModel(value);
    const effective = value === CUSTOM_VALUE ? customVoiceModel : value;
    if (!supportsRealtime(effective)) {
      setRealtimeOutput(false);
    }
  }

  function handleCustomVoiceModelChange(value: string) {
    setCustomVoiceModel(value);
    if (voiceModel === CUSTOM_VALUE && !supportsRealtime(value)) {
      setRealtimeOutput(false);
    }
  }

  return (
    <Form isLoading={isLoading} actions={actions ?? <ActionPanel></ActionPanel>}>
      <Form.TextField
        id="name"
        title="Name"
        placeholder="e.g. Meeting Notes"
        value={name}
        onChange={setName}
        info="The display name of the mode as shown in Superwhisper."
      />

      <Form.TextField
        id="description"
        title="Description"
        placeholder="Optional short description"
        defaultValue={initialMode?.description ?? ""}
      />

      <Form.Dropdown id="type" title="Type" value={modeType} onChange={handleTypeChange}>
        {MODE_TYPES.map((t) => {
          const iconByType: Record<string, Icon> = {
            voice: Icon.Microphone,
            message: Icon.SpeechBubble,
            email: Icon.Envelope,
            note: Icon.Document,
            custom: Icon.Gear,
            super: Icon.Stars,
          };
          return (
            <Form.Dropdown.Item
              key={t}
              value={t}
              title={t.charAt(0).toUpperCase() + t.slice(1)}
              icon={iconByType[t] ?? Icon.Circle}
            />
          );
        })}
      </Form.Dropdown>

      <Form.Separator />

      {modeType === "custom" && (
        <>
          <Form.TextArea
            id="prompt"
            title="Prompt"
            placeholder="Instructions for the language model when processing your dictation…"
            defaultValue={initialMode?.prompt ?? ""}
            enableMarkdown
            info="The system prompt that shapes how Superwhisper processes your dictation."
          />
          <Form.Separator />
        </>
      )}

      <Form.Dropdown id="voiceModelID" title="Voice Model" value={voiceModel} onChange={handleVoiceModelChange}>
        {VOICE_MODEL_IDS.map((m) => (
          <Form.Dropdown.Item key={m} value={m} title={getModelDisplayName(m, "voice")} icon={getModelIcon(m)} />
        ))}
        <Form.Dropdown.Item value={CUSTOM_VALUE} title="Custom…" icon={Icon.Pencil} />
      </Form.Dropdown>
      {voiceModel === CUSTOM_VALUE && (
        <Form.TextField
          id="customVoiceModelID"
          title="Custom Voice Model ID"
          placeholder="e.g. large-v3"
          value={customVoiceModel}
          onChange={handleCustomVoiceModelChange}
        />
      )}

      <Form.Checkbox
        id="languageModelEnabled"
        title="Language Model"
        label={llmSupported ? "Enable LLM post-processing" : "LLM post-processing unavailable for this mode type"}
        value={languageModelEnabled}
        onChange={handleLanguageModelEnabledChange}
        info={
          llmSupported
            ? "When enabled, the language model refines the transcribed text using the prompt."
            : "Voice-to-text mode does not use LLM post-processing."
        }
      />

      {llmSupported && languageModelEnabled && (
        <Form.Dropdown id="languageModelID" title="LLM Model" value={languageModel} onChange={setLanguageModel}>
          {LANGUAGE_MODEL_IDS.filter((m) => m !== "").map((m) => (
            <Form.Dropdown.Item key={m} value={m} title={getModelDisplayName(m, "language")} icon={getModelIcon(m)} />
          ))}
          <Form.Dropdown.Item value="" title="(none)" />
          <Form.Dropdown.Item value={CUSTOM_VALUE} title="Custom…" icon={Icon.Pencil} />
        </Form.Dropdown>
      )}
      {llmSupported && languageModelEnabled && languageModel === CUSTOM_VALUE && (
        <Form.TextField
          id="customLanguageModelID"
          title="Custom LLM Model ID"
          placeholder="e.g. claude-sonnet-4-6"
          value={customLanguageModel}
          onChange={setCustomLanguageModel}
        />
      )}

      <Form.Dropdown id="language" title="Language" defaultValue={initialMode?.language ?? "auto"}>
        {MODE_LANGUAGES.map((l) => (
          <Form.Dropdown.Item key={l} value={l} title={LANGUAGE_LABELS[l] || l} />
        ))}
      </Form.Dropdown>

      <Form.Separator />

      <Form.Description text="Behavior" />
      <Form.Checkbox
        id="translateToEnglish"
        title=""
        label="Translate to English"
        defaultValue={initialMode?.translateToEnglish ?? false}
      />
      <Form.Checkbox
        id="realtimeOutput"
        title=""
        label={realtimeSupported ? "Realtime output" : "Realtime output (unavailable for this model)"}
        value={realtimeOutput}
        onChange={setRealtimeOutput}
        info={
          realtimeSupported
            ? "Show transcription live while recording."
            : "The selected voice model does not support live transcription."
        }
      />
      <Form.Checkbox
        id="diarize"
        title=""
        label="Separate speakers (diarization)"
        defaultValue={initialMode?.diarize ?? false}
      />

      <Form.Dropdown
        id="playbackBehavior"
        title="Media Playback"
        defaultValue={initialMode?.playbackBehavior ?? "keep"}
      >
        {PLAYBACK_BEHAVIORS.map((b) => (
          <Form.Dropdown.Item key={b} value={b} title={PLAYBACK_BEHAVIOR_LABELS[b] || b} />
        ))}
      </Form.Dropdown>

      <Form.Separator />

      <Form.Description text="Context Sources" />
      <Form.Checkbox
        id="contextFromSelection"
        title=""
        label="Use selected text"
        defaultValue={initialMode?.contextFromSelection ?? true}
      />
      <Form.Checkbox
        id="contextFromClipboard"
        title=""
        label="Use clipboard"
        defaultValue={initialMode?.contextFromClipboard ?? false}
      />
      <Form.Checkbox
        id="contextFromActiveApplication"
        title=""
        label="Use active application"
        defaultValue={initialMode?.contextFromActiveApplication ?? true}
      />

      <Form.Separator />

      <Form.Description text="Activation" />
      <Form.TagPicker
        id="activationApps"
        title="Apps"
        placeholder="Add app names to activate this mode automatically"
        defaultValue={initialMode?.activationApps?.map(String) ?? []}
        info="When these apps are active, Superwhisper can switch to this mode automatically."
      />
      <Form.TagPicker
        id="activationSites"
        title="Sites"
        placeholder="Add website domains to activate this mode automatically"
        defaultValue={initialMode?.activationSites?.map(String) ?? []}
        info="When these websites are active, Superwhisper can switch to this mode automatically."
      />

      <Form.Separator />

      <Form.Description text="Advanced Settings" />
      <Form.Description text="Recording Shortcut" />
      <Form.Checkbox id="shortcutControl" title="" label="Ctrl" value={shortcutControl} onChange={setShortcutControl} />
      <Form.Checkbox id="shortcutShift" title="" label="Shift" value={shortcutShift} onChange={setShortcutShift} />
      <Form.Checkbox id="shortcutAlt" title="" label="Alt" value={shortcutAlt} onChange={setShortcutAlt} />
      <Form.Checkbox id="shortcutSuper" title="" label="Windows" value={shortcutSuper} onChange={setShortcutSuper} />
      <Form.Dropdown
        id="shortcutKey"
        title="Shortcut Key"
        value={shortcutKey}
        onChange={setShortcutKey}
        info="Optional keyboard shortcut to start a recording in this specific mode."
      >
        <Form.Dropdown.Item value="" title="None" />
        {SHORTCUT_KEYS.map((key) => (
          <Form.Dropdown.Item key={key} value={key} title={shortcutKeyTitle(key)} />
        ))}
        <Form.Dropdown.Item value={CUSTOM_SHORTCUT_KEY} title="Custom..." icon={Icon.Pencil} />
      </Form.Dropdown>
      {shortcutKey === CUSTOM_SHORTCUT_KEY && (
        <Form.TextField
          id="customShortcutKey"
          title="Custom Shortcut Key"
          placeholder="e.g. Digit9, KeyR, F5"
          value={customShortcutKey}
          onChange={setCustomShortcutKey}
        />
      )}
      <Form.Checkbox
        id="useSystemAudio"
        title=""
        label="Record from system audio"
        defaultValue={initialMode?.useSystemAudio ?? false}
      />
      <Form.Dropdown
        id="autoPaste"
        title="Auto-Paste"
        defaultValue={initialMode?.autoPaste === true ? "on" : initialMode?.autoPaste === false ? "off" : "default"}
      >
        <Form.Dropdown.Item value="default" title="Use app default" />
        <Form.Dropdown.Item value="on" title="On" />
        <Form.Dropdown.Item value="off" title="Off" />
      </Form.Dropdown>
      <Form.Checkbox
        id="autocapitalizeInsert"
        title=""
        label="Auto-capitalize"
        defaultValue={initialMode?.autocapitalizeInsert ?? false}
      />
    </Form>
  );
}
