import type { GameDefinition } from "../../game-catalog";
export default {
  order: 5,
  id: "riskit",
  label: "Risk It",
  logo: "assets/Logos/Logo_Risk_It.svg",
  template: "views/riskit.html",
  scoreboard: "standings",
} satisfies GameDefinition;
