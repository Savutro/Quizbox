import type * as Api from "../contracts";
import { displayModule } from "./modules";
export function gameTransitionPlan(previousScreen: string | null, nextScreen: string) {
  const gameForScreen = (screen: string | null) => {
    return screen ? displayModule(screen)?.id : null;
  };
  if (previousScreen === "hub") {
    const gameId = gameForScreen(nextScreen);
    return gameId ? { direction: "opening", gameId } : null;
  }
  if (nextScreen === "hub") {
    const gameId = gameForScreen(previousScreen);
    return gameId ? { direction: "closing", gameId } : null;
  }
  return null;
}

export function scoreChanges(currentPresentation: Api.Presentation, nextPresentation: Api.Presentation) {
  return nextPresentation.teams.map((team, teamIndex) => ({
    teamIndex,
    points: team.score - (currentPresentation.teams[teamIndex]?.score ?? team.score),
    oldScore: currentPresentation.teams[teamIndex]?.score ?? team.score,
    newScore: team.score,
  }));
}

export function manualScoreChanges(
  currentPresentation: Api.Presentation,
  nextPresentation: Api.Presentation,
) {
  const adjustment = nextPresentation?.scoreAdjustment;
  if (!currentPresentation || !adjustment || adjustment.id === currentPresentation.scoreAdjustment?.id)
    return [];
  const changes = scoreChanges(currentPresentation, nextPresentation).filter(({ points }) => points !== 0);
  if (changes.length !== 1) return [];
  const [change] = changes;
  return change.teamIndex === adjustment.teamIndex && change.points === adjustment.amount ? changes : [];
}
