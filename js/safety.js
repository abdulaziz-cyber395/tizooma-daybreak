// Guards against losing data: asks the browser not to evict it, and keeps a second copy.
// IndexedDB stays the real store. The copy is only read if the database turns up empty.
import { createBackup, parseBackup, restoreBackup } from "./backup.js";

const KEY = "tizooma-safety-copy";

export async function protectStorage() {
  try {
    return Boolean(await navigator.storage?.persisted?.()) || Boolean(await navigator.storage?.persist?.());
  } catch {
    return false;
  }
}

export const forgetSafetyCopy = () => {
  try { localStorage.removeItem(KEY); } catch { /* storage may be blocked */ }
};

export async function keepSafetyCopy() {
  try {
    const backup = await createBackup();
    if (backup.habits.length) localStorage.setItem(KEY, JSON.stringify(backup));
    else localStorage.removeItem(KEY);
  } catch (error) {
    console.warn("Safety copy not updated", error);
  }
}

/** Returns true if lost data was brought back. */
export async function recoverIfEmpty(habitCount) {
  if (habitCount) return false;
  try {
    const text = localStorage.getItem(KEY);
    if (!text) return false;
    await restoreBackup(parseBackup(text), "replace");
    return true;
  } catch (error) {
    console.warn("Safety copy could not be restored", error);
    return false;
  }
}
