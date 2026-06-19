/**
 * Live mode switching via Superwhisper's mode selector overlay
 *
 * Plan B — keyboard-driven switching:
 *   1. Synthesizes the mode-select hotkey (keybd_event) to open the overlay
 *   2. Uses WScript.Shell.SendKeys to type the mode name and press Enter
 *
 * No UI Automation tree scan, no InvokePattern. If Superwhisper's selector
 * supports type-to-filter + Enter-to-confirm, this is much faster than the
 * old hunt-and-click approach. Falls back to preferences.json write if the
 * live switch fails.
 *
 * If Plan B turns out not to work (selector doesn't accept keyboard input),
 * we pivot to Plan C — a compiled C# stub that drives UIA without the
 * PowerShell cold-start penalty.
 */

import * as path from "path";
import { spawn } from "child_process";
import { executePowerShellScript, escapePowerShellString, resolveVirtualKeyCode } from "./shell";
import { getShortcut } from "./preferences";
import { Mode } from "./modes";

/**
 * Virtual-key code for a given key name. We resolve on the TS side so we can
 * embed the numeric VK code in the script (avoids re-running the resolver
 * inside PowerShell on every call).
 */
function vkCodeFor(keyName: string): number | null {
  return resolveVirtualKeyCode(keyName);
}

/**
 * Single PowerShell script that:
 *   1. Synthesizes the mode-select hotkey to open the overlay
 *   2. Waits for the overlay to render and grab focus
 *   3. Sends Ctrl+A, types the mode name, presses Enter
 *
 * All keyboard simulation — no UIA element hunting.
 */
function buildSwitchScript(modeName: string, vkCode: number): string {
  const escapedName = escapePowerShellString(modeName);
  return `
Add-Type -Namespace SWInput -Name Kb -MemberDefinition '[DllImport("user32.dll")] public static extern void keybd_event(byte bVk, byte bScan, uint dwFlags, System.IntPtr dwExtraInfo);'
$ErrorActionPreference = 'Stop'
$modeName = '${escapedName}'
$vk = [byte]${vkCode}
$sendKeyName = $modeName -replace '\\+', '{+}' -replace '\\^', '{^}' -replace '%', '{%}' -replace '~', '{~}' -replace '\\(', '{(}' -replace '\\)', '{)}' -replace '\\{', '{{}' -replace '\\}', '{}}'
[SWInput.Kb]::keybd_event($vk, 0, 0, [System.IntPtr]::Zero) | Out-Null
Start-Sleep -Milliseconds 60
[SWInput.Kb]::keybd_event($vk, 0, 2, [System.IntPtr]::Zero) | Out-Null
Start-Sleep -Milliseconds 150
$wshell = New-Object -ComObject WScript.Shell
$wshell.SendKeys('^a')
Start-Sleep -Milliseconds 40
$wshell.SendKeys($sendKeyName)
Start-Sleep -Milliseconds 40
$wshell.SendKeys('{ENTER}')
Write-Output 'OK'
`;
}

/**
 * Switch the active mode in the running Superwhisper app by driving its
 * mode selector overlay via keyboard simulation.
 *
 * Returns true if the keyboard sequence executed (note: we can't detect
 * whether Superwhisper actually changed modes from the script alone —
 * a false positive is possible if the overlay didn't open).
 */
export async function switchActiveModeLive(mode: Mode): Promise<boolean> {
  if (!mode.name || !mode.name.trim()) {
    return false;
  }

  const shortcut = (await getShortcut("modeSelectShortcut")) ?? "Backquote";
  const vk = vkCodeFor(shortcut);
  if (vk === null) {
    return false;
  }

  const result = await executePowerShellScript(buildSwitchScript(mode.name, vk));
  return result.stdout === "OK";
}

// ---------------------------------------------------------------------------
// Plan C — compiled C# stub (assets/bin/SwitchMode.exe)
// Uses UIA to click the target button. No PowerShell cold-start.
// Swap the export at the bottom to switch between Plan B and Plan C.
// ---------------------------------------------------------------------------

/** Path to the pre-compiled SwitchMode.exe relative to this extension. */
function exePath(): string {
  return path.join(__dirname, "assets", "bin", "SwitchMode.exe");
}

/**
 * Spawn the compiled C# stub and return its stdout.
 * The exe prints OK / NOT_FOUND / BAD_VK / USAGE.
 */
function runExe(modeName: string, vkCode: number): Promise<string> {
  return new Promise((resolve) => {
    const child = spawn(exePath(), [modeName, String(vkCode)], {
      stdio: ["ignore", "pipe", "pipe"],
    });

    let stdout = "";
    child.stdout?.on("data", (data: Buffer) => {
      stdout += data.toString();
    });

    child.on("close", () => {
      resolve(stdout.trim());
    });

    child.on("error", () => {
      resolve("");
    });
  });
}

/**
 * Which strategy to use for live mode switching:
 *   "keys" = Plan B (PowerShell + SendKeys, ~350ms)
 *   "exe"  = Plan C (compiled C# stub, ~100ms)
 */
const SWITCH_STRATEGY: "keys" | "exe" = "exe";

/**
 * Switch active mode using the configured strategy.
 * Change SWITCH_STRATEGY above to flip between Plan B and Plan C.
 */
export async function switchActiveMode(mode: Mode): Promise<boolean> {
  return SWITCH_STRATEGY === "exe" ? switchActiveModeExe(mode) : switchActiveModeLive(mode);
}

/**
 * Force Superwhisper to reload its mode list from disk.
 *
 * Opens the mode selector overlay via its hotkey, waits briefly for
 * Superwhisper to re-scan its modes directory, then presses Escape
 * to close the overlay without changing the active mode.
 *
 * This works because Superwhisper refreshes its mode list whenever
 * the overlay opens. By briefly opening and closing it, we trigger
 * a reload without any visible disruption to the user.
 *
 * Returns true if the open-close sequence was sent successfully
 * (note: like switchActiveModeLive, we can't confirm the overlay
 * actually opened — a false positive is possible).
 */
export async function refreshModesLive(): Promise<boolean> {
  const shortcut = (await getShortcut("modeSelectShortcut")) ?? "Backquote";
  const vk = vkCodeFor(shortcut);
  if (vk === null) return false;

  const vkCode = vk;
  const VK_ESCAPE = 0x1b;

  const script = `
Add-Type -Namespace SWInput -Name Kb -MemberDefinition '[DllImport("user32.dll")] public static extern void keybd_event(byte bVk, byte bScan, uint dwFlags, System.IntPtr dwExtraInfo);'
$ErrorActionPreference = 'Stop'
[SWInput.Kb]::keybd_event([byte]${vkCode}, 0, 0, [System.IntPtr]::Zero) | Out-Null
Start-Sleep -Milliseconds 60
[SWInput.Kb]::keybd_event([byte]${vkCode}, 0, 2, [System.IntPtr]::Zero) | Out-Null
Start-Sleep -Milliseconds 250
[SWInput.Kb]::keybd_event([byte]${VK_ESCAPE}, 0, 0, [System.IntPtr]::Zero) | Out-Null
Start-Sleep -Milliseconds 40
[SWInput.Kb]::keybd_event([byte]${VK_ESCAPE}, 0, 2, [System.IntPtr]::Zero) | Out-Null
Write-Output 'OK'
`;
  try {
    const result = await executePowerShellScript(script);
    return result.stdout === "OK";
  } catch {
    return false;
  }
}

/**
 * Switch the active mode using the compiled C# UIA stub.
 * Faster than Plan B's PowerShell startup (~50ms vs ~300ms),
 * and more robust — it clicks actual UI buttons rather than
 * depending on type-to-filter.
 */
export async function switchActiveModeExe(mode: Mode): Promise<boolean> {
  if (!mode.name || !mode.name.trim()) {
    return false;
  }

  const shortcut = (await getShortcut("modeSelectShortcut")) ?? "Backquote";
  const vk = vkCodeFor(shortcut);
  if (vk === null) {
    return false;
  }

  const stdout = await runExe(mode.name, vk);
  return stdout === "OK";
}
