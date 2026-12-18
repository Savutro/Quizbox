import type { GameDefinition } from "../../game-catalog";
export default {
  order: 1,
  id: "ordering",
  label: "Order Up",
  logo: "assets/Logos/Logo_Order_Up.png",
  template: "views/ordering.html",
  scoreboard: "standings",
} satisfies GameDefinition;
