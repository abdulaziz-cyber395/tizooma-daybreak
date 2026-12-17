// User preferences.
import { DEFAULT_SETTINGS, transaction, wait } from "./database.js";

export async function getSettings() {
  const stored = await transaction(["settings"], "readonly", (s) => wait(s.settings.get("app")));
  const { theme, weekStart, timeFormat, remindersEnabled } = { ...DEFAULT_SETTINGS, ...stored };
  return { theme, weekStart, timeFormat, remindersEnabled };
}

export async function updateSettings(patch) {
  await transaction(["settings"], "readwrite", async (s) => {
    const stored = await wait(s.settings.get("app"));
    await wait(s.settings.put({ ...DEFAULT_SETTINGS, ...stored, ...patch, id: "app" }));
  });
}

export async function clearAllData() {
  await transaction(["habits", "records", "settings"], "readwrite", async (s) => {
    s.habits.clear();
    s.records.clear();
    s.settings.clear();
  });
}
