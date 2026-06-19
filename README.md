# Superwhisper for Raycast (Windows)

Control [Superwhisper](https://superwhisper.com) on Windows directly from Raycast — toggle recordings, create and edit dictation modes, switch the active mode, and browse past recordings.

## Features

- **Toggle Recording** — Start or stop a Superwhisper recording by simulating its configured global hotkey (reads `toggleRecordingShortcut` from Superwhisper's preferences; overridable in extension preferences). Launches Superwhisper if it isn't running.
- **Switch Active Mode** — List all modes and set the active one (writes `activeMode` to `preferences.json`). Includes a "Set Active & Restart" action to apply the change immediately.
- **Create Mode** — A full form to create a new mode (name, type, prompt, voice/LLM models, language, context sources, behavior toggles). Generates a unique key, writes the mode JSON, and registers it in `settings.json`'s `modeKeys`.
- **Edit Mode** — List modes, then edit any file-backed mode in the same form, preserving all fields verbatim (only form-exposed fields change). Built-in modes are protected. Includes delete.
- **Search Recordings** — Browse and full-text search past recordings (transcript, mode, model) via Superwhisper's SQLite database. Detail panel shows the full transcript, segments, and metadata; actions to play the audio and open the recording folder.
- **Open Superwhisper** — Focus the running app, or launch it.

## How it works

Superwhisper stores its data under `%LOCALAPPDATA%\com.superwhisper.app`:

| What | Where |
| --- | --- |
| Mode definitions | `modes\<key>.json` (one file per mode) |
| Mode order & favorites | `settings\settings.json` (`modeKeys`) |
| Active mode & hotkeys | `preferences.json` |
| Recordings index | `database\superwhisper.sqlite` (with `recording_fts` for full-text search) |
| Recording transcripts | `recordings\<folder>\meta.json` + `Output.wav` |

This extension reads/writes those files using a **copy-modify-replace** strategy to avoid locking the live app, and uses `keybd_event` (via a PowerShell P/Invoke) to trigger Superwhisper's global hotkeys. A bundled `sqlite3.exe` queries the recordings database (copied to temp to avoid WAL locks).

## Installation

1. Open the project in a terminal.
2. `npm install`
3. `npm run dev` (to develop in Raycast) or `npm run build` (to build).

## Preferences

- **Superwhisper Path** — Custom path to `Superwhisper.exe`. Leave empty to auto-detect (checks `%LOCALAPPDATA%\superwhisper\`, the registry, and PATH).
- **Toggle Recording Shortcut** — Override the hotkey used by "Toggle Recording" (e.g. `End`). Leave empty to read it from Superwhisper's preferences.

## Notes

- After creating, editing, or switching a mode, **restart Superwhisper** (use the "…& Restart" action) to guarantee the change is picked up immediately. The app may hot-reload some changes, but a restart is the reliable path.
- Built-in modes (`voice-to-text`, `message`, `super`, …) ship with the app and have no JSON file on disk — they can be set active but not edited or deleted.
- "Toggle Recording" works by simulating the configured global hotkey system-wide, so Superwhisper must have its shortcut configured and the global hotkey enabled.

## Architecture

The extension follows a layered utility architecture to eliminate duplication:

```
src/
├─ utils/
│  ├─ constants.ts       — VK codes, model IDs, path constants
│  ├─ formatters.ts      — duration/date/text formatting
│  ├─ paths.ts           — Superwhisper exe + data dir detection (4-strategy)
│  ├─ shell.ts           — PowerShell exec, keybd_event hotkey sim, process mgmt
│  ├─ file-operations.ts — copy-modify-replace JSON writes with retry
│  ├─ modes.ts           — Mode CRUD (modes/*.json + settings.json modeKeys)
│  ├─ preferences.ts     — activeMode + hotkey read/write
│  ├─ recordings.ts      — SQLite query (FTS) + meta.json detail
│  └─ app-control.ts     — restart/ensure-running helpers
├─ components/
│  └─ mode-form.tsx      — shared mode editor form (create + edit)
├─ toggle-recording.ts
├─ switch-mode.tsx
├─ create-mode.tsx
├─ edit-mode.tsx
├─ search-recordings.tsx
└─ open-superwhisper.ts
```
