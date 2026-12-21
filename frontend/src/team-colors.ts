import { tr } from "./i18n.js";
export const TEAM_COLORS = [
  { id: "sun", label: tr("Sonnengelb"), value: "#ffdd3c", text: "#17206a" },
  { id: "cyan", label: tr("Cyan"), value: "#4de3ff", text: "#17206a" },
  { id: "rose", label: tr("Rosa"), value: "#ff6384", text: "#17206a" },
  { id: "green", label: tr("Grün"), value: "#70e36b", text: "#17206a" },
  { id: "violet", label: tr("Violett"), value: "#bd7cff", text: "#17206a" },
  { id: "orange", label: tr("Orange"), value: "#ff9f43", text: "#17206a" },
  { id: "blue", label: tr("Blau"), value: "#45a3ff", text: "#17206a" },
  { id: "pink", label: tr("Pink"), value: "#f368e0", text: "#17206a" },
  { id: "lime", label: tr("Limette"), value: "#a3e635", text: "#17206a" },
  { id: "coral", label: tr("Koralle"), value: "#ff6b35", text: "#17206a" },
  { id: "mint", label: tr("Mint"), value: "#55efc4", text: "#17206a" },
  { id: "lavender", label: tr("Lavendel"), value: "#c7d2fe", text: "#17206a" },
];

export function teamColor(id: string, fallbackIndex = 0) {
  return TEAM_COLORS.find((color) => color.id === id) || TEAM_COLORS[fallbackIndex % TEAM_COLORS.length];
}

export function applyTeamColor(element: HTMLElement, id: string, fallbackIndex = 0) {
  const color = teamColor(id, fallbackIndex);
  element.style.setProperty("--team-color", color.value);
  element.style.setProperty("--team-color-text", color.text);
  return color;
}
