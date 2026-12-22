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
      choices.replaceChildren();
      tick();
      setQuizText(prompt, r?.prompt ?? (own ? word("wait") : ""));
      status.textContent = own ? "" : word("minimum");
      if (!r) return;
      const active = r.activeIds[ctx.teamIndex] ?? [];
      if (!own || !active.includes(own.id)) {
        status.textContent = word("bench");
        return;
      }
      if (r.phase === "prepared") {
        status.textContent = word("active");
        return;
      }
      if (r.phase !== "active") {
        status.textContent = "+" + (r.results?.[ctx.teamIndex]?.points ?? 0);
        return;
      }
      status.textContent = tr("Wähle eine Person");
      for (const id of active) {
        const b = element("button", "sync-account-choice", s.participants.find((p) => p.id === id)?.name);
        b.classList.toggle("selected", r.ownSelectionId === id);
        b.onclick = () => send("vote", { roundId: r.id, selectedParticipantId: id });
        choices.append(b);
      }
    },
  };
}
