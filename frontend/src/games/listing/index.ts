import type { GameDefinition } from "../../game-catalog";
export default {
  order: 2,
  id: "listing",
  label: "List It",
  logo: "assets/Logos/Logo_List_It.svg",
  template: "views/listing.html",
  scoreboard: "standings",
} satisfies GameDefinition;
