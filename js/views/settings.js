import { createBackup, historyCsv, parseBackup, restoreBackup, statisticsCsv } from "../backup.js";
import { askForNotifications, notificationStatus } from "../reminders.js";
import { clearAllData, updateSettings } from "../settings.js";
import { forgetSafetyCopy } from "../safety.js";
import { APP_VERSION, formatDate, toKey } from "../utils.js";
import { attempt, button, confirmDialog, download, h, openDialog, pageHeader, segmented, toast } from "../ui.js";

const row = (title, text, control) =>
  h("div", { class: "setting" }, h("div", null, h("h3", null, title), text && h("p", { class: "muted small" }, text)), control);

export async function exportJson(prefix = "tizooma-backup") {
  const backup = await createBackup();
  download(`${prefix}-${toKey(new Date())}.json`, JSON.stringify(backup, null, 2), "application/json");
}

function restoreDialog(ctx, backup) {
  openDialog("Restore backup", (close) => {
    const made = backup.exportedAt ? formatDate(toKey(new Date(backup.exportedAt)), { day: "numeric", month: "long", year: "numeric" }) : "an unknown date";
    const run = async (mode, message) => {
      if (!(await attempt(() => restoreBackup(backup, mode)))) return;
      close();
      await ctx.refresh();
      toast(message);
    };
    return [
      h("p", null, `Backup from ${made}: ${backup.habits.length} habits and ${backup.records.length} daily records.`),
      h("p", null, `This device has ${ctx.habits.length} habits and ${ctx.records.length} daily records.`),
      h("h3", null, "Merge"),
      h("p", { class: "muted small" }, "Keeps what is here and adds what is missing. Where both have the same item, the newer one wins. No duplicates are made."),
      button("Merge backup", { kind: "primary", onclick: () => run("merge", "Backup merged") }),
      h("h3", null, "Replace"),
      h("p", { class: "muted small" }, "Deletes everything on this device and uses the backup instead. A copy of your current data is downloaded first."),
      button("Replace all data", { kind: "danger", onclick: () => confirmDialog({
        title: "Replace all data?",
        message: "Everything currently in TIZOOMA on this device will be replaced by the backup.",
        confirmLabel: "Replace",
        onConfirm: async () => {
          if (ctx.habits.length) await exportJson("tizooma-before-restore");
          await run("replace", "Backup restored");
        },
      }) }),
    ];
  });
}

export function settingsView(ctx) {
  const { settings } = ctx;
  const set = async (patch) => { if (await attempt(() => updateSettings(patch))) await ctx.refresh(); };
  const file = h("input", { type: "file", accept: "application/json,.json", hidden: true, onchange: async (e) => {
    const chosen = e.target.files[0];
    e.target.value = "";
    if (!chosen) return;
    await attempt(async () => {
      if (chosen.size > 20_000_000) throw new Error("That file is too large to be a TIZOOMA backup.");
      restoreDialog(ctx, parseBackup(await chosen.text()));
    });
  } });
  const permission = notificationStatus();
  const note = {
    unsupported: "This browser does not support notifications. Reminders will show inside the app while it is open.",
    denied: "Notifications are blocked in your browser settings. Reminders will show inside the app while it is open.",
    default: "Permission has not been given yet.",
    granted: "Notifications are allowed.",
  }[permission];

  return [
    pageHeader("Settings", "Changes save as you make them."),
    h("section", { class: "panel" }, h("h2", null, "Preferences"),
      row("Theme", null, segmented("Theme", [["light", "Light"], ["dark", "Dark"], ["system", "System"]], settings.theme, (theme) => set({ theme }))),
      row("Week starts on", null, segmented("Week starts on", [[1, "Monday"], [0, "Sunday"], [6, "Saturday"]], settings.weekStart, (weekStart) => set({ weekStart }))),
      row("Time format", null, segmented("Time format", [["24", "24-hour"], ["12", "12-hour"]], settings.timeFormat, (timeFormat) => set({ timeFormat })))),
    h("section", { class: "panel" }, h("h2", null, "Reminders"),
      row("Habit reminders", "Set a time on each habit. Reminders work only while TIZOOMA is open; they are not guaranteed in the background and never when it is closed.",
        segmented("Habit reminders", [[true, "On"], [false, "Off"]], settings.remindersEnabled, async (on) => {
          if (on && ctx.habits.some((x) => x.reminder.enabled)) await askForNotifications();
          await set({ remindersEnabled: on });
        })),
      h("p", { class: "muted small" }, note),
      permission === "default" && settings.remindersEnabled && ctx.habits.some((x) => x.reminder.enabled) &&
        button("Allow notifications", { icon: "bell", onclick: async () => { await askForNotifications(); ctx.render(); } })),
    h("section", { class: "panel" }, h("h2", null, "Your data"),
      h("p", { class: "muted small" }, "Everything is stored only in this browser. Clearing site data, or losing the device, removes it. Export a backup now and then."),
      row("Saved on this device", `${ctx.habits.length} habits, ${ctx.records.length} daily records, for ${location.origin}. A different web address or browser starts empty.`, h("b", null, ctx.protected ? "Protected" : "Standard")),
      !window.isSecureContext && h("p", { class: "errors" }, "This address is not secure (https). Installing and offline use will not work here."),
      row("Full backup", "Habits, history, notes and settings as JSON.", button("Export JSON", { icon: "download", onclick: () => attempt(() => exportJson()) })),
      row("Restore", "Load a backup file. You choose what happens before anything changes.", [button("Choose file", { icon: "upload", "data-key": "restore", onclick: () => file.click() }), file]),
      row("Spreadsheet export", "CSV files for Excel or Google Sheets.", h("div", { class: "actions" },
        button("History CSV", { icon: "download", onclick: () => download(`tizooma-history-${ctx.today}.csv`, "﻿" + historyCsv(ctx.habits, ctx.records), "text/csv") }),
        button("Statistics CSV", { icon: "download", onclick: () => download(`tizooma-statistics-${ctx.today}.csv`, "﻿" + statisticsCsv(ctx.habits, ctx.records, ctx.today, settings.weekStart), "text/csv") }))),
      row("Clear all data", "Permanently removes every habit, record and setting from this browser.",
        button("Clear data", { kind: "danger", icon: "trash", "data-key": "clear", onclick: () => confirmDialog({
          title: "Clear all data?", message: "This cannot be undone. Export a backup first if you may want it again.",
          confirmLabel: "Delete everything", requireText: "DELETE",
          onConfirm: async () => { await clearAllData(); forgetSafetyCopy(); await ctx.refresh(); toast("All data cleared"); },
        }) }))),
    h("p", { class: "muted small" }, `TIZOOMA ${APP_VERSION}. Consistency, made visible.`),
  ];
}
