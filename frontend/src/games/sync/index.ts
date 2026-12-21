import type { GameDefinition } from "../../game-catalog";
export default {
  order: 3,
  id: "sync",
  label: "Sync Up",
  logo: "assets/Logos/Logo_Sync_Up.webp",
  template: "views/sync.html",
  scoreboard: "standings",
} satisfies GameDefinition;
