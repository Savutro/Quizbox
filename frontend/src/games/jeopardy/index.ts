import type { GameDefinition } from "../../game-catalog";
export default {
  order: 0,
  id: "jeopardy",
  label: "Jeopardy",
  logo: "assets/Logos/Logo_Jeopardy.webp",
  template: "views/jeopardy.html",
  scoreboard: "game",
} satisfies GameDefinition;
