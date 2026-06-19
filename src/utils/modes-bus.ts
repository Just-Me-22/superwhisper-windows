/**
 * Cross-command "modes changed" signal.
 *
 * Raycast commands are isolated React trees. When Create Mode writes a new
 * mode JSON, the Switch Mode and Edit Mode lists won't see it on their own —
 * they loaded the list once on mount.
 *
 * We solve this with a shared LocalStorage counter. Mutating functions
 * (saveMode / updateModeFields / deleteMode) bump the counter; list views
 * read it and reload their data when it changes.
 */

import { LocalStorage } from "@raycast/api";
import { useLocalStorage } from "@raycast/utils";

const MODES_VERSION_KEY = "modes-version";

/** Read the current modes-version counter (0 if unset). */
export async function getModesVersion(): Promise<number> {
  const raw = await LocalStorage.getItem<string>(MODES_VERSION_KEY);
  if (!raw) return 0;
  const n = parseInt(raw, 10);
  return Number.isFinite(n) ? n : 0;
}

/** Increment the modes-version counter. Call after any mode CRUD write. */
export async function bumpModesVersion(): Promise<void> {
  const current = await getModesVersion();
  await LocalStorage.setItem(MODES_VERSION_KEY, String(current + 1));
}

/**
 * React hook returning the current modes-version value. Re-renders the
 * caller when the value changes. Use as a useEffect dependency to trigger
 * a reload.
 */
export function useModesVersion(): number {
  const { value } = useLocalStorage<string>(MODES_VERSION_KEY, "0");
  const n = parseInt(value ?? "0", 10);
  return Number.isFinite(n) ? n : 0;
}
