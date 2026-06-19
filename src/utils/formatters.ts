/**
 * Formatting utilities for dates, durations, and text
 */

const MS_PER_MINUTE = 60000;
const MS_PER_HOUR = 3600000;
const MS_PER_DAY = 86400000;

/**
 * Format a duration in milliseconds as M:SS (or H:MM:SS for long recordings)
 */
export function formatDuration(ms: number): string {
  if (!ms || ms < 0) return "0:00";
  const totalSeconds = Math.floor(ms / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  if (hours > 0) {
    return `${hours}:${minutes.toString().padStart(2, "0")}:${seconds.toString().padStart(2, "0")}`;
  }
  return `${minutes}:${seconds.toString().padStart(2, "0")}`;
}

/**
 * Format a date as a human-readable relative time (e.g. "5 mins ago")
 */
export function formatDate(date: Date): string {
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffMins = Math.floor(diffMs / MS_PER_MINUTE);
  const diffHours = Math.floor(diffMs / MS_PER_HOUR);
  const diffDays = Math.floor(diffMs / MS_PER_DAY);

  if (diffMins < 1) return "Just now";
  if (diffMins < 60) return `${diffMins} min${diffMins > 1 ? "s" : ""} ago`;
  if (diffHours < 24) return `${diffHours} hour${diffHours > 1 ? "s" : ""} ago`;
  if (diffDays < 7) return `${diffDays} day${diffDays > 1 ? "s" : ""} ago`;
  return date.toLocaleDateString();
}

/**
 * Format a date as an absolute, locale-aware timestamp
 */
export function formatAbsoluteDate(date: Date): string {
  return date.toLocaleString();
}

/**
 * Parse an ISO8601 datetime string (as stored in recordings) into a Date
 * Returns null for invalid input
 */
export function parseDateTime(value: string | number | undefined | null): Date | null {
  if (!value) return null;
  const d = new Date(value);
  return isNaN(d.getTime()) ? null : d;
}

/**
 * Truncate a string to a max length with an ellipsis
 */
export function truncateString(str: string, maxLength: number): string {
  if (!str) return "";
  if (str.length <= maxLength) return str;
  return str.substring(0, Math.max(0, maxLength - 1)).trimEnd() + "…";
}

/**
 * Categorize a date into a human-friendly group label:
 * Today, Yesterday, This Week, Last Week, This Month, Last Month, Older
 */
export function getRelativeDateGroup(date: Date): string {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate() - 1);

  const dateOnly = new Date(date.getFullYear(), date.getMonth(), date.getDate());

  if (dateOnly.getTime() === today.getTime()) return "Today";
  if (dateOnly.getTime() === yesterday.getTime()) return "Yesterday";

  const diffDays = Math.floor((today.getTime() - dateOnly.getTime()) / MS_PER_DAY);
  if (diffDays < 7) return "This Week";
  if (diffDays < 14) return "Last Week";

  if (date.getMonth() === now.getMonth() && date.getFullYear() === now.getFullYear()) {
    return "This Month";
  }

  const lastMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  if (date.getMonth() === lastMonth.getMonth() && date.getFullYear() === lastMonth.getFullYear()) {
    return "Last Month";
  }

  return "Older";
}

/**
 * Title-case a mode key for built-in modes that lack a JSON file
 */
export function titleCaseKey(key: string): string {
  return key
    .split(/[-_]/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}
