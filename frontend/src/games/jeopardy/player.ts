import { tr } from "../../i18n.js";
import type * as Api from "../../contracts";
import type { PlayerContext, PlayerView } from "../../player/modules";
import { haptic } from "../../player/feedback";
import template from "./phone.html?raw";
export { template };
interface BuzzRound {
  open: boolean;
  buzzes: { teamIndex: number }[];
}

export function renderBuzzer(
  button: HTMLButtonElement,
  status: HTMLElement,
  round: BuzzRound,
  teamIndex: number,
  board: boolean,
  submitting: boolean,
) {
  const index = round.buzzes.findIndex((buzz) => buzz.teamIndex === teamIndex);
  const enabled = !board && round.open;
  const registered = index >= 0;
  button.classList.toggle("registered", enabled && registered);
  button.hidden = false;
  button.disabled = !enabled || registered || submitting;
  status.textContent = "";
  if (!enabled) button.textContent = "INAKTIV";
  else if (registered) {
    button.textContent = index === 0 ? tr("ERSTER!") : "#" + (index + 1);
    status.textContent = tr("Euer Team ist Nummer ") + (index + 1) + tr(" in der Buzzer-Reihenfolge.");
  } else button.textContent = submitting ? tr("WIRD GESENDET") : "BUZZ";
}
export const screens = ["jeopardy-board", "jeopardy-question"];
export const channel = "buzzer";
export function mount(root: HTMLElement, ctx: PlayerContext<"buzzer">): PlayerView {
  const { teamIndex: selectedTeamIndex, changeTeam: showTeamSelection } = ctx;
  let currentState: Api.Buzzer;
  let presentationState: Api.Presentation;
  const buzzStep = root.querySelector<HTMLElement>("#buzz-step")!;
  const selectedTeamLabel = root.querySelector<HTMLElement>("#selected-team")!;
  const buzzButton = root.querySelector<HTMLButtonElement>("#buzz-button")!;
  const buzzStatus = root.querySelector<HTMLElement>("#buzz-status")!;
  let submitting = false;
  root.querySelector<HTMLButtonElement>("#change-team")!.addEventListener("click", showTeamSelection);
  buzzButton.addEventListener("click", async () => {
    if (!ctx.connected() || !currentState?.round.open || selectedTeamIndex === null || submitting) return;
    submitting = true;
    let errorMessage = "";
    render();
    try {
      const result = await ctx.send({
        roundId: currentState.round.id,
        teamsRevision: currentState.teamsRevision,
        teamIndex: selectedTeamIndex,
      });
      if (result.state) currentState = result.state;
      haptic([70, 25, 100]);
    } catch (error) {
      errorMessage =
        (error instanceof Error ? error.message : String(error)) ||
        tr("Die Quiz-Spielleitung konnte nicht erreicht werden. Prüft die WLAN-Verbindung.");
      haptic([80, 40, 80]);
    } finally {
      submitting = false;
      render();
      if (errorMessage) buzzStatus.textContent = errorMessage;
    }
  });

  function render() {
    if (ctx.signal.aborted) return;
    buzzStep.hidden = false;
    selectedTeamLabel.textContent = currentState.teams[selectedTeamIndex!];
    renderBuzzer(
      buzzButton,
      buzzStatus,
      currentState.round,
      selectedTeamIndex,
      presentationState.screen === "jeopardy-board",
      submitting,
    );
  }
  return {
    update(snapshot) {
      currentState = snapshot.buzzer;
      presentationState = snapshot.presentation;
      render();
    },
  };
}
