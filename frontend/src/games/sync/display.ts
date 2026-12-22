import { tr } from "../../i18n.js";
import { setCountdown } from "../../components/timer";
import type { AnimationContext, SceneContext } from "../../display/modules";
import { element } from "../../display/dom.js";
import { formatInteger } from "../../format-number.js";
import type { GameState, TimedRound } from "../../display/types.js";
interface Round extends TimedRound {
  activeIds: string[][];
  submittedCount: number;
  results: {
    syncTeamId: string;
    synced: boolean;
    points: number;
    votes: { participantId: string; selectedParticipantId: string }[];
  }[];
}
interface SyncState extends GameState<Round> {
  rosterLocked: boolean;
  connectedParticipantIds?: string[];
  syncTeams: { id: string; name: string }[];
  participants: { id: string; name: string; syncTeamId: string }[];
}
export function sync(syncState: SyncState) {
  const screen = element("section", "display-screen module-surface sync display-sync");
  const round = syncState?.round;
  const shell = element("div", "sync-shell");
  const heading = element("header", "sync-heading");
  const status = element("p", "");
  const content = element("main", "");
  status.setAttribute("aria-live", "polite");
  content.id = "sync-content";
  heading.append(element("h1", "", "Sync Up"), status);
  shell.append(heading, content);
  screen.append(shell);

  if (!syncState?.rosterLocked) {
    const connected = new Set(syncState?.connectedParticipantIds || []);
    status.textContent = tr("Alle Mitspielenden wählen auf dem Handy ihr Team und tragen ihren Namen ein.");
    const teams = element("div", "sync-roster");
    syncState?.syncTeams.forEach((team) => {
      const card = element("section", "sync-roster-team");
      card.append(element("h2", "", team.name));
      const members = syncState.participants.filter((person) => person.syncTeamId === team.id);
      if (!members.length) card.append(element("p", "", tr("Noch niemand registriert")));
      members.forEach((person) =>
        card.append(
          element("div", `sync-roster-person${connected.has(person.id) ? " connected" : ""}`, person.name),
        ),
      );
      teams.append(card);
    });
    content.append(teams);
    return screen;
  }
  if (!round) {
    status.textContent = tr("Warten auf den nächsten Prompt");
    return screen;
  }
  if (!["results", "distributed"].includes(round.phase)) {
    status.textContent =
      round.phase === "active"
        ? tr("{1} von {2} Antworten gewählt", round.submittedCount, round.activeIds.flat().length)
        : "";
    const panel = element("section", "sync-prompt-panel");
    panel.append(element("h2", "", round.prompt));
    const timer = element("output", "sync-host-timer");
    setCountdown(
      timer,
      round.phase === "active"
        ? String(Math.max(0, Math.ceil((round.deadlineAt - Date.now()) / 1000)))
        : String(round.timeLimitSeconds),
    );
    if (round.deadlineAt) timer.dataset.deadline = String(round.deadlineAt);
    panel.append(timer);
    content.append(panel);
    return screen;
  }
  heading.hidden = true;
  content.append(element("h2", "sync-result-prompt", round.prompt));
  const teams = element("div", "sync-result-teams");
  round.results.forEach((result) => {
    const card = element("section", `sync-result-team${result.synced ? " synced" : ""}`);
    card.dataset.syncTeamId = result.syncTeamId;
    card.append(
      element("h2", "", syncState.syncTeams.find((team) => team.id === result.syncTeamId)?.name || "?"),
      element("strong", "sync-result-points", `+${formatInteger(result.points)}`),
    );
    result.votes.forEach((vote) => {
      const voter = syncState.participants.find((person) => person.id === vote.participantId)?.name || "?";
      const selected =
        syncState.participants.find((person) => person.id === vote.selectedParticipantId)?.name ||
        tr("Keine Auswahl");
      card.append(element("div", "sync-result-vote", `${voter} → ${selected}`));
    });
    teams.append(card);
  });
  content.append(teams);
  return screen;
}

export const scenes = { sync: (_presentation: unknown, _root: HTMLElement, state: SyncState) => sync(state) };

export function sceneKey({ presentation, snapshot }: SceneContext) {
  if (presentation.screen === "sync") {
    const round = snapshot.sync?.round;
    if (!snapshot.sync?.rosterLocked) return "sync:lobby";
    if (!round) return "sync:waiting";
    const view = ["results", "distributed"].includes(round.phase) ? "results" : round.phase;
    return `sync:${round.id}:${view}`;
  }
  return presentation.screen;
}
const animatedSyncRounds = new Set<string>();
export function animation({
  presentation,
  nextPresentation,
  root,
  awards: changes,
  snapshot,
}: AnimationContext) {
  const round = snapshot.sync?.round;
  if (
    !presentation ||
    presentation.screen !== "sync" ||
    nextPresentation.screen !== "sync" ||
    !round ||
    animatedSyncRounds.has(round.id) ||
    !["results", "distributed"].includes(round.phase) ||
    !Array.isArray(round.results)
  )
    return null;
  const resultBySyncTeam = new Map(round.results.map((result) => [result.syncTeamId, result]));
  const expectedPoints = new Map<number, number>();
  snapshot.sync.syncTeams.forEach((team) =>
    team.quizTeamIndices.forEach((teamIndex) => {
      expectedPoints.set(teamIndex, resultBySyncTeam.get(team.id)?.points || 0);
    }),
  );
  const awards = changes;
  if (
    !awards.some(({ points }) => points > 0) ||
    awards.some(({ points, teamIndex }) => points !== (expectedPoints.get(teamIndex) || 0))
  )
    return null;
  const origins = awards.map(({ teamIndex }) => {
    const syncTeam = snapshot.sync.syncTeams.find((team) => team.quizTeamIndices.includes(teamIndex));
    return (
      root
        .querySelector(`.sync-result-team[data-sync-team-id="${syncTeam?.id}"] .sync-result-points`)
        ?.getBoundingClientRect() || null
    );
  });
  animatedSyncRounds.add(round.id);
  return { awards: awards.filter(({ points }) => points > 0), origins };
}
