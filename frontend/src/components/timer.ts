import { tr } from "../i18n.js";
export function timerControl(seconds: number, game: string) {
  const label = document.createElement("label");
  label.className = game + "-time-control";
  label.append(tr("Zeit (Sekunden)"));
  const input = document.createElement("input");
  input.type = "number";
  input.min = "1";
  input.step = "1";
  input.required = true;
  input.value = String(seconds);
  label.append(input);
  return { label, input };
}

export function timerSeconds(input: HTMLInputElement) {
  const seconds = input.valueAsNumber;
  if (!Number.isInteger(seconds) || seconds <= 0) {
    input.focus();
    throw new Error(tr("Die Zeit muss eine positive Ganzzahl sein."));
  }
  return seconds;
}

// A fixed diameter keeps the controls still as the countdown loses digits.
export function setCountdown(clock: HTMLElement, text: string) {
  if (clock.textContent === text) return;
  clock.textContent = text;
  clock.style.setProperty("--clock-digits", String(Math.max(2, text.length)));
}
