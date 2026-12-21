import { tr } from "../../i18n.js";
import { setCountdown } from "../../components/timer";
import type * as Api from "../../contracts";
import type { PlayerContext, PlayerView } from "../../player/modules";
import { haptic } from "../../player/feedback";
import template from "./phone.html?raw";
export { template };
export function findOwnSyncParticipant(state: {
  participants: { id: string; name: string; syncTeamId: string }[];
  selfParticipantId?: string;
}) {
  return state?.participants.find((item) => item.id === state.selfParticipantId) || null;
}
export function mount(root: HTMLElement, ctx: PlayerContext<"sync">): PlayerView {
  const syncRegisterStep = root.querySelector<HTMLElement>("#sync-register-step")!;
  const syncRegisterTeam = root.querySelector<HTMLElement>("#sync-register-team")!;
  const syncTeamSelection = root.querySelector<HTMLElement>("#sync-team-selection")!;
  const syncNameSelection = root.querySelector<HTMLElement>("#sync-name-selection")!;
  const syncRegistrationBack = root.querySelector<HTMLButtonElement>("#sync-registration-back")!;
  const syncTeamChoices = root.querySelector<HTMLElement>("#sync-team-choices")!;
  const syncTeamCreateForm = root.querySelector<HTMLFormElement>("#sync-team-create-form")!;
  const syncTeamName = root.querySelector<HTMLInputElement>("#sync-team-name")!;
  const syncRegisterForm = root.querySelector<HTMLFormElement>("#sync-register-form")!;
  const syncName = root.querySelector<HTMLInputElement>("#sync-name")!;
  const syncRegisterStatus = root.querySelector<HTMLElement>("#sync-register-status")!;
  const syncStep = root.querySelector<HTMLElement>("#sync-step")!;
  const syncTeam = root.querySelector<HTMLElement>("#sync-team")!;
  const syncEditRegistration = root.querySelector<HTMLButtonElement>("#sync-edit-registration")!;
  const syncShowTeamRename = root.querySelector<HTMLButtonElement>("#sync-show-team-rename")!;
  const syncRenameSelf = root.querySelector<HTMLButtonElement>("#sync-rename-self")!;
  const syncCancelTeamRename = root.querySelector<HTMLButtonElement>("#sync-cancel-team-rename")!;
  const syncMemberActions = root.querySelector<HTMLElement>("#sync-member-actions")!;
  const syncTeamRenameForm = root.querySelector<HTMLFormElement>("#sync-team-rename-form")!;
  const syncTeamRename = root.querySelector<HTMLInputElement>("#sync-team-rename")!;
  const syncPrompt = root.querySelector<HTMLElement>("#sync-prompt")!;
  const syncCountdown = root.querySelector<HTMLOutputElement>("#sync-countdown")!;
  const syncChoices = root.querySelector<HTMLElement>("#sync-person-choices")!;
  const syncStatus = root.querySelector<HTMLElement>("#sync-phone-status")!;
  let syncState: Api.Sync;
  let editingSyncRegistration = false;
  let selectedSyncTeamId: string | null = null;
  let syncRegistrationStage = "teams";
  function ownSyncParticipant() {
    return findOwnSyncParticipant(syncState);
  }

  function showSyncRegistration() {
    editingSyncRegistration = true;
    const own = ownSyncParticipant();
    if (own && !selectedSyncTeamId) selectedSyncTeamId = own.syncTeamId;
    if (!syncState?.syncTeams.some((team) => team.id === selectedSyncTeamId)) selectedSyncTeamId = null;
    const closed = Boolean(syncState?.rosterLocked && !own);
    const selectedTeam = syncState?.syncTeams.find((team) => team.id === selectedSyncTeamId);
    syncRegisterTeam.textContent = selectedTeam?.name || "";
    syncTeamChoices.replaceChildren();
    (syncState?.syncTeams || []).forEach((team) => {
      const choice = document.createElement("button");
      choice.type = "button";
      choice.className = `sync-account-choice${team.id === selectedSyncTeamId ? " selected" : ""}`;
      choice.textContent = team.name;
      choice.addEventListener("click", () => {
        selectedSyncTeamId = team.id;
        syncRegistrationStage = "name";
        showSyncRegistration();
      });
      syncTeamChoices.append(choice);
    });
    syncName.value = own?.name || "";
    syncName.disabled = closed || !selectedTeam;
    const registrationSubmit = syncRegisterForm.querySelector<HTMLButtonElement>("button[type=submit]")!;
    registrationSubmit.disabled = closed || !selectedTeam;
    registrationSubmit.textContent =
      own?.syncTeamId === selectedSyncTeamId ? tr("Name speichern") : tr("Beitreten");
    syncTeamSelection.hidden = syncRegistrationStage !== "teams";
    syncNameSelection.hidden = syncRegistrationStage !== "name" || !selectedTeam;
    syncRegisterForm.hidden = closed || !selectedTeam;
    syncTeamCreateForm.hidden = Boolean(syncState?.rosterLocked);
    syncRegisterStatus.textContent = closed ? tr("Wähle dein bestehendes Spielerkonto.") : "";
    syncRegisterStep.hidden = false;
    syncStep.hidden = true;
    if (syncRegistrationStage === "name") queueMicrotask(() => syncName.focus({ preventScroll: true }));
  }

  function renderSync() {
    const own = ownSyncParticipant();
    if (syncState?.rosterLocked && own) editingSyncRegistration = false;
    if (!syncState || !own || editingSyncRegistration) {
      showSyncRegistration();
      return;
    }
    syncRegisterStep.hidden = true;
    syncStep.hidden = false;
    const ownTeam = syncState.syncTeams.find((team) => team.id === own.syncTeamId);
    syncTeam.textContent = `${ownTeam?.name || "?"} · ${own.name}`;
    syncTeamRename.value = ownTeam?.name || "";
    syncTeamRenameForm.hidden = true;
    syncMemberActions.hidden = syncState.rosterLocked;
    const round = syncState.round;
    syncChoices.replaceChildren();
    const teammates = syncState.participants.filter((item) => item.syncTeamId === own.syncTeamId);
    const active = round?.phase === "active";
    teammates.forEach((person) => {
      const choice = document.createElement("button");
      choice.type = "button";
      choice.className = `sync-person-choice${round?.ownSelectionId === person.id ? " selected" : ""}`;
      choice.textContent = person.id === own.id ? `${person.name} (ich)` : person.name;
      choice.disabled = !active;
      choice.addEventListener("click", () => saveSyncVote(person.id));
      syncChoices.append(choice);
    });
    syncStep.classList.toggle("is-preview", !active);
    if (!syncState.rosterLocked) {
      syncPrompt.textContent = tr("Warten auf alle Mitspielenden");
      setCountdown(syncCountdown, "");
      syncStatus.textContent = "";
      return;
    }
    if (!round) {
      syncPrompt.textContent = tr("Warten auf den nächsten Prompt");
      setCountdown(syncCountdown, "");
      syncStatus.textContent = "";
      return;
    }
    syncPrompt.textContent =
      round.phase === "prepared"
        ? ""
        : round.phase === "active"
          ? round.prompt || tr("Wähle eine Person")
          : tr("Ergebnis");
    setCountdown(
      syncCountdown,
      active
        ? String(Math.max(0, Math.ceil((round.deadlineAt - Date.now()) / 1000)))
        : round.phase === "prepared"
          ? String(round.timeLimitSeconds)
          : "0",
    );
    syncStatus.textContent = "";
  }

  async function saveSyncVote(selectedParticipantId: string) {
    const round = syncState?.round;
    if (!ctx.connected() || !round || round.phase !== "active") return;
    try {
      const payload = await ctx.send({ action: "vote", roundId: round.id, selectedParticipantId });
      if (payload.state) syncState = payload.state;
      haptic(40);
      render();
    } catch (error) {
      syncStatus.textContent =
        (error instanceof Error ? error.message : String(error)) ||
        tr("Die Auswahl konnte nicht gespeichert werden.");
      haptic([80, 40, 80]);
    }
  }

  syncEditRegistration.addEventListener("click", () => {
    selectedSyncTeamId = null;
    syncRegistrationStage = "teams";
    showSyncRegistration();
  });
  syncRegistrationBack.addEventListener("click", () => {
    syncRegistrationStage = "teams";
    showSyncRegistration();
  });
  syncRenameSelf.addEventListener("click", () => {
    selectedSyncTeamId = ownSyncParticipant()?.syncTeamId || null;
    syncRegistrationStage = "name";
    showSyncRegistration();
  });
  syncShowTeamRename.addEventListener("click", () => {
    syncTeamRenameForm.hidden = false;
    syncMemberActions.hidden = true;
    syncTeamRename.focus({ preventScroll: true });
  });
  syncCancelTeamRename.addEventListener("click", () => {
    syncTeamRenameForm.hidden = true;
    syncMemberActions.hidden = false;
  });
  syncTeamCreateForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const name = syncTeamName.value.trim();
    if (!name) return;
    syncRegisterStatus.textContent = tr("Team wird erstellt …");
    try {
      const payload = await ctx.send({ action: "create", name });
      if (payload.state) syncState = payload.state;
      selectedSyncTeamId = syncState.syncTeams.at(-1)!.id;
      syncRegistrationStage = "name";
      syncTeamName.value = "";
      showSyncRegistration();
    } catch (error) {
      syncRegisterStatus.textContent =
        (error instanceof Error ? error.message : String(error)) ||
        tr("Das Team konnte nicht erstellt werden.");
    }
  });
  syncTeamRenameForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const own = ownSyncParticipant();
    const name = syncTeamRename.value.trim();
    if (!own || !name) return;
    try {
      const payload = await ctx.send({
        action: "rename",
        syncTeamId: own.syncTeamId,
        name,
      });
      if (payload.state) syncState = payload.state;
      render();
    } catch (error) {
      syncStatus.textContent =
        (error instanceof Error ? error.message : String(error)) ||
        tr("Das Team konnte nicht umbenannt werden.");
    }
  });
  syncRegisterForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const name = syncName.value.trim();
    if (!name || !selectedSyncTeamId || !syncState) return;
    syncRegisterStatus.textContent = tr("Wird registriert …");
    try {
      const payload = await ctx.send({
        action: "register",
        teamsRevision: syncState.teamsRevision,
        syncTeamId: selectedSyncTeamId,
        name,
      });
      if (payload.state) syncState = payload.state;
      editingSyncRegistration = false;
      render();
    } catch (error) {
      syncRegisterStatus.textContent =
        (error instanceof Error ? error.message : String(error)) ||
        tr("Die Registrierung ist fehlgeschlagen.");
    }
  });

  function render() {
    if (ctx.signal.aborted) return;
    renderSync();
  }
  return {
    update(snapshot) {
      syncState = snapshot.sync;
      render();
    },
    tick() {
      if (syncState?.round?.phase !== "active") return;
      setCountdown(
        syncCountdown,
        String(Math.max(0, Math.ceil((syncState.round.deadlineAt - Date.now()) / 1000))),
      );
    },
  };
}
