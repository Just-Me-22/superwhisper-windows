/**
 * Shell execution utilities for PowerShell, CMD, and global key simulation
 * Centralizes Windows process execution, registry queries, and hotkey sending
 */

import { spawn } from "child_process";
import * as path from "path";
import * as fs from "fs";
import * as os from "os";
import { VIRTUAL_KEY_CODES, SHELL_TIMEOUT_MS } from "./constants";

/**
 * Escape a string for safe use in PowerShell single-quoted strings
 * PowerShell escaping: replace ' with ''
 */
export function escapePowerShellString(input: string): string {
  return input.replace(/'/g, "''");
}

/**
 * Escape a string for safe use in CMD double-quoted strings
 * CMD escaping: replace " with ""
 */
export function escapeCmdString(input: string): string {
  return input.replace(/"/g, '""');
}

/**
 * Execute a PowerShell command and return stdout
 * Rejects on non-zero exit codes with stderr (or stdout) as the message
 */
export function execPowerShell(command: string, timeoutMs: number = SHELL_TIMEOUT_MS): Promise<string> {
  return new Promise((resolve, reject) => {
    const ps = spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", command], {
      stdio: ["pipe", "pipe", "pipe"],
    });

    let output = "";
    let errorOutput = "";
    let settled = false;

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      try {
        ps.kill();
      } catch {
        // Ignore
      }
      reject(new Error(`PowerShell timed out after ${timeoutMs}ms`));
    }, timeoutMs);

    ps.stdout?.on("data", (data) => {
      output += data.toString();
    });

    ps.stderr?.on("data", (data) => {
      errorOutput += data.toString();
    });

    ps.on("close", (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      const stdout = output.trim();
      const stderr = errorOutput.trim();

      if (code === 0) {
        resolve(stdout);
        return;
      }
      reject(new Error(stderr || stdout || `PowerShell exited with code ${code ?? "unknown"}`));
    });

    ps.on("error", (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(err instanceof Error ? err : new Error("Failed to start PowerShell process"));
    });
  });
}

interface ScriptResult {
  stdout: string;
  stderr: string;
  code: number | null;
}

function runProcess(command: string, args: string[], timeoutMs = SHELL_TIMEOUT_MS): Promise<ScriptResult> {
  return new Promise((resolve) => {
    const child = spawn(command, args, {
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true,
    });

    let stdout = "";
    let stderr = "";
    let settled = false;

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      try {
        child.kill();
      } catch {
        // Ignore
      }
      resolve({ stdout: stdout.trim(), stderr: stderr.trim(), code: null });
    }, timeoutMs);

    child.stdout?.on("data", (data: Buffer) => {
      stdout += data.toString();
    });

    child.stderr?.on("data", (data: Buffer) => {
      stderr += data.toString();
    });

    child.on("close", (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ stdout: stdout.trim(), stderr: stderr.trim(), code });
    });

    child.on("error", () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ stdout: "", stderr: "Failed to start process", code: null });
    });
  });
}

/**
 * Create a temporary PowerShell script file and execute it
 * Useful for complex multi-line scripts (P/Invoke, Add-Type, etc.)
 */
export async function executePowerShellScript(
  scriptContent: string,
  timeoutMs: number = SHELL_TIMEOUT_MS,
): Promise<ScriptResult> {
  const tempDir = os.tmpdir();
  const scriptPath = path.join(tempDir, `sw-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.ps1`);

  try {
    fs.writeFileSync(scriptPath, scriptContent, "utf8");

    return await new Promise<ScriptResult>((resolve) => {
      const ps = spawn("powershell.exe", ["-ExecutionPolicy", "Bypass", "-NoProfile", "-File", scriptPath], {
        stdio: ["pipe", "pipe", "pipe"],
      });

      let stdout = "";
      let stderr = "";
      let settled = false;

      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        try {
          ps.kill();
        } catch {
          // Ignore
        }
        resolve({ stdout: stdout.trim(), stderr: stderr.trim(), code: null });
      }, timeoutMs);

      ps.stdout?.on("data", (data) => {
        stdout += data.toString();
      });

      ps.stderr?.on("data", (data) => {
        stderr += data.toString();
      });

      ps.on("close", (code) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve({ stdout: stdout.trim(), stderr: stderr.trim(), code });
      });

      ps.on("error", () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve({ stdout: "", stderr: "Failed to start PowerShell process", code: null });
      });
    });
  } finally {
    try {
      fs.unlinkSync(scriptPath);
    } catch {
      // Ignore cleanup errors
    }
  }
}

/**
 * Check if a process is running by name (e.g., "Superwhisper")
 */
export async function isProcessRunning(processName: string): Promise<boolean> {
  const imageName = processName.toLowerCase().endsWith(".exe") ? processName : `${processName}.exe`;
  const tasklist = await runProcess("tasklist.exe", ["/FI", `IMAGENAME eq ${imageName}`, "/NH"], 2000);
  if (tasklist.code === 0) {
    return tasklist.stdout.split(/\r?\n/).some((line) => line.trim().toLowerCase().startsWith(imageName.toLowerCase()));
  }

  try {
    const output = await execPowerShell(
      `Get-Process -Name ${processName} -ErrorAction SilentlyContinue | Measure-Object | Select-Object -ExpandProperty Count`,
    );
    return parseInt(output) > 0;
  } catch {
    return false;
  }
}

/**
 * Get the executable path for the first running process with this name.
 */
export async function getProcessPath(processName: string): Promise<string | null> {
  try {
    const output = await execPowerShell(
      `Get-Process -Name ${processName} -ErrorAction SilentlyContinue | Select-Object -First 1 -ExpandProperty Path`,
    );
    return output || null;
  } catch {
    return null;
  }
}

/**
 * Get the path to an executable using the Windows "where" command
 */
export async function getExecutablePath(exeName: string): Promise<string | null> {
  try {
    const output = await execPowerShell(`where.exe ${exeName}`);
    return output ? output.split("\n")[0].trim() : null;
  } catch {
    return null;
  }
}

/**
 * Query Windows Registry for a value using PowerShell
 */
export async function getRegistryValue(hive: string, regPath: string, valueName: string): Promise<string | null> {
  try {
    const psCommand = `
      $regPath = '${escapePowerShellString(hive)}\\${escapePowerShellString(regPath)}'
      $regValue = Get-ItemProperty -Path $regPath -Name '${escapePowerShellString(valueName)}' -ErrorAction SilentlyContinue
      if ($null -ne $regValue) { $regValue.'${escapePowerShellString(valueName)}' }
    `;

    const output = await execPowerShell(psCommand);
    return output || null;
  } catch {
    return null;
  }
}

/**
 * Resolve a Superwhisper shortcut name to a Windows virtual-key code
 * Returns null for unknown key names
 */
export function resolveVirtualKeyCode(keyName: string): number | null {
  if (!keyName) return null;
  const trimmed = keyName.trim();
  if (!trimmed) return null;

  if (trimmed in VIRTUAL_KEY_CODES) return VIRTUAL_KEY_CODES[trimmed];

  const lower = trimmed.toLowerCase();
  for (const [k, v] of Object.entries(VIRTUAL_KEY_CODES)) {
    if (k.toLowerCase() === lower) return v;
  }

  const digitMatch = /^Digit([0-9])$/i.exec(trimmed);
  if (digitMatch) return digitMatch[1].charCodeAt(0);

  const keyMatch = /^Key([A-Z])$/i.exec(trimmed);
  if (keyMatch) return keyMatch[1].toUpperCase().charCodeAt(0);

  const fMatch = /^F(\d{1,2})$/i.exec(trimmed);
  if (fMatch) {
    const n = parseInt(fMatch[1]);
    if (n >= 1 && n <= 24) return 0x6f + n;
  }

  if (/^[A-Z]$/i.test(trimmed)) return trimmed.toUpperCase().charCodeAt(0);
  if (/^[0-9]$/.test(trimmed)) return trimmed.charCodeAt(0);

  return null;
}

export function resolveVirtualKeyCodes(shortcut: string): number[] | null {
  const parts = shortcut.trim().replace(/\s+/g, "").split("+").filter(Boolean);
  if (parts.length === 0) return null;

  const codes = parts.map(resolveVirtualKeyCode);
  if (codes.some((code) => code === null)) return null;
  return codes as number[];
}

function sendHotkeyExePath(): string {
  return path.join(__dirname, "assets", "bin", "SendHotkey.exe");
}

async function sendKeyPressWithExe(vks: number[]): Promise<boolean> {
  return (await sendKeyPressWithExeResult(vks)) === "sent";
}

async function sendKeyPressWithExeResult(
  vks: number[],
  processName?: string,
): Promise<"sent" | "not_running" | "failed"> {
  const exe = sendHotkeyExePath();
  if (!fs.existsSync(exe)) return "failed";

  const args = processName ? ["--process", processName, ...vks.map(String)] : vks.map(String);
  const result = await runProcess(exe, args, 2000);
  if (result.stdout === "OK") return "sent";
  if (result.stdout === "NOT_RUNNING") return "not_running";
  return "failed";
}

/**
 * Simulate a global key press using keybd_event (via P/Invoke)
 * This triggers low-level keyboard hooks and registered global hotkeys,
 * which is how Superwhisper intercepts its recording shortcuts system-wide.
 */
export async function sendKeyPress(keyName: string): Promise<boolean> {
  const vks = resolveVirtualKeyCodes(keyName);
  if (!vks) return false;

  if (await sendKeyPressWithExe(vks)) {
    return true;
  }

  const script = `
$ErrorActionPreference = 'Stop'
Add-Type -Namespace SWInput -Name Kb -MemberDefinition '[DllImport("user32.dll")] public static extern void keybd_event(byte bVk, byte bScan, uint dwFlags, System.IntPtr dwExtraInfo);'
$keys = @(${vks.join(",")})
foreach ($key in $keys) {
  [SWInput.Kb]::keybd_event([byte]$key, 0, 0, [System.IntPtr]::Zero)
}
Start-Sleep -Milliseconds 25
for ($i = $keys.Length - 1; $i -ge 0; $i--) {
  [SWInput.Kb]::keybd_event([byte]$keys[$i], 0, 2, [System.IntPtr]::Zero)
}
Write-Output 'OK'
`;

  try {
    const result = await executePowerShellScript(script);
    return result.code === 0 && result.stderr === "";
  } catch {
    return false;
  }
}

export async function sendKeyPressIfProcessRunning(
  processName: string,
  keyName: string,
): Promise<"sent" | "not_running" | "failed"> {
  const vks = resolveVirtualKeyCodes(keyName);
  if (!vks) return "failed";

  const exeResult = await sendKeyPressWithExeResult(vks, processName);
  if (exeResult !== "failed") return exeResult;

  if (!(await isProcessRunning(processName))) return "not_running";
  return (await sendKeyPress(keyName)) ? "sent" : "failed";
}

/**
 * Launch an executable (detached) with optional arguments.
 * Uses `cmd /c start ""` so Windows GUI apps launch reliably without the
 * synchronous-spawn issues that affect detached + stdio: "ignore" on
 * modern Node/Windows.
 */
export function launchExecutable(exePath: string, args: string[] = []): boolean {
  try {
    const child = spawn("cmd.exe", ["/c", "start", "", exePath, ...args], {
      detached: true,
      stdio: "ignore",
      windowsHide: true,
    });
    child.on("error", () => {
      // Swallow async spawn errors (e.g. ENOENT) so they don't crash the extension
    });
    child.unref();
    return true;
  } catch {
    return false;
  }
}

/**
 * Open a URL using the registered Windows handler (e.g. superwhisper:// URLs)
 * Uses PowerShell Start-Process for reliable shell-protocol invocation
 */
export async function openUrlScheme(url: string): Promise<boolean> {
  try {
    await execPowerShell(`Start-Process '${escapePowerShellString(url)}'`);
    return true;
  } catch {
    // Fallback: cmd start
    try {
      const escaped = escapeCmdString(url);
      spawn("cmd.exe", ["/c", "start", "", `"${escaped}"`], { detached: true, stdio: "ignore" }).unref();
      return true;
    } catch {
      return false;
    }
  }
}

/**
 * Bring an existing process to the foreground by name
 * Uses the Win32 API to activate the main window of the first matching process
 */
export async function focusProcess(processName: string): Promise<boolean> {
  const script = `
$ErrorActionPreference = 'Stop'
Add-Type -Namespace SWFocus -Name Win -MemberDefinition '
[DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
[DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
[DllImport("user32.dll")] public static extern IntPtr FindWindow(string lpClassName, string lpWindowName);
'
$proc = Get-Process -Name '${escapePowerShellString(processName)}' -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1
if ($null -ne $proc) {
  [SWFocus.Win]::ShowWindow($proc.MainWindowHandle, 9) | Out-Null
  [SWFocus.Win]::SetForegroundWindow($proc.MainWindowHandle) | Out-Null
  Write-Output 'OK'
} else {
  Write-Output 'NOPROC'
}
`;
  try {
    const result = await executePowerShellScript(script);
    return result.stdout === "OK";
  } catch {
    return false;
  }
}

/**
 * Terminate all processes matching a name
 */
export async function terminateProcess(processName: string): Promise<boolean> {
  try {
    await execPowerShell(
      `Get-Process -Name ${processName} -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue`,
    );
    return true;
  } catch {
    return false;
  }
}

/**
 * Open a folder in Windows Explorer
 */
export function openPathInExplorer(folderPath: string): boolean {
  try {
    if (!fs.existsSync(folderPath)) return false;
    spawn("explorer.exe", [folderPath], { detached: true, stdio: "ignore" }).unref();
    return true;
  } catch {
    return false;
  }
}

/**
 * Open a file with its default application via the Windows "start" command
 */
export function openFileWithDefaultApp(filePath: string): boolean {
  try {
    if (!fs.existsSync(filePath)) return false;
    const escaped = escapeCmdString(filePath);
    spawn("cmd.exe", ["/c", "start", "", `"${escaped}"`], { detached: true, stdio: "ignore" }).unref();
    return true;
  } catch {
    return false;
  }
}
