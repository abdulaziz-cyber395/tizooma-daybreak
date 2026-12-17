// Runs before the first paint so a dark-theme user never sees a light flash.
(() => {
  let theme = "system";
  try { theme = localStorage.getItem("tizooma-theme") || theme; } catch { /* ignore */ }
  const dark = theme === "dark" || (theme === "system" && matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.dataset.theme = dark ? "dark" : "light";
})();
