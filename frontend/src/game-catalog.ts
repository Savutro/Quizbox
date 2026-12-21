type Config = { games: Record<string, unknown> };
type Logos = Record<string, string> | null;
export interface GameDefinition {
  order: number;
  id: string;
  label: string;
  logo: string;
  template: string;
  scoreboard: "game" | "standings";
}
const modules = import.meta.glob<GameDefinition>("./games/*/index.ts", { eager: true, import: "default" });
export const GAME_CATALOG = Object.values(modules).sort((a, b) => a.order - b.order);
export const DEFAULT_LOGOS = Object.freeze({
  main: "assets/Logos/quizbox.svg",
  ...Object.fromEntries(GAME_CATALOG.map((game) => [game.id, game.logo])),
});

const GAME_BY_ID = new Map(GAME_CATALOG.map((game) => [game.id, game]));

export function gameDefinition(id: string, logos: Logos = null) {
  const game = GAME_BY_ID.get(id);
  return game ? { ...game, logo: logos?.[id] || game.logo } : null;
}

export function configuredGames(config: Config, logos: Logos = null) {
  return GAME_CATALOG.filter(({ id }) => Object.hasOwn(config?.games || {}, id)).map((game) => ({
    ...game,
    logo: logos?.[game.id] || game.logo,
  }));
}

export function hasConfiguredGame(config: Config | null, id: string) {
  return Object.hasOwn(config?.games || {}, id);
}

export function configuredGameIds(config: Config) {
  return configuredGames(config).map(({ id }) => id);
}

export function chooserLogo(game: GameDefinition) {
  const image = new Image();
  image.alt = game.label;
  image.addEventListener("load", () =>
    image.classList.toggle("portrait", image.naturalHeight > image.naturalWidth),
  );
  image.src = game.logo;
  return image;
}
