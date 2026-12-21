import type { GameDefinition } from "../../game-catalog";
export default {
  order: 1,
  id: "ordering",
  label: "Order Up",
  logo: "assets/Logos/Logo_Order_Up.webp",
  template: "views/ordering.html",
  scoreboard: "standings",
} satisfies GameDefinition;
