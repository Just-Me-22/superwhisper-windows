/**
 * File operation utilities with retry logic and copy-modify-replace strategy
 * Handles Superwhisper's file locking by copying to temp, modifying, then replacing
 */

import * as fs from "fs";
import * as path from "path";
import * as os from "os";
import { MAX_FILE_REPLACE_ATTEMPTS, INITIAL_RETRY_DELAY_MS, RETRY_DELAY_BASE_MS } from "./constants";

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Copy a file to a temporary location, returning the temp path
 */
export function createTempFileCopy(srcPath: string, prefix = "sw_"): string {
  const tempDir = process.env.TEMP || process.env.TMP || os.tmpdir();
  const ext = path.extname(srcPath);
  const tempPath = path.join(tempDir, `${prefix}${Date.now()}_${Math.random().toString(36).slice(2, 8)}${ext}`);

  fs.copyFileSync(srcPath, tempPath);
  return tempPath;
}

/**
 * Safely delete a temp file, ignoring errors
 */
export function cleanupTempFile(tempPath: string): void {
  try {
    if (fs.existsSync(tempPath)) {
      fs.unlinkSync(tempPath);
    }
  } catch {
    // Ignore cleanup errors
  }
}

/**
 * Read a file as UTF-8 text, retrying briefly if it is transiently locked
 */
export async function readFileWithRetry(filePath: string, attempts = 3): Promise<string> {
  let lastError: unknown = null;
  for (let attempt = 0; attempt < attempts; attempt++) {
    try {
      return fs.readFileSync(filePath, "utf8");
    } catch (err) {
      lastError = err;
      if (attempt < attempts - 1) await sleep(RETRY_DELAY_BASE_MS * (attempt + 1));
    }
  }
  throw lastError instanceof Error ? lastError : new Error("Failed to read file");
}

/**
 * Read and parse a JSON file. If the file is locked, copy it to temp first.
 */
export async function readJsonFile<T = unknown>(filePath: string): Promise<T> {
  let content: string;
  try {
    content = fs.readFileSync(filePath, "utf8");
  } catch {
    // File may be locked — try copying first
    const tempPath = createTempFileCopy(filePath, "sw_read_");
    try {
      content = fs.readFileSync(tempPath, "utf8");
    } finally {
      cleanupTempFile(tempPath);
    }
  }
  // Strip UTF-8 BOM if present (some apps write JSON with a leading BOM)
  if (content.charCodeAt(0) === 0xfeff) {
    content = content.slice(1);
  }
  return JSON.parse(content) as T;
}

/**
 * Replace a destination file with a source file, retrying on lock errors.
 * Touches the file timestamp afterward so watchers notice the change.
 */
export async function replaceFileSafely(srcPath: string, destPath: string): Promise<boolean> {
  let replaced = false;
  for (let attempt = 0; attempt < MAX_FILE_REPLACE_ATTEMPTS; attempt++) {
    try {
      if (attempt === 0) {
        await sleep(INITIAL_RETRY_DELAY_MS);
      } else {
        await sleep(RETRY_DELAY_BASE_MS * (attempt + 1));
      }
      fs.copyFileSync(srcPath, destPath);
      replaced = true;
      break;
    } catch {
      // Continue to next attempt
    }
  }

  if (replaced) {
    try {
      const now = new Date();
      fs.utimesSync(destPath, now, now);
    } catch {
      // Best-effort timestamp touch
    }
  }

  return replaced;
}

/**
 * Write JSON to a file using copy-modify-replace to avoid locking the live app file.
 * 1. If the target exists, copy it to temp; otherwise create a fresh temp file.
 * 2. Write the new content to the temp file.
 * 3. Replace the target with the temp file (with retries).
 * 4. Clean up the temp file.
 */
export async function writeJsonFileSafely(filePath: string, data: unknown, pretty = true): Promise<void> {
  const dir = path.dirname(filePath);
  ensureDirectoryExists(dir);

  const tempDir = process.env.TEMP || process.env.TMP || os.tmpdir();
  const ext = path.extname(filePath) || ".json";
  const tempPath = path.join(tempDir, `sw_write_${Date.now()}_${Math.random().toString(36).slice(2, 8)}${ext}`);

  try {
    // Seed temp with existing content if the target exists (preserves file handle timing)
    if (fs.existsSync(filePath)) {
      try {
        fs.copyFileSync(filePath, tempPath);
      } catch {
        // If copy fails, just write fresh below
      }
    }

    const json = pretty ? JSON.stringify(data, null, 2) : JSON.stringify(data);
    fs.writeFileSync(tempPath, json, "utf8");

    const replaced = await replaceFileSafely(tempPath, filePath);
    if (!replaced) {
      throw new Error("Could not replace file — Superwhisper may be locking it. Try closing Superwhisper and retry.");
    }
  } finally {
    cleanupTempFile(tempPath);
  }
}

/**
 * Write JSON to a file using a fast direct write. If the file is locked or
 * the write fails, falls back to the safe copy-modify-replace strategy.
 *
 * Use this for mode JSON files where atomicity is not critical — if the
 * write fails mid-way, the mode file may be corrupt, but the user can
 * delete and recreate it.
 *
 * For settings.json (which contains the modeKeys list), prefer
 * writeJsonFileSafely to avoid orphaning modes on partial writes.
 */
export async function writeJsonFileFast(filePath: string, data: unknown, pretty = true): Promise<void> {
  const dir = path.dirname(filePath);
  ensureDirectoryExists(dir);

  try {
    const json = pretty ? JSON.stringify(data, null, 2) : JSON.stringify(data);
    fs.writeFileSync(filePath, json, "utf8");
  } catch {
    // File locked or permission error — fall back to safe write
    await writeJsonFileSafely(filePath, data, pretty);
  }
}

/**
 * Ensure a directory exists, creating it (and parents) if needed
 */
export function ensureDirectoryExists(dirPath: string): void {
  try {
    fs.mkdirSync(dirPath, { recursive: true });
  } catch {
    // Ignore — may already exist or be created concurrently
  }
}

/**
 * Update a file's access/modification timestamps so watchers notice a change.
 */
export function touchFile(filePath: string): void {
  try {
    if (!fs.existsSync(filePath)) return;
    const now = new Date();
    fs.utimesSync(filePath, now, now);
  } catch {
    // Best-effort only
  }
}

/**
 * Check whether a file exists
 */
export function fileExists(filePath: string): boolean {
  try {
    return fs.existsSync(filePath);
  } catch {
    return false;
  }
}

/**
 * Delete a file, retrying briefly on lock errors
 */
export async function deleteFileWithRetry(filePath: string, attempts = 3): Promise<boolean> {
  for (let attempt = 0; attempt < attempts; attempt++) {
    try {
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
      }
      return true;
    } catch {
      if (attempt < attempts - 1) await sleep(RETRY_DELAY_BASE_MS * (attempt + 1));
    }
  }
  return false;
}
