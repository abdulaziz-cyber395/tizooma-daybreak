// IndexedDB setup and a small promise wrapper. Only the data modules import this.
const NAME = "tizooma";
const VERSION = 1; // Raise this and add a new `if (old < n)` block to change the schema.

export const DEFAULT_SETTINGS = Object.freeze({ theme: "system", weekStart: 1, timeFormat: "24", remindersEnabled: true });

let opening;

function open() {
  opening ??= new Promise((resolve, reject) => {
    const request = indexedDB.open(NAME, VERSION);
    request.onupgradeneeded = (event) => {
      const db = request.result;
      if (event.oldVersion < 1) {
        db.createObjectStore("habits", { keyPath: "id" });
        const records = db.createObjectStore("records", { keyPath: "id" });
        records.createIndex("habitId", "habitId");
        records.createIndex("date", "date");
        records.createIndex("habitDate", ["habitId", "date"], { unique: true });
        db.createObjectStore("settings", { keyPath: "id" });
      }
    };
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => { db.close(); opening = undefined; };
      resolve(db);
    };
    request.onerror = () => { opening = undefined; reject(request.error); };
  });
  return opening;
}

export const wait = (request) =>
  new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

/**
 * Runs `work` inside one transaction and resolves once it has committed.
 * Any thrown error aborts it, so a failed change leaves nothing half-written.
 * Inside `work`, only await IndexedDB requests.
 */
export async function transaction(stores, mode, work) {
  const db = await open();
  const tx = db.transaction(stores, mode);
  const done = new Promise((resolve, reject) => {
    tx.oncomplete = resolve;
    tx.onabort = () => reject(tx.error ?? new Error("The change could not be saved."));
  });
  done.catch(() => {});
  let result;
  try {
    result = await work(Object.fromEntries(stores.map((s) => [s, tx.objectStore(s)])));
  } catch (error) {
    try { tx.abort(); } catch { /* already finished */ }
    throw error;
  }
  await done;
  return result;
}

export const getAll = (store) => transaction([store], "readonly", (s) => wait(s[store].getAll()));
