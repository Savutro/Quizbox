import { setQuizText } from "../../quiz-text";
import { tr } from "../../i18n.js";
import { setCountdown } from "../../components/timer";
import type * as Api from "../../contracts";
import type { PlayerContext, PlayerView } from "../../player/modules";
import { haptic, confirmStatus } from "../../player/feedback";
import template from "./phone.html?raw";
export { template };
export function moveOrder(order: string[], from: number, to: number) {
  if (from === to || to < 0 || to >= order.length) return order;
  const result = [...order];
  const [item] = result.splice(from, 1);
  result.splice(to, 0, item);
  return result;
}
export function mount(root: HTMLElement, ctx: PlayerContext<"ordering">): PlayerView {
  const { teamIndex: selectedTeamIndex, changeTeam: showTeamSelection } = ctx;
  let currentState: Api.Roster;

  const orderingStep = root.querySelector<HTMLElement>("#ordering-step")!;
  const orderingTeam = root.querySelector<HTMLElement>("#ordering-team")!;
  const orderingTitle = root.querySelector<HTMLElement>("#ordering-title")!;
  const orderingPrompt = root.querySelector<HTMLElement>("#ordering-prompt")!;
  const orderingCountdown = root.querySelector<HTMLOutputElement>("#ordering-countdown")!;
  const orderingList = root.querySelector<HTMLElement>("#ordering-list")!;
  const orderingStatus = root.querySelector<HTMLElement>("#ordering-phone-status")!;
  let orderingState: import("../../live-client").PlayerOrdering;
  let activeDrag: Api.Drag | null = null;
  let deferredOrderingState: import("../../live-client").PlayerOrdering | null = null;
  function applyDeferredOrderingState() {
    if (!deferredOrderingState) return;
    orderingState = deferredOrderingState;
    deferredOrderingState = null;
  }

  function cleanUpDrag(drag: Api.Drag) {
    window.removeEventListener("pointermove", drag.onMove);
    window.removeEventListener("pointerup", drag.onEnd);
    window.removeEventListener("pointercancel", drag.onCancel);
    if (drag.row.hasPointerCapture?.(drag.pointerId)) drag.row.releasePointerCapture(drag.pointerId);
    drag.row.classList.remove("drag-placeholder");
    drag.row.style.removeProperty("height");
    drag.ghost?.remove();
    document.body.classList.remove("ordering-is-dragging");
    if (activeDrag === drag) activeDrag = null;
  }

  function cancelDrag(renderAfter = true) {
    if (activeDrag) cleanUpDrag(activeDrag);
    applyDeferredOrderingState();
    if (renderAfter) render();
  }

  function startPointerDrag(event: PointerEvent, row: HTMLElement, startIndex: number, order: string[]) {
    if (activeDrag || !ctx.connected() || (event.pointerType === "mouse" && event.button !== 0)) return;
    event.preventDefault();
    const drag: Api.Drag = {
      row,
      startIndex,
      order: [...order],
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      offsetY: 0,
      started: false,
      ghost: null,
      onMove: () => {},
      onEnd: () => {},
      onCancel: () => {},
    };
    activeDrag = drag;

    const begin = () => {
      const bounds = row.getBoundingClientRect();
      drag.started = true;
      drag.offsetY = Math.max(0, Math.min(bounds.height, drag.startY - bounds.top));
      drag.ghost = row.cloneNode(true) as HTMLElement;
      drag.ghost.classList.add("drag-ghost");
      drag.ghost.setAttribute("aria-hidden", "true");
      drag.ghost!.style.left = `${bounds.left}px`;
      drag.ghost!.style.top = `${bounds.top}px`;
      drag.ghost!.style.width = `${bounds.width}px`;
      drag.ghost!.style.height = `${bounds.height}px`;
      row.style.height = `${bounds.height}px`;
      row.classList.add("drag-placeholder");
      document.body.append(drag.ghost);
      document.body.classList.add("ordering-is-dragging");
      orderingStatus.textContent = "";
    };

    drag.onMove = (moveEvent) => {
      if (moveEvent.pointerId !== drag.pointerId) return;
      const distance = Math.hypot(moveEvent.clientX - drag.startX, moveEvent.clientY - drag.startY);
      if (!drag.started && distance < 6) return;
      if (!drag.started) begin();
      moveEvent.preventDefault();
      drag.ghost!.style.top = `${moveEvent.clientY - drag.offsetY}px`;

      const siblings = Array.from(orderingList.children).filter((item) => item !== row);
      const before = siblings.find((item) => {
        const bounds = item.getBoundingClientRect();
        return moveEvent.clientY < bounds.top + bounds.height / 2;
      });
      orderingList.insertBefore(row, before || null);

      const edge = 65;
      if (moveEvent.clientY < edge) window.scrollBy(0, -12);
      else if (moveEvent.clientY > window.innerHeight - edge) window.scrollBy(0, 12);
    };

    drag.onEnd = (upEvent) => {
      if (upEvent.pointerId !== drag.pointerId) return;
      const finalIndex = Array.from(orderingList.children).indexOf(row);
      const wasStarted = drag.started;
      cleanUpDrag(drag);
      if (!wasStarted || finalIndex === startIndex) {
        applyDeferredOrderingState();
        render();
        return;
      }
      deferredOrderingState = null;
      orderingList.classList.add("saving");
      submitOrder(moveOrder(order, startIndex, finalIndex));
    };

    drag.onCancel = (cancelEvent) => {
      if (cancelEvent.pointerId !== drag.pointerId) return;
      cancelDrag();
    };
    window.addEventListener("pointermove", drag.onMove, { passive: false });
    window.addEventListener("pointerup", drag.onEnd);
    window.addEventListener("pointercancel", drag.onCancel);
    row.setPointerCapture(event.pointerId);
  }

  async function submitOrder(order: string[]) {
    const round = orderingState?.round;
    if (!ctx.connected() || !round || selectedTeamIndex === null || round.phase !== "active") return;
    orderingStatus.textContent = "";
    try {
      const payload = await ctx.send({
        roundId: round.id,
        teamsRevision: orderingState.teamsRevision,
        teamIndex: selectedTeamIndex,
        order,
      });
      if (payload.state) orderingState = payload.state;
      confirmStatus(orderingStatus, tr("✓ Gespeichert"));
    } catch (error) {
      orderingStatus.textContent =
        (error instanceof Error ? error.message : String(error)) ||
        tr("Die Spielleitung konnte nicht erreicht werden.");
      haptic([80, 40, 80]);
    }
    render();
  }

  function renderOrdering() {
    const round = orderingState.round!;
    orderingStep.classList.remove("is-preview");
    orderingTeam.textContent = orderingState.teams[selectedTeamIndex!] || "";
    setQuizText(orderingTitle, round.title);
    setQuizText(orderingPrompt, round.phase === "active" ? round.prompt : "");
    const active = round.phase === "active";
    orderingCountdown.hidden = !active;
    orderingList.hidden = !active;
    if (!active) {
      if (activeDrag) cancelDrag(false);
      orderingStatus.textContent = "";
      return;
    }
    if (activeDrag) return;
    if (orderingStatus.textContent === tr("Die Aufgabe ist noch nicht freigegeben."))
      orderingStatus.textContent = "";
    orderingList.classList.remove("saving", "locked-pending");
    orderingCountdown.dataset.deadline = String(round.deadlineAt);
    setCountdown(orderingCountdown, String(Math.max(0, Math.ceil((round.deadlineAt - Date.now()) / 1000))));
    const order = round.teamOrder || round.shuffledItems.map((item) => item.id);
    const text = new Map(round.shuffledItems.map((item) => [item.id, item.text]));
    orderingList.replaceChildren();
    order.forEach((id, index) => {
      const row = document.createElement("li");
      row.className = "ordering-phone-item";
      row.dataset.index = String(index);
      row.setAttribute("aria-label", tr("{1}. Zum Umsortieren ziehen.", text.get(id)));
      const label = document.createElement("span");
      label.className = "ordering-item-text";
      setQuizText(label, text.get(id) ?? "");
      row.append(label);
      for (const direction of [-1, 1]) {
        const button = document.createElement("button");
        button.textContent = direction < 0 ? "↑" : "↓";
        button.setAttribute(
          "aria-label",
          label.textContent + (direction < 0 ? tr(" nach oben") : tr(" nach unten")),
        );
        const destination = index + direction;
        button.disabled = destination < 0 || destination >= order.length;
        button.addEventListener("click", () => submitOrder(moveOrder(order, index, destination)));
        row.append(button);
      }
      orderingList.append(row);
      row.addEventListener("pointerdown", (event) => {
        if (!(event.target instanceof HTMLButtonElement)) startPointerDrag(event, row, index, order);
      });
    });
  }

  function renderOrderingPreview() {
    if (activeDrag) cancelDrag(false);
    orderingStep.classList.add("is-preview");
    orderingTeam.textContent = currentState.teams[selectedTeamIndex!] || "";
    setQuizText(orderingTitle, "Order Up");
    setQuizText(orderingPrompt, "");
    orderingCountdown.hidden = false;
    orderingCountdown.removeAttribute("data-deadline");
    setCountdown(orderingCountdown, "–");
    orderingList.hidden = false;
    orderingList.classList.remove("saving", "locked-pending");
    orderingList.replaceChildren();
    for (let index = 0; index < 5; index += 1) {
      const row = document.createElement("li");
      row.className = "ordering-phone-item preview-placeholder";
      row.setAttribute("aria-hidden", "true");
      const placeholder = document.createElement("span");
      placeholder.className = "preview-placeholder-bar";
      row.append(placeholder);
      orderingList.append(row);
    }
    orderingStatus.textContent = "";
  }

  function receiveOrderingState(nextState: import("../../live-client").PlayerOrdering, shouldRender = true) {
    if (activeDrag) {
      deferredOrderingState = nextState;
      if (nextState.round?.id !== orderingState?.round?.id || nextState.round?.phase !== "active")
        cancelDrag();
      return;
    }
    orderingState = nextState;
    if (shouldRender) render();
  }

  root
    .querySelector<HTMLButtonElement>("#ordering-change-team")!
    .addEventListener("click", showTeamSelection);

  function render() {
    if (ctx.signal.aborted) return;
    orderingStep.hidden = false;
    if (orderingState.round) renderOrdering();
    else renderOrderingPreview();
  }
  return {
    update(snapshot) {
      currentState = snapshot.roster;
      const locked = orderingState?.round?.phase === "active" && snapshot.ordering.round?.phase !== "active";
      receiveOrderingState(snapshot.ordering, false);
      render();
      if (locked) confirmStatus(orderingStatus, tr("✓ Reihenfolge gesperrt"), true);
    },
    tick() {
      if (orderingState?.round?.phase === "active") {
        const seconds = Math.max(0, Math.ceil((orderingState.round.deadlineAt - Date.now()) / 1000));
        setCountdown(orderingCountdown, String(seconds));
        if (seconds === 0 && activeDrag) {
          cancelDrag();
          orderingList.classList.add("locked-pending");
          orderingStatus.textContent = "";
        }
      }
    },
    destroy() {
      cancelDrag(false);
    },
  };
}
