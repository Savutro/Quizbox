import type { Sync, SyncRound } from "../../contracts";
import { word } from "../words";
import { tr } from "../../i18n";
import { element } from "../../display/dom";

type Roster = Pick<Sync, "participants" | "syncTeams" | "votingMode">;

export function modeTitle(s: Roster) {
  return s.votingMode === "pending"
    ? "Sync Up"
    : "Sync Up · " + word(s.votingMode === "room" ? "roomMode" : "teamMode");
}

export function participant(s: Roster, id: string) {
  const p = s.participants.find((m) => m.id === id);
  if (!p) return tr("Keine Auswahl");
  if (
    s.votingMode === "room" &&
    s.participants.some((m) => m.id !== id && m.name.toLowerCase() === p.name.toLowerCase())
  ) {
    return p.name + " (" + s.syncTeams.find((t) => t.id === p.syncTeamId)?.name + ")";
  }
  return p.name;
}

export function representatives(s: Roster, r: SyncRound) {
  return (
    word("voter") +
    " · " +
    r.activeIds
      .flat()
      .map((id) => participant(s, id))
      .join(", ")
  );
}

export function favourites(s: Roster, r: SyncRound) {
  if (!r.favouriteIds?.length) return word("noFavourite");
  return (
    word("favourites") +
    " · " +
    r.favouriteIds.map((id) => participant(s, id) + " × " + r.voteCounts?.[id]).join(" / ")
  );
}

export function addTally(container: HTMLElement, s: Roster, r: SyncRound) {
  if (s.votingMode !== "room") return;
  const tally = element("div", "sync-tally");
  tally.append(element("strong", "", favourites(s, r)));
  const others = Object.entries(r.voteCounts ?? {}).filter(([id]) => !r.favouriteIds?.includes(id));
  if (others.length)
    tally.append(element("span", "", others.map(([id, n]) => participant(s, id) + " × " + n).join(" · ")));
  container.append(tally);
}
