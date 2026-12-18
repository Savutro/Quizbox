export function haptic(pattern: VibratePattern) {
  try {
    navigator.vibrate?.(pattern);
  } catch {
    /* Haptics are optional. */
  }
}

export function confirmStatus(element: HTMLElement, message: string, vibrate = false) {
  element.textContent = message;
  element.classList.remove("feedback-confirmed");
  void element.offsetWidth;
  element.classList.add("feedback-confirmed");
  if (vibrate) haptic([45, 30, 70]);
}
