/**
 * Global constants for the Superwhisper Windows extension
 * Centralizes all magic numbers, paths, and lookup tables to reduce duplication
 */

// Caching
export const CACHE_TTL_MS = 60000;

// File operations (copy-modify-replace strategy to avoid app locks)
export const MAX_FILE_REPLACE_ATTEMPTS = 5;
export const INITIAL_RETRY_DELAY_MS = 50;
export const RETRY_DELAY_BASE_MS = 100;

// Recordings query limits
export const RECORDINGS_MAX_RESULTS = 500;
export const RECORDINGS_DETAIL_MAX_RESULTS = 1000;

// Virtual key codes for global hotkey simulation via keybd_event
export const VIRTUAL_KEY_CODES: Record<string, number> = {
  Backspace: 0x08,
  Tab: 0x09,
  Enter: 0x0d,
  Return: 0x0d,
  Shift: 0x10,
  Control: 0x11,
  Ctrl: 0x11,
  Alt: 0x12,
  Menu: 0x12,
  Super: 0x5b,
  Meta: 0x5b,
  Win: 0x5b,
  Windows: 0x5b,
  Pause: 0x13,
  Capital: 0x14,
  CapsLock: 0x14,
  Escape: 0x1b,
  Esc: 0x1b,
  Space: 0x20,
  PageUp: 0x21,
  PageDown: 0x22,
  End: 0x23,
  Home: 0x24,
  Left: 0x25,
  ArrowLeft: 0x25,
  Up: 0x26,
  ArrowUp: 0x26,
  Right: 0x27,
  ArrowRight: 0x27,
  Down: 0x28,
  ArrowDown: 0x28,
  Insert: 0x2d,
  Delete: 0x2e,
  Backquote: 0xc0,
  Quote: 0xde,
  Minus: 0xbd,
  Plus: 0xbb,
  Equal: 0xbb,
  LeftBracket: 0xdb,
  RightBracket: 0xdd,
  Backslash: 0xdc,
  Semicolon: 0xba,
  Comma: 0xbc,
  Period: 0xbe,
  Slash: 0xbf,
  Numpad0: 0x60,
  Numpad1: 0x61,
  Numpad2: 0x62,
  Numpad3: 0x63,
  Numpad4: 0x64,
  Numpad5: 0x65,
  Numpad6: 0x66,
  Numpad7: 0x67,
  Numpad8: 0x68,
  Numpad9: 0x69,
  Multiply: 0x6a,
  Add: 0x6b,
  Subtract: 0x6d,
  Decimal: 0x6e,
  Divide: 0x6f,
  F1: 0x70,
  F2: 0x71,
  F3: 0x72,
  F4: 0x73,
  F5: 0x74,
  F6: 0x75,
  F7: 0x76,
  F8: 0x77,
  F9: 0x78,
  F10: 0x79,
  F11: 0x7a,
  F12: 0x7b,
  F13: 0x7c,
  F14: 0x7d,
  F15: 0x7e,
  F16: 0x7f,
  F17: 0x80,
  F18: 0x81,
  F19: 0x82,
  F20: 0x83,
  F21: 0x84,
  F22: 0x85,
  F23: 0x86,
  F24: 0x87,
  NumLock: 0x90,
  ScrollLock: 0x91,
};

// Built-in Superwhisper modes that ship with the app (no JSON file on disk)
export const BUILTIN_MODE_NAMES: Record<string, string> = {
  "voice-to-text": "Voice to Text",
  message: "Message",
  super: "Super",
  voice: "Voice",
  chat: "Chat",
};

// Voice (transcription) model IDs known to Superwhisper.
// Compiled from the app's database plus the default catalog so users see the
// same models in the extension that they see in Superwhisper itself.
// NOTE: Gemini models are language models only and are NOT listed here.
export const VOICE_MODEL_IDS = [
  // Cloud / API models (generally support realtime)
  "sw-deepgram-nova-2",
  "sw-deepgram-nova-3",
  "sw-deepgram-nova-2-medical",
  "sw-elevenlabs-scribe",
  "sw-ultra-cloud-v1-east",
  "sv-1",
  // Local NVIDIA models
  "nvidia_parakeet-v2_476MB",
  "nvidia_parakeet-v3_494MB",
  "nvidia_parakeet-nemotron-ml-0.6b",
  // Local OpenAI Whisper models (do NOT support realtime)
  "tiny",
  "tiny.en",
  "base",
  "base.en",
  "small",
  "small.en",
  "medium",
  "medium.en",
  "medium-distil",
  "large",
  "large-distil",
  "large-v3",
  "large-v3-turbo",
];

// Human-readable display names for voice models.
export const VOICE_MODEL_DISPLAY_NAMES: Record<string, string> = {
  "sw-deepgram-nova-2": "Deepgram Nova 2",
  "sw-deepgram-nova-3": "Deepgram Nova 3",
  "sw-deepgram-nova-2-medical": "Deepgram Nova Medical",
  "sw-elevenlabs-scribe": "ElevenLabs Scribe",
  "sw-ultra-cloud-v1-east": "Superwhisper Ultra Cloud",
  "sv-1": "S1 Voice",
  "nvidia_parakeet-v2_476MB": "NVIDIA Parakeet (English)",
  "nvidia_parakeet-v3_494MB": "NVIDIA Parakeet (Multilingual)",
  "nvidia_parakeet-nemotron-ml-0.6b": "NVIDIA Parakeet Real-time",
  tiny: "Whisper Tiny",
  "tiny.en": "Whisper Tiny (English)",
  base: "Whisper Base",
  "base.en": "Whisper Base (English)",
  small: "Whisper Small",
  "small.en": "Whisper Small (English)",
  medium: "Whisper Medium",
  "medium.en": "Whisper Medium (English)",
  "medium-distil": "Whisper Medium Distilled",
  large: "Whisper Large",
  "large-distil": "Whisper Large Distilled",
  "large-v3": "Whisper Large v3",
  "large-v3-turbo": "Whisper Large v3 Turbo",
};

// Language (LLM) model IDs known to Superwhisper.
// Same approach: DB-discovered models plus the default catalog.
export const LANGUAGE_MODEL_IDS = [
  "",
  // Anthropic Claude
  "sw-claude-4-sonnet",
  "sw-claude-4p5-haiku",
  "sw-claude-4p5-sonnet",
  "claude-sonnet-4-6",
  // OpenAI GPT
  "sw-gpt-3.5-turbo",
  "sw-gpt-4.1",
  "sw-gpt-4.1-mini",
  "sw-gpt-4.1-nano",
  "sw-gpt-4o",
  "sw-gpt-4o-mini",
  "sw-gpt-5",
  "sw-gpt-5-mini",
  "sw-gpt-5-nano",
  "sw-gpt-5.1",
  "gpt-5.2",
  "gpt-5.3-chat-latest",
  "gpt-5.4-mini",
  "gpt-5.4-nano",
  // Google Gemini
  "gemini-3-flash-preview",
  "gemini-3.1-flash-lite-preview",
  // xAI / Grok
  "grok-4-1-fast-non-reasoning",
  // Groq / Llama
  "sw-groq-llama-3-8b",
  "llama-3.2-3B.Q4_K_M",
  // Mistral
  "mistral-7b-instruct-v0.1",
  "mistral-7b-instruct-v0.2.Q4_K_M",
  // Microsoft
  "phi-2.Q4_K_M",
  // Local / bundled
  "sl-1",
  "s1-mini",
  // DeepSeek / Qwen (Ollama-style UUIDs may also appear)
  "f08be05b-a037-44ab-aa1e-c8d8bf6241a0",
  "282c553a-5ed4-4e96-85cf-4942cfe710b5",
  "5bf53df7-47ae-4043-a6d0-8d510d678549",
];

// Human-readable display names for language models.
export const LANGUAGE_MODEL_DISPLAY_NAMES: Record<string, string> = {
  "sw-claude-4-sonnet": "Claude 4 Sonnet",
  "sw-claude-4p5-haiku": "Claude 4.5 Haiku",
  "sw-claude-4p5-sonnet": "Claude 4.5 Sonnet",
  "claude-sonnet-4-6": "Claude Sonnet 4.6",
  "sw-gpt-3.5-turbo": "GPT-3.5 Turbo",
  "sw-gpt-4.1": "GPT-4.1",
  "sw-gpt-4.1-mini": "GPT-4.1 Mini",
  "sw-gpt-4.1-nano": "GPT-4.1 Nano",
  "sw-gpt-4o": "GPT-4o",
  "sw-gpt-4o-mini": "GPT-4o Mini",
  "sw-gpt-5": "GPT-5",
  "sw-gpt-5-mini": "GPT-5 Mini",
  "sw-gpt-5-nano": "GPT-5 Nano",
  "sw-gpt-5.1": "GPT-5.1",
  "gpt-5.2": "GPT-5.2",
  "gpt-5.3-chat-latest": "GPT-5.3 Instant",
  "gpt-5.4-mini": "GPT-5.4 Mini",
  "gpt-5.4-nano": "GPT-5.4 Nano",
  "gemini-3-flash-preview": "Gemini 3.0 Flash",
  "gemini-3.1-flash-lite-preview": "Gemini 3.1 Flash Lite",
  "grok-4-1-fast-non-reasoning": "Grok 4.1 Fast",
  "sw-groq-llama-3-8b": "Groq Llama 3 8B",
  "llama-3.2-3B.Q4_K_M": "Llama 3.2 (Local)",
  "mistral-7b-instruct-v0.1": "Mistral 7B v0.1",
  "mistral-7b-instruct-v0.2.Q4_K_M": "Mistral 7B v0.2",
  "phi-2.Q4_K_M": "Phi-2 3B",
  "sl-1": "S1 Language",
  "s1-mini": "S1 Mini",
  "f08be05b-a037-44ab-aa1e-c8d8bf6241a0": "DeepSeek R1 1.5B",
  "282c553a-5ed4-4e96-85cf-4942cfe710b5": "DeepSeek V3.1 671B",
  "5bf53df7-47ae-4043-a6d0-8d510d678549": "Qwen 2.5 Coder 3B",
};

// Mode types exposed in Superwhisper
export const MODE_TYPES = ["voice", "message", "email", "note", "custom", "super"];

// Languages supported by Superwhisper (subset; "auto" lets the app decide)
export const MODE_LANGUAGES = [
  "auto",
  "en",
  "en-UK",
  "es",
  "fr",
  "de",
  "it",
  "pt",
  "nl",
  "pl",
  "ru",
  "ja",
  "ko",
  "zh",
  "zh-TW",
  "ar",
  "hi",
];

// Human-readable labels for the spoken-language dropdown.
export const LANGUAGE_LABELS: Record<string, string> = {
  auto: "Auto-detect",
  en: "English",
  "en-UK": "English (British)",
  es: "Spanish",
  fr: "French",
  de: "German",
  it: "Italian",
  pt: "Portuguese",
  nl: "Dutch",
  pl: "Polish",
  ru: "Russian",
  ja: "Japanese",
  ko: "Korean",
  zh: "Chinese",
  "zh-TW": "Chinese (Traditional)",
  ar: "Arabic",
  hi: "Hindi",
};

// Playback behaviors for media while recording.
// Matches the options Superwhisper exposes in its UI.
export const PLAYBACK_BEHAVIORS = ["keep", "play", "pause", "lower", "mute"];

export const PLAYBACK_BEHAVIOR_LABELS: Record<string, string> = {
  keep: "Keep (no change)",
  play: "Play",
  pause: "Pause",
  lower: "Lower volume",
  mute: "Mute",
};

// Superwhisper executable candidate paths (relative to LOCALAPPDATA / install root)
export const SUPERWHISPER_EXE_PATHS = ["superwhisper", "Superwhisper.exe"];

// Superwhisper data directory (Tauri app data)
export const SUPERWHISPER_APP_ID = "com.superwhisper.app";

// SQLite3 binary locations (bundled with this extension)
export const SQLITE3_PATHS = ["assets/bin/sqlite3.exe", "assets/sqlite3.exe", "bin/sqlite3.exe"];

// Default timeout for shell operations
export const SHELL_TIMEOUT_MS = 30000;
