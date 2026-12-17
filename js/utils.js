// Dates and formatting. Days are "YYYY-MM-DD" strings in local time.
export const APP_VERSION = "1.1.1";
const pad = (n) => String(n).padStart(2, "0");
/** Local-time date key. Never use toISOString() for days: it shifts them across timezones. */
export function toKey(d) {
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
/** Noon avoids daylight-saving transitions when adding days. */
export function fromKey(key) {
    const [y, m, d] = key.split("-").map(Number);
    return new Date(y, m - 1, d, 12);
}
export function isDateKey(value) {
    return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && toKey(fromKey(value)) === value;
}
export function addDays(key, n) {
    const d = fromKey(key);
    d.setDate(d.getDate() + n);
    return toKey(d);
}
export const weekday = (key) => fromKey(key).getDay();
export const startOfWeek = (key, weekStart) => addDays(key, -((weekday(key) - weekStart + 7) % 7));
export const startOfMonth = (key) => `${key.slice(0, 7)}-01`;
export function endOfMonth(key) {
    const d = fromKey(key);
    return toKey(new Date(d.getFullYear(), d.getMonth() + 1, 0, 12));
}
export function addMonths(key, n) {
    const d = fromKey(key);
    return toKey(new Date(d.getFullYear(), d.getMonth() + n, 1, 12));
}
/** Inclusive list of days; empty when `from` is after `to`. */
export function eachDay(from, to) {
    const days = [];
    for (let k = from; k <= to; k = addDays(k, 1))
        days.push(k);
    return days;
}
export const maxKey = (a, b) => (a > b ? a : b);
export const minKey = (a, b) => (a < b ? a : b);
export function formatDate(key, options) {
    return new Intl.DateTimeFormat("en-GB", options).format(fromKey(key));
}
export function formatTime(time, format) {
    if (!time)
        return "";
    if (format === "24")
        return time;
    const [h, m] = time.split(":").map(Number);
    return `${h % 12 || 12}:${pad(m)} ${h < 12 ? "am" : "pm"}`;
}
export const WEEKDAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
/** Weekday numbers in display order. */
export const orderedWeekdays = (weekStart) => Array.from({ length: 7 }, (_, i) => (weekStart + i) % 7);

/** A unique id. Unlike crypto.randomUUID this also works on http:// addresses and older phones. */
export function newId() {
    return Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
}
