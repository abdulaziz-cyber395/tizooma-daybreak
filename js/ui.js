// Small DOM helpers and shared components. User text is only ever set as text, never as HTML.
import { ICONS } from "./icon-data.js";

const SVG = "http://www.w3.org/2000/svg";

export function h(tag, props, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props ?? {})) {
    if (value === undefined || value === null || value === false) continue;
    if (key.startsWith("on")) el.addEventListener(key.slice(2), value);
    else if (key === "class") el.className = value;
    else if (key === "style") el.style.cssText = value;
    else if (["value", "checked", "selected"].includes(key)) el[key] = value;
    else el.setAttribute(key, value === true ? "" : value);
  }
  // Some browsers need value set after <option> children exist.
  el.append(...children.flat(Infinity).filter((c) => c !== null && c !== undefined && c !== false));
  if (tag === "select" && props?.value !== undefined) el.value = props.value;
  return el;
}

export function icon(name, size = 20) {
  const svg = document.createElementNS(SVG, "svg");
  const attrs = { viewBox: "0 0 24 24", width: size, height: size, fill: "none", stroke: "currentColor", "stroke-width": "1.75", "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true" };
  for (const [k, v] of Object.entries(attrs)) svg.setAttribute(k, v);
  for (const [tag, a] of ICONS[name] ?? ICONS.target) {
    const node = document.createElementNS(SVG, tag);
    for (const [k, v] of Object.entries(a)) node.setAttribute(k, v);
    svg.append(node);
  }
  return svg;
}

export const button = (label, { kind = "secondary", icon: name, ...props } = {}) =>
  h("button", { type: "button", class: `btn btn-${kind}`, ...props }, name && icon(name, 18), label);

export const iconButton = (name, label, props = {}) =>
  h("button", { type: "button", class: "icon-btn", "aria-label": label, title: label, ...props }, icon(name));

let toastTimer;
export function toast(message, { error = false, duration = error ? 6000 : 3000 } = {}) {
  const region = document.getElementById("toast");
  region.textContent = message;
  // Re-opening moves it to the top layer, above any open dialog.
  if (region.showPopover) { if (region.matches(":popover-open")) region.hidePopover(); region.showPopover(); }
  region.className = `toast show${error ? " toast-error" : ""}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { region.className = "toast"; region.textContent = ""; if (region.matches?.(":popover-open")) region.hidePopover(); }, duration);
}

/** Runs an action, showing the message if it fails. */
export async function attempt(action) {
  try {
    await action();
    return true;
  } catch (error) {
    console.warn(error);
    toast(error.message || "Something went wrong.", { error: true });
    return false;
  }
}

/** A native modal dialog: focus is trapped, Escape closes it, and focus returns afterwards. */
export function openDialog(title, build) {
  const opener = document.activeElement;
  const openerKey = opener?.dataset?.key;
  const titleId = `dialog-${Math.random().toString(36).slice(2)}`;
  const dialog = h("dialog", { class: "dialog", "aria-labelledby": titleId });
  const close = () => dialog.close();
  const body = h("div", { class: "dialog-body" });
  dialog.append(h("header", { class: "dialog-head" }, h("h2", { id: titleId }, title), iconButton("x", "Close", { onclick: close })), body);
  body.append(...[build(close)].flat().filter(Boolean));
  dialog.addEventListener("close", () => {
    dialog.remove();
    const target = opener?.isConnected ? opener : openerKey && document.querySelector(`[data-key="${openerKey}"]`);
    target?.focus();
  });
  dialog.addEventListener("click", (e) => { if (e.target === dialog) close(); });
  document.body.append(dialog);
  dialog.showModal();
  return close;
}

export function confirmDialog({ title, message, confirmLabel, danger = true, requireText, onConfirm }) {
  openDialog(title, (close) => {
    const ok = button(confirmLabel, {
      kind: danger ? "danger" : "primary",
      disabled: Boolean(requireText),
      onclick: async () => { if (await attempt(onConfirm)) close(); },
    });
    return [
      h("p", null, message),
      requireText &&
        h("label", { class: "field" }, `Type ${requireText} to confirm`,
          h("input", { type: "text", autocomplete: "off", autocapitalize: "characters", oninput: (e) => { ok.disabled = e.target.value.trim() !== requireText; } })),
      h("div", { class: "actions end" }, button("Cancel", { onclick: close }), ok),
    ];
  });
}

export const emptyState = (title, text, action) =>
  h("div", { class: "empty" }, h("h2", null, title), h("p", null, text), action);

export function segmented(label, options, current, onSelect) {
  return h("div", { class: "segmented", role: "group", "aria-label": label },
    options.map(([value, text]) =>
      h("button", { type: "button", "aria-pressed": String(value === current), "data-key": `seg-${label}-${value}`, onclick: () => onSelect(value) }, text)));
}

export const pageHeader = (title, subtitle, action) =>
  h("header", { class: "page-head" }, h("div", null, h("h1", { tabindex: "-1" }, title), subtitle && h("p", { class: "muted" }, subtitle)), action);

export function stat(label, value, hint) {
  return h("div", { class: "stat" }, h("dt", null, label), h("dd", null, String(value)), hint && h("span", { class: "muted small" }, hint));
}

export function download(filename, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = h("a", { href: url, download: filename });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
