import { tr } from "../i18n.js";
import { state, saveState } from "../store.js";
import { formatInteger } from "../format-number.js";
import { publishScoreHistory, publishVictory } from "../presentation-host.js";
import { createScoreHistoryChart } from "../score-history-chart.js";
import { exportFinalResults } from "../final-export.js";
import { configuredGameIds } from "../game-catalog.js";

export async function mount(root: HTMLElement) {
  await saveState().catch((error) => console.error("Could not save before final standings:", error));
  const view = root.querySelector<HTMLElement>("#victory-view")!;
  const reveals = root.querySelector<HTMLElement>("#standing-reveals")!;
  const podium = root.querySelector<HTMLElement>("#podium")!;
  const exportStatus = root.querySelector<HTMLElement>("#final-export-status")!;
  const exportStatusText = exportStatus.querySelector<HTMLElement>("span")!;
  const exportRetry = exportStatus.querySelector<HTMLButtonElement>("button")!;
  const navigation = root.querySelector<HTMLElement>("#final-navigation")!;
  const previousButton = navigation.querySelector<HTMLButtonElement>('[data-direction="previous"]')!;
  const nextButton = navigation.querySelector<HTMLButtonElement>('[data-direction="next"]')!;
  const pageIndicator = navigation.querySelector<HTMLElement>("span")!;
  const gameIds = configuredGameIds(state.config!);
  const sorted = [...state.teams]
    .map((team, originalIndex) => ({ ...team, originalIndex }))
    .sort((a, b) => b.score - a.score || a.originalIndex - b.originalIndex);
  let previousScore: number;
  let previousRank = 0;
  const ranked = sorted.map((team, index) => {
    const rank = index === 0 || team.score < previousScore ? index + 1 : previousRank;
    previousScore = team.score;
    previousRank = rank;
    return { ...team, rank };
  });
  const byRank = new Map<number, typeof ranked>();
  ranked.forEach((team) => {
    if (!byRank.has(team.rank)) byRank.set(team.rank, []);
    byRank.get(team.rank)!.push(team);
  });
  const steps: HTMLElement[] = [];
  const presentationSteps: import("../contracts").Step[] = [];

  [...byRank.entries()]
    .filter(([rank]) => rank > 3)
    .sort(([a], [b]) => b - a)
    .forEach(([rank, teams]) => {
      const row = document.createElement("div");
      row.className = "standing-reveal";
      const names = teams.map((team) => team.name).join(" & ");
      const title = document.createElement("span");
      title.textContent = tr("Platz {1}: {2}", rank, names);
      row.append(title);
      const score = document.createElement("span");
      score.className = "standing-score";
      score.textContent = tr(" {1} Punkte", formatInteger(teams[0].score));
      row.append(score);
      reveals.append(row);
      steps.push(row);
      presentationSteps.push({ kind: "standing", rank, names, score: teams[0].score });
    });

  [3, 2, 1].forEach((rank) => {
    const teams = byRank.get(rank);
    if (!teams) return;
    const place = document.createElement("section");
    place.className = `podium-place rank-${rank}`;
    place.dataset.rank = String(rank);
    const number = document.createElement("div");
    number.className = "podium-rank";
    number.textContent = String(rank);
    const names = document.createElement("div");
    names.className = "podium-names";
    names.textContent = teams.map((team) => team.name).join(" & ");
    const score = document.createElement("div");
    score.className = "podium-score";
    score.textContent = tr("{1} Punkte", formatInteger(teams[0].score));
    place.append(number, names, score);
    podium.append(place);
    steps.push(place);
    presentationSteps.push({
      kind: "podium",
      rank,
      names: teams.map((team) => team.name).join(" & "),
      score: teams[0].score,
    });
  });

  const chart = createScoreHistoryChart(state.teams, state.scoreHistory);
  view.append(chart);
  let stepIndex = 0;
  let showingChart = false;
  let exportRunning = false;
  let statusTimer: number;
  async function runFinalExport() {
    if (exportRunning) return;
    exportRunning = true;
    clearTimeout(statusTimer);
    exportStatus.hidden = false;
    exportRetry.hidden = true;
    exportStatusText.textContent = tr("Endspiel-Export wird gespeichert …");
    try {
      const result = await exportFinalResults(state.teams, state.scoreHistory, gameIds);
      exportStatusText.textContent = `${result.created ? tr("Export gespeichert") : tr("Export bereits vorhanden")}: ${result.directory}`;
      statusTimer = window.setTimeout(() => {
        exportStatus.hidden = true;
      }, 9000);
    } catch (error) {
      console.error("Could not export final results:", error);
      exportStatusText.textContent = tr(
        "Export fehlgeschlagen: {1}",
        error instanceof Error ? error.message : String(error),
      );
      exportRetry.hidden = false;
    } finally {
      exportRunning = false;
    }
  }
  exportRetry.addEventListener("click", (event) => {
    event.stopPropagation();
    runFinalExport();
  });
  function publishSlide() {
    return showingChart
      ? publishScoreHistory(state.scoreHistory)
      : publishVictory(presentationSteps, stepIndex);
  }
  function renderSlide() {
    const onPodium = !showingChart;
    navigation.hidden = stepIndex < steps.length;
    view.classList.toggle("final-slide-mode", !onPodium);
    reveals.hidden = !onPodium;
    podium.hidden = !onPodium;
    view.querySelector<HTMLElement>(":scope > h1")!.hidden = !onPodium;
    chart.hidden = onPodium;
    pageIndicator.textContent = onPodium ? tr("Endstand") : tr("Punkteverlauf");
    previousButton.disabled = onPodium;
    nextButton.disabled = showingChart;
  }
  function next() {
    if (showingChart) return;
    if (stepIndex < steps.length) {
      const step = steps[stepIndex];
      step.classList.add("is-revealed");
      stepIndex += 1;
      if (step.dataset.rank === "1") runFinalExport();
    } else showingChart = true;
    renderSlide();
    publishSlide().catch(() => undefined);
  }
  function previous() {
    if (!showingChart) return;
    showingChart = false;
    renderSlide();
    publishSlide().catch(() => undefined);
  }
  function advance(event: MouseEvent) {
    if (
      event.target instanceof Element &&
      event.target.closest(".back-to-hub, #final-export-status, #final-navigation")
    )
      return;
    next();
  }
  function handleKeydown(event: KeyboardEvent) {
    if (event.target instanceof Element && event.target.closest?.("input, textarea, select")) return;
    if (event.key === "ArrowRight") {
      event.preventDefault();
      next();
    }
    if (event.key === "ArrowLeft" && stepIndex >= steps.length) {
      event.preventDefault();
      previous();
    }
  }
  publishVictory(presentationSteps, 0).catch(() => undefined);
  renderSlide();
  view.addEventListener("click", advance);
  previousButton.addEventListener("click", previous);
  nextButton.addEventListener("click", next);
  document.addEventListener("keydown", handleKeydown);
  return () => {
    clearTimeout(statusTimer);
    view.removeEventListener("click", advance);
    previousButton.removeEventListener("click", previous);
    nextButton.removeEventListener("click", next);
    document.removeEventListener("keydown", handleKeydown);
  };
}
