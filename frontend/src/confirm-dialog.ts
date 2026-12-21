import { tr } from "./i18n.js";
const dialog = document.querySelector<HTMLDialogElement>("#confirmation-dialog")!;
const titleElement = document.querySelector<HTMLElement>("#confirmation-dialog-title")!;
const messageElement = document.querySelector<HTMLElement>("#confirmation-dialog-message")!;
const cancelButton = document.querySelector<HTMLButtonElement>("#confirmation-dialog-cancel")!;
const confirmButton = document.querySelector<HTMLButtonElement>("#confirmation-dialog-confirm")!;

export function confirmAction({
  title,
  message,
  confirmLabel,
  cancelLabel = tr("Abbrechen"),
}: {
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel?: string;
}) {
  titleElement.textContent = title;
  messageElement.textContent = message;
  confirmButton.textContent = confirmLabel;
  cancelButton.textContent = cancelLabel;
  dialog.returnValue = "";
  dialog.showModal();
  cancelButton.focus();
  return new Promise<boolean>((resolve) => {
    dialog.addEventListener("close", () => resolve(dialog.returnValue === "confirm"), { once: true });
  });
}
