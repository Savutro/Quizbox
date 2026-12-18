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
    button.textContent = index === 0 ? "ERSTER!" : "#" + (index + 1);
    status.textContent = "Euer Team ist Nummer " + (index + 1) + " in der Buzzer-Reihenfolge.";
  } else button.textContent = submitting ? "WIRD GESENDET" : "BUZZ";
}
