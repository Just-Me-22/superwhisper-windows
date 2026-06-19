/**
 * Superwhisper recordings utilities
 * Recordings are indexed in a SQLite database (<dataDir>\database\superwhisper.sqlite)
 * with full-text search (recording_fts), and each recording's full transcript
 * lives in <dataDir>\recordings\<folder>\meta.json
 */

import { spawn } from "child_process";
import * as fs from "fs";
import * as path from "path";
import * as os from "os";
import { getDatabaseFile, getRecordingDir } from "./paths";
import { readJsonFile, fileExists } from "./file-operations";
import { SQLITE3_PATHS, RECORDINGS_MAX_RESULTS } from "./constants";

/** A row from the recording table (camel-cased for convenience in the UI) */
export interface RecordingRow {
  id: string;
  datetime: string;
  duration: number;
  appVersion: string;
  modelKey: string;
  modelName: string;
  languageModelKey: string;
  languageModelName: string;
  recordingDevice: string;
  rawWordCount: number;
  llmWordCount: number;
  processingTime: number;
  languageModelProcessingTime: number;
  modeName: string;
  folderName: string;
  fromFile: boolean;
  separateSpeakersEnabled: boolean;
}

/** Full recording detail parsed from a recording's meta.json */
export interface RecordingDetail {
  datetime?: string;
  appVersion?: string;
  modelKey?: string;
  modelName?: string;
  languageModelKey?: string | null;
  languageModelName?: string | null;
  duration?: number;
  processingTime?: number;
  recordingDevice?: string;
  languageSelected?: string;
  literalPunctuationEnabled?: boolean;
  translationEnabled?: boolean;
  rawResult?: string;
  result?: string;
  realtimeEnabled?: boolean;
  separateSpeakersEnabled?: boolean;
  systemAudioEnabled?: boolean;
  applicationContextEnabled?: boolean;
  llmResult?: string | null;
  modeName?: string;
  segments?: Array<{
    text?: string;
    start?: number;
    end?: number;
    confidence?: number | null;
    speaker?: string | null;
  }>;
  [key: string]: unknown;
}

/**
 * Locate the bundled sqlite3.exe binary.
 * Tries many candidate paths because __dirname / process.cwd() differ between
 * dev mode, packaged mode, and the Raycast runtime.
 */
export function getSqlite3Path(): string | null {
  const candidates: string[] = [];

  const roots = new Set<string>();

  // Current working directory
  try {
    if (process.cwd()) roots.add(process.cwd());
  } catch {
    /* ignore */
  }

  // Directory of this compiled module
  try {
    if (__dirname) roots.add(__dirname);
  } catch {
    /* ignore */
  }

  // Directory of the entry script (e.g. the compiled command file)
  try {
    const entry = process.argv[1] || require.main?.filename;
    if (entry) roots.add(path.dirname(entry));
  } catch {
    /* ignore */
  }

  // Directory of the node executable (for packaged Raycast runtime context)
  try {
    if (process.execPath) roots.add(path.dirname(process.execPath));
  } catch {
    /* ignore */
  }

  // Generate candidate paths from each root for the common sqlite3 locations
  for (const root of roots) {
    for (const rel of SQLITE3_PATHS) {
      candidates.push(path.resolve(root, rel));
    }
  }

  // Also walk upward from __dirname looking for an assets folder
  try {
    let dir = __dirname;
    for (let i = 0; i < 5 && dir; i++) {
      candidates.push(path.join(dir, "assets", "bin", "sqlite3.exe"));
      candidates.push(path.join(dir, "assets", "sqlite3.exe"));
      candidates.push(path.join(dir, "bin", "sqlite3.exe"));
      const parent = path.dirname(dir);
      if (parent === dir) break;
      dir = parent;
    }
  } catch {
    /* ignore */
  }

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return null;
}

/**
 * Execute a SQL query against a database file using the bundled sqlite3.exe
 * Returns the raw stdout (JSON text when -json is used)
 */
function execSqlite(sqlitePath: string, dbPath: string, query: string, timeoutMs = 30000): Promise<string> {
  return new Promise((resolve, reject) => {
    const proc = spawn(sqlitePath, ["-json", dbPath, query], {
      stdio: ["pipe", "pipe", "pipe"],
    });

    let stdout = "";
    let stderr = "";
    let settled = false;

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      try {
        proc.kill();
      } catch {
        // Ignore
      }
      reject(new Error("sqlite3 query timed out"));
    }, timeoutMs);

    proc.stdout?.on("data", (data) => {
      stdout += data.toString();
    });

    proc.stderr?.on("data", (data) => {
      stderr += data.toString();
    });

    proc.on("close", (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (code === 0) {
        resolve(stdout);
        return;
      }
      reject(new Error(stderr.trim() || `sqlite3 exited with code ${code ?? "unknown"}`));
    });

    proc.on("error", (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(err instanceof Error ? err : new Error("Failed to start sqlite3"));
    });
  });
}

/**
 * Copy the database (and its WAL/SHM sidecars) to a temp file to avoid app locks
 */
function copyDatabaseToTemp(dbPath: string): string {
  const tempDir = os.tmpdir();
  const tempDb = path.join(tempDir, `sw_db_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.sqlite`);

  fs.copyFileSync(dbPath, tempDb);

  const wal = `${dbPath}-wal`;
  const shm = `${dbPath}-shm`;
  if (fs.existsSync(wal)) fs.copyFileSync(wal, `${tempDb}-wal`);
  if (fs.existsSync(shm)) fs.copyFileSync(shm, `${tempDb}-shm`);

  return tempDb;
}

/**
 * Sanitize a search string into a safe FTS5 MATCH expression
 */
function buildFtsMatch(query: string): string {
  const cleaned = query
    .replace(/["^*():+-]/g, " ")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 8);
  if (cleaned.length === 0) return "";
  // Quote each token to avoid FTS syntax errors; combine as AND of phrases
  return cleaned.map((t) => `"${t.replace(/"/g, "")}"`).join(" ");
}

/**
 * Map a raw snake_case row from SQLite to a camelCase RecordingRow
 */
function mapRow(raw: Record<string, unknown>): RecordingRow {
  return {
    id: String(raw.id ?? ""),
    datetime: String(raw.datetime ?? ""),
    duration: Number(raw.duration ?? 0),
    appVersion: String(raw.app_version ?? ""),
    modelKey: String(raw.model_key ?? ""),
    modelName: String(raw.model_name ?? ""),
    languageModelKey: String(raw.language_model_key ?? ""),
    languageModelName: String(raw.language_model_name ?? ""),
    recordingDevice: String(raw.recording_device ?? ""),
    rawWordCount: Number(raw.raw_word_count ?? 0),
    llmWordCount: Number(raw.llm_word_count ?? 0),
    processingTime: Number(raw.processing_time ?? 0),
    languageModelProcessingTime: Number(raw.language_model_processing_time ?? 0),
    modeName: String(raw.mode_name ?? ""),
    folderName: String(raw.folder_name ?? ""),
    fromFile: Boolean(raw.from_file ?? 0),
    separateSpeakersEnabled: Boolean(raw.separate_speakers_enabled ?? 0),
  };
}

/**
 * Query recordings from the SQLite database, optionally filtered by a full-text search.
 * Results are ordered by datetime descending (most recent first).
 */
export async function queryRecordings(searchQuery?: string): Promise<RecordingRow[]> {
  const dbPath = getDatabaseFile();
  if (!dbPath || !fileExists(dbPath)) {
    throw new Error("Superwhisper recordings database not found");
  }

  const sqlitePath = getSqlite3Path();
  if (!sqlitePath) {
    throw new Error("Bundled sqlite3.exe not found");
  }

  const tempDb = copyDatabaseToTemp(dbPath);
  try {
    const limit = RECORDINGS_MAX_RESULTS;
    let query: string;

    const match = searchQuery ? buildFtsMatch(searchQuery) : "";
    if (match) {
      // FTS5 join for transcript search. recording_fts columns: recording_id, llm_result, raw_result
      query = `SELECT r.id, r.datetime, r.duration, r.app_version, r.model_key, r.model_name, r.language_model_key, r.language_model_name, r.recording_device, r.raw_word_count, r.llm_word_count, r.processing_time, r.language_model_processing_time, r.mode_name, r.folder_name, r.from_file, r.separate_speakers_enabled FROM recording r WHERE r.id IN (SELECT recording_id FROM recording_fts WHERE recording_fts MATCH '${match.replace(/'/g, "''")}') ORDER BY r.datetime DESC LIMIT ${limit};`;
    } else {
      query = `SELECT r.id, r.datetime, r.duration, r.app_version, r.model_key, r.model_name, r.language_model_key, r.language_model_name, r.recording_device, r.raw_word_count, r.llm_word_count, r.processing_time, r.language_model_processing_time, r.mode_name, r.folder_name, r.from_file, r.separate_speakers_enabled FROM recording r ORDER BY r.datetime DESC LIMIT ${limit};`;
    }

    let raw: string;
    try {
      raw = await execSqlite(sqlitePath, tempDb, query);
    } catch {
      // Fallback: filter on metadata columns when FTS is unavailable
      if (match) {
        const like = `%${searchQuery!.replace(/'/g, "''")}%`;
        const fallbackQuery = `SELECT r.id, r.datetime, r.duration, r.app_version, r.model_key, r.model_name, r.language_model_key, r.language_model_name, r.recording_device, r.raw_word_count, r.llm_word_count, r.processing_time, r.language_model_processing_time, r.mode_name, r.folder_name, r.from_file, r.separate_speakers_enabled FROM recording r WHERE r.mode_name LIKE '${like}' OR r.model_name LIKE '${like}' OR r.prompt LIKE '${like}' ORDER BY r.datetime DESC LIMIT ${limit};`;
        raw = await execSqlite(sqlitePath, tempDb, fallbackQuery);
      } else {
        throw new Error("Failed to query recordings database");
      }
    }

    const trimmed = raw.trim();
    if (!trimmed) return [];
    const parsed = JSON.parse(trimmed) as Record<string, unknown>[];
    if (!Array.isArray(parsed)) return [];
    return parsed.map(mapRow);
  } finally {
    try {
      if (fs.existsSync(tempDb)) fs.unlinkSync(tempDb);
      if (fs.existsSync(`${tempDb}-wal`)) fs.unlinkSync(`${tempDb}-wal`);
      if (fs.existsSync(`${tempDb}-shm`)) fs.unlinkSync(`${tempDb}-shm`);
    } catch {
      // Ignore cleanup errors
    }
  }
}

/**
 * Read the full detail (transcript, segments, etc.) for a recording from its meta.json
 */
export async function getRecordingDetail(folderName: string): Promise<RecordingDetail | null> {
  const recordingDir = getRecordingDir(folderName);
  if (!recordingDir) return null;

  const metaPath = path.join(recordingDir, "meta.json");
  if (!fileExists(metaPath)) return null;

  try {
    return await readJsonFile<RecordingDetail>(metaPath);
  } catch {
    return null;
  }
}
