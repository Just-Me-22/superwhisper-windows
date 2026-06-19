# Superwhisper for Raycast on Windows

A Windows-focused Raycast extension for controlling [Superwhisper](https://superwhisper.com) without leaving Raycast. It can toggle recording, switch modes, create and edit modes, open Superwhisper, and search past recordings from Superwhisper's local database.

This extension is designed for people using Raycast on Windows together with the Windows build of Superwhisper. It works directly with Superwhisper's local app data and uses small bundled Windows helpers for fast global-hotkey automation.

## Features

### Toggle Recording

Start or stop a Superwhisper recording from Raycast.

- Uses Superwhisper's configured global recording shortcut.
- Supports an optional Raycast preference override, for example `End` or `Control+Shift+Space`.
- Uses a tiny bundled `SendHotkey.exe` helper for a faster response than launching PowerShell for every toggle.
- Checks whether Superwhisper is already running before sending the hotkey.
- Launches Superwhisper if it is not running, then asks you to run the command again to start recording.

### Switch Active Mode

Switch the active Superwhisper mode from a Raycast list.

- Reads the mode order from Superwhisper's `settings.json`.
- Shows custom file-backed modes and built-in modes.
- Uses the running Superwhisper mode selector when possible.
- Includes a compiled `SwitchMode.exe` helper for faster UI automation than PowerShell.
- Falls back to writing the active mode preference when a live switch cannot be confirmed.

### Create Mode

Create a new Superwhisper mode from a Raycast form.

- Supports mode name, description, type, prompt, transcription model, language model, spoken language, context sources, playback behavior, and advanced options.
- Generates a safe unique mode key.
- Writes the mode JSON under Superwhisper's local modes directory.
- Registers the new mode in Superwhisper's `modeKeys` list.
- Tries a live save/apply path first, then falls back to relaunching Superwhisper when needed.

### Edit Mode

Edit existing custom modes from Raycast.

- Uses the same shared form as Create Mode.
- Preserves unknown fields from Superwhisper's mode JSON.
- Protects built-in modes from editing or deletion.
- Stops and relaunches Superwhisper when saving edits so the app does not keep using stale cached mode data.
- Supports "Save Changes" and "Save & Apply".
- Includes delete support with a fallback active mode.

### Mode Shortcut Editing

The mode form includes a shortcut editor that does not rely on Raycast capturing modifier-only keypresses.

- Ctrl, Shift, Alt, and Windows are selectable checkboxes.
- Shortcut keys are chosen from a dropdown.
- A custom key field is available for advanced keys.
- The saved format matches Superwhisper-style shortcut strings such as `Control+Shift+Space`, `Alt+Digit9`, and `F5`.

### Search Recordings

Browse and search Superwhisper recordings from Raycast.

- Queries Superwhisper's local SQLite database.
- Supports full-text transcript search through the local FTS table when available.
- Shows recording metadata, transcript text, mode, model, duration, and timestamps.
- Opens the recording folder.
- Opens the recorded audio with the default Windows audio app.

### Recent Recordings

Quickly view recent Superwhisper recordings without typing a search query.

### Open Superwhisper

Launch or focus Superwhisper from Raycast.

- Opens Superwhisper if it is closed.
- Focuses the running app when possible.
- Includes restart/reload helpers used by mode workflows.

## Commands

| Command | Mode | Description |
| --- | --- | --- |
| Toggle Recording | No view | Starts or stops recording with Superwhisper's global hotkey. |
| Switch Active Mode | View | Lists modes and switches the active one. |
| Create Mode | View | Creates a new mode and can apply it immediately. |
| Edit Mode | View | Edits or deletes custom modes. |
| Search Recordings | View | Searches previous recordings and transcripts. |
| Recent Recordings | View | Shows recent recordings. |
| Open Superwhisper | No view | Opens, focuses, or reloads Superwhisper. |

## Requirements

- Windows.
- Raycast for Windows.
- Superwhisper for Windows.
- Node.js and npm for local development.

The extension reads and writes Superwhisper's local data files. It expects Superwhisper's Tauri app data directory to exist under:

```text
%LOCALAPPDATA%\com.superwhisper.app
```

## Installation for Development

Clone the repository:

```powershell
git clone https://github.com/Just-Me-22/superwhisper-windows.git
cd superwhisper-windows
```

Install dependencies:

```powershell
npm install
```

Run the extension in Raycast development mode:

```powershell
npm run dev
```

Build the extension:

```powershell
npm run build
```

Lint the extension:

```powershell
npm run lint
```

## Raycast Preferences

### Superwhisper Path

Optional custom path to `Superwhisper.exe`.

Leave this empty unless auto-detection fails. The extension checks common install locations such as:

```text
%LOCALAPPDATA%\superwhisper\Superwhisper.exe
%LOCALAPPDATA%\Superwhisper\Superwhisper.exe
%LOCALAPPDATA%\Programs\superwhisper\Superwhisper.exe
%PROGRAMFILES%\superwhisper\Superwhisper.exe
```

### Toggle Recording Shortcut

Optional override for the shortcut used by the Toggle Recording command.

If empty, the extension reads Superwhisper's `toggleRecordingShortcut` from `preferences.json`. If that is missing, it falls back to `End`.

Examples:

```text
End
F5
Alt+Digit9
Control+Shift+Space
```

## Supported Shortcut Syntax

The shortcut parser accepts both Superwhisper-style key names and common aliases.

Modifiers:

```text
Control
Ctrl
Shift
Alt
Super
Win
Windows
Meta
```

Keys:

```text
F1..F24
Digit0..Digit9
KeyA..KeyZ
0..9
A..Z
Space
Enter
Escape
Tab
Backspace
Delete
Home
End
PageUp
PageDown
ArrowUp
ArrowDown
ArrowLeft
ArrowRight
Numpad0..Numpad9
```

## How Superwhisper Data Is Stored

Superwhisper stores local data under:

```text
%LOCALAPPDATA%\com.superwhisper.app
```

Important files and folders:

| Data | Path |
| --- | --- |
| Mode definitions | `modes\<mode-key>.json` |
| Mode order | `settings\settings.json` |
| Active mode and hotkeys | `preferences.json` |
| Recordings database | `database\superwhisper.sqlite` |
| Recording files | `recordings\<recording-folder>\` |
| Recording metadata | `recordings\<recording-folder>\meta.json` |
| Recording audio | `recordings\<recording-folder>\Output.wav` |

## How Mode Changes Work

Superwhisper caches mode data while it is running. Writing a mode JSON file is not always enough for the app to immediately use changed model, prompt, or shortcut fields.

This extension handles that in different ways depending on the workflow:

- Creating a mode first tries a live update path.
- Creating and applying a mode falls back to stopping and relaunching Superwhisper if the live path cannot be confirmed.
- Editing a mode stops Superwhisper before writing the edited JSON, then relaunches it. This prevents Superwhisper from keeping stale cached fields or writing old mode data back over the file.
- Switching a mode tries the running mode selector first, then falls back to writing `activeMode` to preferences.

## Bundled Windows Helpers

The extension includes small Windows executables under `assets/bin`.

| Helper | Purpose |
| --- | --- |
| `SendHotkey.exe` | Sends global keyboard shortcuts quickly for Toggle Recording. |
| `SwitchMode.exe` | Opens Superwhisper's mode selector and invokes a mode button through UI Automation. |
| `sqlite3.exe` | Queries Superwhisper's local recordings database. |

The C# source for the custom helpers is included next to the executables.

Rebuild `SendHotkey.exe` manually:

```powershell
& "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /target:exe /out:assets\bin\SendHotkey.exe assets\bin\SendHotkey.cs
```

Rebuild `SwitchMode.exe` manually:

```powershell
& "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /target:exe /r:UIAutomationClient.dll /r:UIAutomationTypes.dll /out:assets\bin\SwitchMode.exe assets\bin\SwitchMode.cs
```

## Architecture

```text
src/
  components/
    mode-form.tsx              Shared create/edit mode form
    recording-detail-view.tsx  Recording detail UI
  utils/
    app-control.ts             Superwhisper launch/restart helpers
    constants.ts               Model IDs, language IDs, VK codes, labels
    file-operations.ts         Safe JSON/file writes with retry
    formatters.ts              Display formatting helpers
    mode-applier.ts            Save/apply/reload mode workflows
    mode-switcher.ts           Live mode switching helpers
    models.ts                  Model display names and icons
    modes-bus.ts               Local mode refresh event bus
    modes.ts                   Mode CRUD and settings integration
    paths.ts                   Superwhisper path and data-dir detection
    preferences.ts             Superwhisper preferences helpers
    recordings.ts              SQLite and recording metadata queries
    shell.ts                   Process, hotkey, and Windows shell helpers
  create-mode.tsx              Create Mode command
  edit-mode.tsx                Edit Mode command
  open-superwhisper.ts         Open Superwhisper command
  recent-recordings.tsx        Recent Recordings command
  search-recordings.tsx        Search Recordings command
  switch-mode.tsx              Switch Active Mode command
  toggle-recording.ts          Toggle Recording command
```

## Troubleshooting

### Toggle Recording is slow

The current implementation uses `SendHotkey.exe` for the common path. If it becomes slow, check whether antivirus or Windows security policy is delaying small local executables.

The command falls back to PowerShell if the helper is missing.

### Toggle Recording does nothing

Check these items:

- Superwhisper has a global toggle-recording shortcut configured.
- The shortcut in Raycast preferences matches Superwhisper's shortcut if you are using an override.
- No other app is intercepting the same shortcut.
- Superwhisper is allowed to register global hotkeys.

### Mode edits do not appear in Superwhisper

Use Edit Mode and save again. The extension should stop and relaunch Superwhisper for edits because live mode definitions are cached by the app.

### A mode does not switch live

Open Superwhisper once, then try again. The live mode switcher uses Superwhisper's mode selector overlay and needs the app to be running.

### Recordings do not show up

Make sure Superwhisper has created recordings and that the local database exists:

```text
%LOCALAPPDATA%\com.superwhisper.app\database\superwhisper.sqlite
```

## Preparing for a Raycast Store or Personal Store

Before publishing:

1. Run `npm run lint`.
2. Run `npm run build`.
3. Confirm `package.json` metadata, command titles, icons, and descriptions.
4. Test each command in Raycast development mode with `npm run dev`.
5. Verify the bundled Windows helpers are intentional and documented.
6. Confirm no local Superwhisper data, recordings, secrets, or generated cache files are committed.

## Development Notes

- `node_modules` is ignored.
- `raycast-env.d.ts` is ignored because Raycast regenerates it.
- The extension intentionally keeps Windows-specific behavior in helper utilities instead of scattering PowerShell or Win32 calls through command files.
- Mode writes preserve unknown fields so newer Superwhisper mode JSON fields are not removed by this extension.

## License

MIT
