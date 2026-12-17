// Reminders while the app is open. There is no server, so nothing can be sent once it is closed.
import { isActiveOn, recordKey } from "./analytics.js";
import { formatTime, toKey, weekday } from "./utils.js";
import { toast } from "./ui.js";

const sent = new Set();

export const notificationStatus = () => ("Notification" in window ? Notification.permission : "unsupported");

/** Only called when the user turns reminders on. */
export async function askForNotifications() {
  if (notificationStatus() === "default") await Notification.requestPermission();
}

async function notify(title, body) {
  toast(`${title}: ${body}`, { duration: 15_000 });
  if (notificationStatus() !== "granted") return;
  try {
    const registration = await navigator.serviceWorker?.getRegistration();
    if (registration) await registration.showNotification(title, { body, icon: "assets/icons/icon-192.png" });
    else new Notification(title, { body });
  } catch (error) {
    console.warn("Notification could not be shown", error);
  }
}

export function checkReminders({ habits, index, settings }, now = new Date()) {
  if (!settings.remindersEnabled) return;
  const today = toKey(now);
  const minutes = now.getHours() * 60 + now.getMinutes();
  for (const habit of habits) {
    const r = habit.reminder;
    const key = `${habit.id}|${today}|${r.time}`;
    if (!r.enabled || sent.has(key)) continue;
    // A few minutes of leeway: browsers slow down timers in background tabs.
    const [hour, minute] = r.time.split(":").map(Number);
    const late = minutes - (hour * 60 + minute);
    if (late < 0 || late > 5) continue;
    if (!isActiveOn(habit, today) || !r.days.includes(weekday(today))) continue;
    if (index.get(recordKey(habit.id, today))?.status === "completed") continue;
    sent.add(key);
    notify("TIZOOMA reminder", `${habit.name} (${formatTime(r.time, settings.timeFormat)})`);
  }
}
