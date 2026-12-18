import type * as Api from "../../contracts";
import { transitionOverlay } from "../../display/dom";
let activeJeopardyAnimation: Animation | null = null;
const JEOPARDY_TRANSITION_DURATION_MS = 900;
function jeopardyTransitionPlan(
  previousScreen: string | null,
  previousQuestionId: string | null,
  nextPresentation: Api.Presentation,
) {
  if (previousScreen === "jeopardy-board" && nextPresentation?.screen === "jeopardy-question") {
    return { direction: "opening", tileId: nextPresentation.question?.id };
  }
  if (previousScreen === "jeopardy-question" && nextPresentation?.screen === "jeopardy-board") {
    return { direction: "closing", tileId: previousQuestionId };
  }
  return null;
}

export function cancelTransition(root: HTMLElement) {
  activeJeopardyAnimation?.cancel();
  activeJeopardyAnimation = null;
  document
    .querySelectorAll<HTMLElement>(".jeopardy-transition-overlay")
    .forEach((overlay) => overlay.remove());
  root.querySelectorAll<HTMLElement>(".jeopardy-transition-target").forEach((target) => {
    target.classList.remove("jeopardy-transition-target");
  });
}

export function transition(
  previous: Api.Presentation | null,
  next: Api.Presentation,
  root: HTMLElement,
  renderImmediately: () => void,
) {
  const plan = jeopardyTransitionPlan(previous?.screen ?? null, previous?.question?.id ?? null, next);
  if (!plan) return null;
  function displayTile(tileId: string) {
    return (
      Array.from(root.querySelectorAll<HTMLElement>(".display-tile")).find(
        (tile) => tile.dataset.tileId === tileId,
      ) || null
    );
  }

  return () => {
    cancelTransition(root);
    if (!plan.tileId) return renderImmediately();
    const source =
      plan.direction === "opening"
        ? displayTile(plan.tileId)
        : root.querySelector<HTMLElement>(".display-question");
    if (!source) {
      renderImmediately();
      return;
    }

    const sourceBounds = source.getBoundingClientRect();
    const overlaySource =
      plan.direction === "opening" ? root.querySelector<HTMLElement>(".display-board-screen") : source;
    const { overlay } = transitionOverlay(overlaySource ?? source);
    renderImmediately();
    const target =
      plan.direction === "opening"
        ? root.querySelector<HTMLElement>(".display-question")
        : displayTile(plan.tileId);
    if (!target) return;
    const targetBounds = target.getBoundingClientRect();

    if (plan.direction === "opening") {
      const backdrop = overlay;
      backdrop.classList.add("jeopardy-transition-backdrop");
      document.body.append(backdrop);
      target.classList.add("jeopardy-transition-target");
      const dx = sourceBounds.left - targetBounds.left;
      const dy = sourceBounds.top - targetBounds.top;
      const scaleX = sourceBounds.width / targetBounds.width;
      const scaleY = sourceBounds.height / targetBounds.height;
      activeJeopardyAnimation = target.animate(
        [
          { transform: `translate(${dx}px, ${dy}px) scale(${scaleX}, ${scaleY})`, borderRadius: ".15rem" },
          { transform: "none", borderRadius: "0" },
        ],
        { duration: JEOPARDY_TRANSITION_DURATION_MS, easing: "cubic-bezier(.2,.78,.18,1)", fill: "both" },
      );
    } else {
      document.body.append(overlay);
      const dx = targetBounds.left - sourceBounds.left;
      const dy = targetBounds.top - sourceBounds.top;
      const scaleX = targetBounds.width / sourceBounds.width;
      const scaleY = targetBounds.height / sourceBounds.height;
      activeJeopardyAnimation = overlay.animate(
        [
          { transform: "none", opacity: 1, borderRadius: "0" },
          {
            transform: `translate(${dx}px, ${dy}px) scale(${scaleX}, ${scaleY})`,
            opacity: 0.35,
            borderRadius: ".15rem",
          },
        ],
        { duration: JEOPARDY_TRANSITION_DURATION_MS, easing: "cubic-bezier(.2,.78,.18,1)", fill: "both" },
      );
    }

    const animation = activeJeopardyAnimation;
    animation.finished
      .catch(() => undefined)
      .finally(() => {
        if (activeJeopardyAnimation !== animation) return;
        activeJeopardyAnimation = null;
        overlay.remove();
        target.classList.remove("jeopardy-transition-target");
      });
  };
}
