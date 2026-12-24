import { favourites, participant, modeTitle } from "./room";
import { setQuizText } from "../../quiz-text";
import { word } from "../words";
import { tr } from "../../i18n";
import { setCountdown } from "../../components/timer";
import { element } from "../../display/dom";
import type { PlayerContext, PlayerView } from "../../player/modules";
import type { Sync } from "../../contracts";
import template from "./phone.html?raw";
export { template };
export function mount(root: HTMLElement, ctx: PlayerContext<"sync">): PlayerView {
  const form = root.querySelector("form")!,
    input = root.querySelector("input")!,
    title = root.querySelector("strong")!,
    prompt = root.querySelector("h2")!,
    timer = root.querySelector("output")!,
    choices = root.querySelector(".sync-account-choices")!,
    status = root.querySelector("p")!;
  let current: Sync;
  function send(action: string, extra: object) {
    ctx
      .send({ action, teamsRevision: current.teamsRevision, teamIndex: ctx.teamIndex, ...extra })
      .catch((e) => (status.textContent = e.message));
  }
  form.onsubmit = (e) => {
    e.preventDefault();
    send("register", { name: input.value });
  };
  function tick() {
    const r = current?.round;
    timer.hidden = r?.phase !== "active";
    if (r && !timer.hidden)
      setCountdown(timer, String(Math.max(0, Math.ceil((r.deadlineAt - Date.now()) / 1000))));
  }
  return {
    tick,
    update({ sync: s }) {
      current = s;
      const own = s.participants.find((p) => p.id === s.selfParticipantId);
      title.textContent = [s.teams[ctx.teamIndex], own?.name].filter(Boolean).join(" · ");
      form.hidden = s.rosterLocked;
      const r = s.round;
      const scroll = choices.scrollTop;
      choices.replaceChildren();
      const room = s.votingMode === "room";
      choices.classList.toggle("room", room);
      tick();
      setQuizText(prompt, r?.prompt ?? (own ? word("wait") : ""));
      status.textContent = own ? modeTitle(s) : word("minimum");
      if (!r) return;
      const active = r.activeIds[ctx.teamIndex] ?? [];
      if (room && (r.phase === "results" || r.phase === "distributed")) {
        status.textContent = favourites(s, r) + " · +" + (r.results?.[ctx.teamIndex]?.points ?? 0);
        return;
      }
      if (!own || !active.includes(own.id)) {
        status.textContent =
          room && active.length ? word("voter") + " · " + participant(s, active[0]) : word("bench");
        return;
      }
      if (r.phase === "prepared") {
        status.textContent = room ? word("roomRule") : word("active");
        return;
      }
      if (r.phase !== "active") {
        status.textContent = "+" + (r.results?.[ctx.teamIndex]?.points ?? 0);
        return;
      }
      status.textContent = room
        ? word("roomMode") + " · " + tr("Wähle eine Person")
        : tr("Wähle eine Person");
      function choice(id: string) {
        const b = element("button", "sync-account-choice", s.participants.find((p) => p.id === id)?.name);
        b.classList.toggle("selected", r?.ownSelectionId === id);
        b.setAttribute("aria-pressed", String(r?.ownSelectionId === id));
        b.onclick = () => send("vote", { roundId: r?.id, selectedParticipantId: id });
        choices.append(b);
      }
      if (room) {
        for (const team of s.syncTeams) {
          choices.append(element("h3", "", team.name));
          s.participants.filter((p) => p.syncTeamId === team.id).forEach((p) => choice(p.id));
        }
        choices.scrollTop = scroll;
      } else active.forEach(choice);
    },
  };
}
