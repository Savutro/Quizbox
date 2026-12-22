import type { GameDefinition } from "../../game-catalog";
export default {
  order: 4,
  id: "bluff",
  label: "Bluff",
  logo: "assets/Logos/Logo_Bluff.svg",
  template: "views/bluff.html",
  scoreboard: "standings",
} satisfies GameDefinition;
