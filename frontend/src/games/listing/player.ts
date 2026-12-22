import { setQuizText } from "../../quiz-text";
import { tr } from "../../i18n.js";
import { setCountdown } from "../../components/timer";
import type * as Api from "../../contracts";
import type { PlayerContext, PlayerView } from "../../player/modules";
import { haptic, confirmStatus } from "../../player/feedback";
import template from "./phone.html?raw";
export { template };
export function appendUniqueItem(items: string[], value: string) {
  const item = value.trim();
  if (!item) return { items, error: "empty" };
  if (items.some((candidate) => candidate.toLocaleLowerCase() === item.toLocaleLowerCase())) {
    return { items, error: "duplicate" };
  }
  return { items: [...items, item], error: null };
}
export function mount(root: HTMLElement, ctx: PlayerContext<"listing">): PlayerView {
  const { teamIndex: selectedTeamIndex, changeTeam: showTeamSelection } = ctx;
  let currentState: Api.Roster;

  const listingStep = root.querySelector<HTMLElement>("#listing-step")!;
  const listingTeam = root.querySelector<HTMLElement>("#listing-team")!;
  const listingTitle = root.querySelector<HTMLElement>("#listing-title")!;
  const listingPrompt = root.querySelector<HTMLElement>("#listing-prompt")!;
  const listingCountdown = root.querySelector<HTMLOutputElement>("#listing-countdown")!;
  const listingItemCount = root.querySelector<HTMLElement>("#listing-item-count")!;
  const listingForm = root.querySelector<HTMLFormElement>("#listing-entry-form")!;
  const listingEntry = root.querySelector<HTMLInputElement>("#listing-entry")!;
  const listingAdd = listingForm.querySelector<HTMLButtonElement>("button[type='submit']")!;
  const listingItems = root.querySelector<HTMLElement>("#listing-items")!;
  const listingStatus = root.querySelector<HTMLElement>("#listing-phone-status")!;
  let listingState: import("../../live-client").PlayerListing;
  let listingPendingSaves = 0;
  let listingSaveChain = Promise.resolve();
  let listingLocalRoundId: string | null = null;
  let listingLocalItems: string[] = [];
  let listingSaveError = "";
  function focusListingEntry() {
    const round = listingState?.round;
    if (!round || round.phase !== "active" || round.teamSubmitted) return;
    requestAnimationFrame(() => {
      if (!listingEntry.hidden && !listingEntry.disabled && listingEntry.isConnected) {
        listingEntry.focus({ preventScroll: true });
      }
    });
  }

  function saveListingItems(items: string[]) {
    const round = listingState?.round;
    if (
      !ctx.connected() ||
      !round ||
      selectedTeamIndex === null ||
      round.phase !== "active" ||
      round.teamSubmitted
    )
      return listingSaveChain;
    const requestData = {
      roundId: round.id,
      teamsRevision: listingState.teamsRevision,
      teamIndex: selectedTeamIndex,
      items: [...items],
    };
    listingLocalItems = [...items];
    listingSaveError = "";
    listingPendingSaves += 1;
    renderListing();
    focusListingEntry();
    listingSaveChain = listingSaveChain
      .catch(() => undefined)
      .then(async () => {
        const payload = await ctx.send(requestData);
        if (payload.state) listingState = payload.state;
      })
      .catch((error) => {
        listingSaveError =
          (error instanceof Error ? error.message : String(error)) ||
          tr("Die Spielleitung konnte nicht erreicht werden.");
        haptic([80, 40, 80]);
      })
      .finally(() => {
        listingPendingSaves -= 1;
        if (listingPendingSaves === 0 && listingState?.round?.id === listingLocalRoundId) {
          listingLocalItems = [...(listingState.round.teamItems || listingLocalItems)];
        }
        render();
        focusListingEntry();
      });
    return listingSaveChain;
  }

  function renderListing() {
    const round = listingState.round!;
    listingStep.classList.remove("is-preview");
    const active = round.phase === "active";
    if (listingLocalRoundId !== round.id) {
      listingLocalRoundId = round.id;
      listingLocalItems = [...(round.teamItems || [])];
      listingPendingSaves = 0;
      listingSaveChain = Promise.resolve();
      listingSaveError = "";
    } else if (listingPendingSaves === 0 && !round.teamSubmitted) {
      listingLocalItems = [...(round.teamItems || listingLocalItems)];
    }
    listingTeam.textContent = listingState.teams[selectedTeamIndex!] || "";
    setQuizText(listingTitle, round.title);
    setQuizText(listingPrompt, round.prompt);
    setCountdown(
      listingCountdown,
      active ? String(Math.max(0, Math.ceil((round.deadlineAt - Date.now()) / 1000))) : "0",
    );
    listingCountdown.dataset.deadline = active ? String(round.deadlineAt) : "";
    listingForm.hidden = !active || round.teamSubmitted;
    listingItems.hidden = !active;
    if (!active) {
      listingStatus.textContent = tr("Eure Liste ist gesperrt.");
      listingItemCount.textContent = tr("{1} Einträge", listingLocalItems.length);
      return;
    }
    const items = listingLocalItems;
    listingItemCount.textContent = tr("{1} Einträge", items.length);
    listingEntry.disabled = false;
    listingAdd.disabled = false;
    listingItems.replaceChildren();
    items.forEach((text, index) => {
      const row = document.createElement("li");
      const label = document.createElement("span");
      label.textContent = text;
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "listing-remove";
      remove.setAttribute("aria-label", tr("{1} löschen", text));
      remove.innerHTML = `
      <svg aria-hidden="true" viewBox="0 0 24 24">
        <path d="M8 3h8l1 2h4v2H3V5h4l1-2Zm-2 6h12l-1 12H7L6 9Zm3 2v8h2v-8H9Zm4 0v8h2v-8h-2Z"/>
      </svg>`;
      remove.disabled = round.teamSubmitted;
      remove.addEventListener("click", () => {
        saveListingItems(items.filter((_, itemIndex) => itemIndex !== index));
        focusListingEntry();
      });
      row.append(label, remove);
      listingItems.append(row);
    });
    if (listingSaveError) {
      listingStatus.textContent = listingSaveError;
    } else if (round.teamSubmitted) {
      listingStatus.textContent = tr("Eure Liste wurde abgegeben.");
    } else {
      listingStatus.textContent = "";
      listingStatus.classList.remove("feedback-confirmed");
    }
    focusListingEntry();
  }

  function renderListingPreview() {
    listingStep.classList.add("is-preview");
    listingTeam.textContent = currentState.teams[selectedTeamIndex!] || "";
    setQuizText(listingTitle, "List It");
    setQuizText(listingPrompt, tr("Die Aufgabe wird gleich eingeblendet."));
    setCountdown(listingCountdown, "–");
    listingCountdown.removeAttribute("data-deadline");
    listingItemCount.textContent = tr("0 Einträge");
    listingForm.hidden = false;
    listingEntry.value = "";
    listingEntry.disabled = true;
    listingAdd.disabled = true;
    listingItems.hidden = false;
    listingItems.replaceChildren();
    for (let index = 0; index < 3; index += 1) {
      const row = document.createElement("li");
      row.className = "preview-placeholder";
      row.setAttribute("aria-hidden", "true");
      const placeholder = document.createElement("span");
      placeholder.className = "preview-placeholder-bar";
      row.append(placeholder);
      listingItems.append(row);
    }
    listingStatus.textContent = tr("Die Aufgabe ist noch nicht freigegeben.");
  }

  root.querySelector<HTMLButtonElement>("#listing-change-team")!.addEventListener("click", showTeamSelection);
  listingForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const value = listingEntry.value;
    const round = listingState?.round;
    if (!value.trim() || !round || round.teamSubmitted) return;
    const items = round.teamItems || [];
    const currentItems = listingLocalRoundId === round.id ? listingLocalItems : items;
    const appended = appendUniqueItem(currentItems, value);
    if (appended.error === "duplicate") {
      listingStatus.textContent = tr("Dieser Eintrag steht bereits in eurer Liste.");
      listingEntry.focus({ preventScroll: true });
      return;
    }
    if (appended.error) return;
    listingEntry.value = "";
    listingEntry.focus({ preventScroll: true });
    saveListingItems(appended.items);
  });

  function render() {
    if (ctx.signal.aborted) return;
    listingStep.hidden = false;
    if (listingState.round) renderListing();
    else renderListingPreview();
  }
  return {
    update(snapshot) {
      currentState = snapshot.roster;
      const locked = listingState?.round?.phase === "active" && snapshot.listing.round?.phase !== "active";
      listingState = snapshot.listing;
      render();
      if (locked) confirmStatus(listingStatus, tr("✓ Liste gesperrt"), true);
    },
    tick() {
      if (listingState?.round?.phase === "active") {
        setCountdown(
          listingCountdown,
          String(Math.max(0, Math.ceil((listingState.round.deadlineAt - Date.now()) / 1000))),
        );
      }
    },
  };
}
