// Ready-made starting points for all kinds of daily life. Everything can be changed before saving.
import { h } from "./ui.js";

const m = (name, icon, target, unit) => ({ name, icon, type: "measurable", target, unit });
const s = (name, icon) => ({ name, icon });

export const AREAS = {
  Health: [m("Drink water", "droplet", 8, "glasses"), m("Walk", "steps", 5000, "steps"), s("Sleep on time", "bed"), m("Exercise", "dumbbell", 30, "minutes")],
  Mind: [m("Quiet time", "leaf", 10, "minutes"), s("Write in a journal", "pencil"), s("No phone before bed", "moon"), s("Time outdoors", "sun")],
  Home: [s("Tidy up", "tidy"), s("Cook a meal", "food"), s("Make the bed", "bed"), s("Water the plants", "leaf")],
  Work: [s("Plan the day", "work"), m("Focused work", "target", 60, "minutes"), s("Clear messages", "chat"), s("Finish one important task", "target")],
  Money: [s("Record spending", "wallet"), s("No impulse buying", "wallet"), s("Put money aside", "wallet")],
  People: [s("Call family", "people"), s("Message a friend", "chat"), s("Help someone", "heart"), m("Time with children", "people", 30, "minutes")],
  Faith: [s("Pray", "heart"), m("Read scripture", "book", 2, "pages"), s("Give thanks", "sun")],
  Learning: [m("Read", "book", 10, "pages"), m("Practise a language", "chat", 15, "minutes"), m("Practise a skill", "music", 20, "minutes"), m("Study", "study", 45, "minutes")],
};

let area = "Health";

/** Area buttons, then the ideas for the chosen area. `onPick` receives the idea and its area. */
export function ideaPicker(title, onPick) {
  const root = h("div", { class: "ideas" });
  const draw = () => root.replaceChildren(
    h("p", { class: "muted small" }, title),
    h("div", { class: "areas", role: "group", "aria-label": "Area of life" }, Object.keys(AREAS).map((name) =>
      h("button", { type: "button", class: "pick", "aria-pressed": String(name === area), onclick: () => {
        area = name;
        draw();
        root.querySelector('.areas [aria-pressed="true"]').focus();
      } }, name))),
    h("div", { class: "picks" }, AREAS[area].map((idea) => h("button", { type: "button", class: "btn btn-secondary", onclick: () => onPick(idea, area) }, idea.name))));
  draw();
  return root;
}
