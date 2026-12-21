import { tr } from "../../i18n.js";
import { board as boardState } from "./progress";
import type * as Api from "../../contracts";
import { renderMedia } from "../../media.js";
import { firstReveal, state, saveState } from "../../store.js";
import { setScoreTarget } from "../../scoreboard.js";
import { connectToBuzzer, controlBuzzer } from "../../buzzer-client.js";
import { commandJeopardyAudio, publishJeopardy } from "./presentation";
import { scheduleTextFit } from "../../fit-text.js";
import { formatInteger } from "../../format-number.js";
import { hostCommand } from "../../slot-api.js";

export async function mount(root: HTMLElement, { showRules }: { showRules: () => Promise<void> }) {
  const boardView = root.querySelector<HTMLElement>("#jeopardy-board-view")!;
  const questionView = root.querySelector<HTMLElement>("#jeopardy-question-view")!;
  const board = root.querySelector<HTMLElement>("#board")!;
  const revealNextCategory = root.querySelector<HTMLButtonElement>("#jeopardy-reveal-next")!;
  const revealAllCategories = root.querySelector<HTMLButtonElement>("#jeopardy-reveal-all")!;
  const revealProgress = root.querySelector<HTMLElement>("#jeopardy-reveal-progress")!;
  const questionContent = root.querySelector<HTMLElement>("#question-content")!;
  const answerContent = root.querySelector<HTMLElement>("#answer-content")!;
  const privateSolutionLabel = root.querySelector<HTMLElement>("#jeopardy-private-solution-label")!;
  const privateSolutionButton = root.querySelector<HTMLButtonElement>("#private-solution-button")!;
  const questionValue = root.querySelector<HTMLElement>("#question-value")!;
  const revealButton = root.querySelector<HTMLButtonElement>("#reveal-button")!;
  const audioControls = root.querySelector<HTMLElement>("#audio-controls")!;
  const audioTracks = root.querySelector<HTMLElement>("#audio-tracks")!;
  const audioStatus = root.querySelector<HTMLElement>("#audio-status")!;
  const buzzerConnection = root.querySelector<HTMLElement>("#buzzer-connection")!;
  const buzzerStatus = root.querySelector<HTMLElement>("#buzzer-host-status")!;
  const buzzerPanel = root.querySelector<HTMLElement>("#buzzer-panel")!;
  const buzzerActive = root.querySelector<HTMLElement>("#buzzer-active")!;
  const buzzerActiveTeam = root.querySelector<HTMLElement>("#buzzer-active-team")!;
  const buzzerActiveRemove = root.querySelector<HTMLButtonElement>("#buzzer-active-remove")!;
  const buzzerEmpty = root.querySelector<HTMLElement>("#buzzer-empty")!;
  const buzzerEmptyDetail = root.querySelector<HTMLElement>("#buzzer-empty-detail")!;
  const buzzerQueueCount = root.querySelector<HTMLElement>("#buzzer-queue-count")!;
  const buzzOrder = root.querySelector<HTMLElement>("#buzz-order")!;
  const buzzerControl = root.querySelector<HTMLButtonElement>("#buzzer-control-button")!;
  const rulesButton = root.querySelector<HTMLButtonElement>("#jeopardy-rules-button")!;
  let buzzerState: Api.Buzzer | null = null;
  let buzzerConnected = false;
  let privateSolutionPreview = false;
  rulesButton.addEventListener("click", () =>
    showRules().catch((error) => window.alert(error instanceof Error ? error.message : String(error))),
  );
  root.querySelector<HTMLElement>("#jeopardy-title")!.textContent = "Jeopardy";
  const categoryCount = state.config!.games.jeopardy!.categories.length;
  const firstRevealVisit = await firstReveal("jeopardy");
  boardState.visibleCategories = firstRevealVisit && !boardState.activeQuestion ? 0 : categoryCount;
  function updateRevealControls() {
    const complete = boardState.visibleCategories >= categoryCount;
    revealProgress.textContent = tr(
      "{1} von {2} Kategorien auf dem Display",
      boardState.visibleCategories,
      categoryCount,
    );
    revealNextCategory.disabled = complete;
    revealAllCategories.disabled = complete;
  }
  async function revealCategories(count: number) {
    const previous = boardState.visibleCategories;
    boardState.visibleCategories = Math.min(categoryCount, count);
    updateRevealControls();
    revealNextCategory.disabled = true;
    revealAllCategories.disabled = true;
    try {
      await publishJeopardy();
    } catch (error) {
      boardState.visibleCategories = previous;
      window.alert(
        tr(
          "Kategorien konnten nicht angezeigt werden: {1}",
          error instanceof Error ? error.message : String(error),
        ),
      );
    }
    updateRevealControls();
  }
  revealNextCategory.addEventListener("click", () => revealCategories(boardState.visibleCategories + 1));
  revealAllCategories.addEventListener("click", () => revealCategories(categoryCount));
  updateRevealControls();
  await publishJeopardy();

  function activeQuestionId() {
    return boardState.activeQuestion
      ? `${boardState.activeQuestion!.categoryIndex}:${boardState.activeQuestion!.rowIndex}`
      : null;
  }

  function currentRound() {
    return buzzerState?.round.questionId === activeQuestionId() ? buzzerState.round : null;
  }

  function renderBuzzer() {
    buzzOrder.replaceChildren();
    const round = currentRound();
    const buzzes = round?.buzzes || [];
    const activeBuzz = buzzes[0] || null;
    buzzerPanel.dataset.state = !buzzerConnected
      ? "disconnected"
      : !round?.open
        ? "closed"
        : activeBuzz
          ? "buzzed"
          : "open";

    async function removeBuzz(buzz: Api.Buzz, button: HTMLButtonElement) {
      button.disabled = true;
      try {
        buzzerState = await controlBuzzer("remove", {
          questionId: activeQuestionId(),
          teamIndex: buzz.teamIndex,
        });
        renderBuzzer();
      } catch (error) {
        buzzerPanel.dataset.state = "error";
        buzzerStatus.textContent = tr(
          "Team konnte nicht entfernt werden: {1}",
          error instanceof Error ? error.message : String(error),
        );
        button.disabled = false;
      }
    }

    buzzerActive.hidden = !activeBuzz;
    buzzerEmpty.hidden = Boolean(activeBuzz);
    if (activeBuzz) {
      buzzerActiveTeam.textContent = activeBuzz.teamName;
      buzzerActive.setAttribute("aria-label", tr("{1} antwortet jetzt", activeBuzz.teamName));
      buzzerActive.setAttribute("aria-current", "true");
      buzzerActiveRemove.textContent = "×";
      buzzerActiveRemove.setAttribute(
        "aria-label",
        tr("{1} aus der Buzzer-Reihenfolge entfernen", activeBuzz.teamName),
      );
      buzzerActiveRemove.onclick = () => removeBuzz(activeBuzz, buzzerActiveRemove);
    } else {
      buzzerActive.removeAttribute("aria-label");
      buzzerActive.removeAttribute("aria-current");
      buzzerActiveRemove.onclick = null;
      buzzerEmptyDetail.textContent = round?.open
        ? tr("Der Buzzer ist offen und wartet auf ein Team.")
        : tr("Der Buzzer ist noch geschlossen.");
    }

    const queuedBuzzes = buzzes.slice(1);
    buzzerQueueCount.textContent = `${queuedBuzzes.length} ${queuedBuzzes.length === 1 ? tr("Team") : tr("Teams")}`;
    queuedBuzzes.forEach((buzz, index) => {
      const item = document.createElement("li");
      const position = document.createElement("span");
      position.className = "buzz-position";
      position.textContent = String(index + 2);
      const name = document.createElement("span");
      name.className = "buzz-team-name";
      name.textContent = buzz.teamName;
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "buzz-remove-button";
      remove.textContent = "×";
      remove.setAttribute("aria-label", tr("{1} aus der Buzzer-Reihenfolge entfernen", buzz.teamName));
      remove.title = tr("{1} entfernen", buzz.teamName);
      remove.addEventListener("click", () => removeBuzz(buzz, remove));
      item.append(position, name, remove);
      buzzOrder.append(item);
    });
    if (!round?.open) {
      buzzerStatus.textContent = tr("Gebt die Buzzer frei, sobald die Spieler bereit sind.");
      buzzerControl.textContent = tr("Buzzer freigeben");
    } else if (!buzzes.length) {
      buzzerStatus.textContent = tr("Die Buzzer sind offen. Warten auf ein Team…");
      buzzerControl.textContent = tr("Buzzer zurücksetzen");
    } else {
      buzzerStatus.textContent = tr("{1} antwortet.", activeBuzz.teamName);
      buzzerControl.textContent = tr("Buzzer zurücksetzen");
    }
  }

  function setBuzzerConnection(connected: boolean) {
    buzzerConnected = connected;
    buzzerConnection.textContent = connected
      ? tr("Live verbunden")
      : tr("Verbindung wird wiederhergestellt…");
    buzzerConnection.classList.toggle("connected", connected);
    renderBuzzer();
  }

  const disconnectBuzzer = connectToBuzzer((nextState) => {
    buzzerState = nextState;
    renderBuzzer();
  }, setBuzzerConnection);

  buzzerControl.addEventListener("click", async () => {
    const questionId = activeQuestionId();
    if (!questionId) return;
    buzzerControl.disabled = true;
    try {
      const action = currentRound()?.open ? "reset" : "open";
      buzzerState = await controlBuzzer(action, { questionId });
      renderBuzzer();
    } catch (error) {
      buzzerPanel.dataset.state = "error";
      buzzerStatus.textContent = tr(
        "Buzzer-Fehler: {1}",
        error instanceof Error ? error.message : String(error),
      );
    } finally {
      buzzerControl.disabled = false;
    }
  });

  function handleScoreChange(event: Event) {
    if (event instanceof CustomEvent && event.detail.source !== "manual")
      publishJeopardy().catch(console.error);
  }
  window.addEventListener("quiz-score-changed", handleScoreChange);

  function setTileUsed(tile: HTMLElement, used: boolean) {
    tile.classList.toggle("used", used);

    if (used) {
      tile.title = tr("Frage wiederherstellen");
      tile.setAttribute("aria-label", tr("{1}, verwendet. Wiederherstellen.", tile.dataset.availableLabel));
    } else {
      tile.removeAttribute("title");
      tile.setAttribute("aria-label", tile.dataset.availableLabel ?? "");
    }
  }

  function renderBoard() {
    const { categories, values } = state.config!.games.jeopardy!;
    board.replaceChildren();
    board.style.gridTemplateColumns = `repeat(${categories.length}, minmax(0, 1fr))`;
    board.style.gridTemplateRows = `minmax(0, 1.1fr) repeat(${values.length}, minmax(0, 1fr))`;
    categories.forEach((category) => {
      const heading = document.createElement("div");
      heading.className = "category";
      heading.textContent = category.name;
      board.append(heading);
    });
    values.forEach((value, rowIndex) =>
      categories.forEach((category, categoryIndex) => {
        const tile = document.createElement("button");
        tile.type = "button";
        tile.className = "tile";
        tile.textContent = formatInteger(value);
        tile.dataset.row = String(rowIndex);
        tile.dataset.category = String(categoryIndex);
        tile.dataset.availableLabel = tr("{1} für {2} Punkte", category.name, formatInteger(value));
        setTileUsed(tile, boardState.usedTiles.has(`${categoryIndex}:${rowIndex}`));
        const tileId = `${categoryIndex}:${rowIndex}`;
        const publishTileHighlight = (highlighted: boolean) => {
          if (boardState.activeQuestion || tile.classList.contains("used")) return;
          publishJeopardy(highlighted ? tileId : null).catch(() => undefined);
        };
        tile.addEventListener("pointerenter", () => publishTileHighlight(true));
        tile.addEventListener("pointerleave", () => publishTileHighlight(false));
        tile.addEventListener("focus", () => publishTileHighlight(true));
        tile.addEventListener("blur", () => publishTileHighlight(false));
        const restore = (event: Event) => {
          if (!tile.classList.contains("used")) return;
          event.preventDefault();
          boardState.usedTiles.delete(`${categoryIndex}:${rowIndex}`);
          setTileUsed(tile, false);
          saveState().catch(() => undefined);
          publishJeopardy().catch(() => undefined);
        };
        tile.addEventListener("contextmenu", restore);
        tile.addEventListener("click", (event) => {
          if (tile.classList.contains("used")) restore(event);
          else openQuestion(tile, categoryIndex, rowIndex);
        });
        board.append(tile);
      }),
    );
  }

  function fitBoard() {
    const width = board.clientWidth;
    const height = board.clientHeight;
    if (!width || !height) return;
    const columnWidth = width / state.config!.games.jeopardy!.categories.length;
    const rowHeight = height / (state.config!.games.jeopardy!.values.length + 1.1);
    board.style.setProperty(
      "--category-font-size",
      `${Math.max(6, Math.min(21, columnWidth * 0.15, rowHeight * 0.32))}px`,
    );
    board.style.setProperty(
      "--tile-font-size",
      `${Math.max(8, Math.min(35, columnWidth * 0.27, rowHeight * 0.48))}px`,
    );
    board.style.setProperty(
      "--board-gap",
      `${Math.max(1, Math.min(5, columnWidth * 0.02, rowHeight * 0.04))}px`,
    );
    board.style.setProperty(
      "--cell-padding",
      `${Math.max(1, Math.min(12, columnWidth * 0.05, rowHeight * 0.1))}px`,
    );
  }

  function fitQuestionText() {
    if (!questionView.hidden) scheduleTextFit(root.querySelector<HTMLElement>("#card-content")!);
  }

  function audioTrackControls(track: Api.Track, target: string) {
    const row = document.createElement("div");
    row.className = "audio-track-controls";
    const label = document.createElement("strong");
    label.textContent = track.label;
    row.append(label);
    [
      ["play", tr("▶ Abspielen")],
      ["pause", tr("⏸ Pause")],
      ["restart", tr("↺ Neustart")],
    ].forEach(([action, text]) => {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = text;
      button.addEventListener("click", async () => {
        row.querySelectorAll<HTMLButtonElement>("button").forEach((item) => {
          item.disabled = true;
        });
        audioStatus.textContent = tr("Befehl wird an den Beamer gesendet…");
        try {
          await commandJeopardyAudio(action, target);
          audioStatus.textContent = `${track.label}: ${text.replace(/^[^ ]+ /, "")}`;
        } catch (error) {
          audioStatus.textContent = tr(
            "Audiobefehl fehlgeschlagen: {1}",
            error instanceof Error ? error.message : String(error),
          );
        } finally {
          row.querySelectorAll<HTMLButtonElement>("button").forEach((item) => {
            item.disabled = false;
          });
        }
      });
      row.append(button);
    });
    return row;
  }

  function renderAudioControls(item: Api.Tile, answerRevealed: boolean) {
    audioTracks.replaceChildren();
    if (!answerRevealed && item.questionAudio)
      audioTracks.append(audioTrackControls(item.questionAudio, "question"));
    if (answerRevealed && item.answerAudio)
      audioTracks.append(audioTrackControls(item.answerAudio, "answer"));
    if (audioTracks.childElementCount) {
      const stop = document.createElement("button");
      stop.type = "button";
      stop.className = "audio-stop-button";
      stop.textContent = tr("■ Stoppen");
      stop.addEventListener("click", async () => {
        stop.disabled = true;
        try {
          await commandJeopardyAudio("stop");
          audioStatus.textContent = tr("Wiedergabe gestoppt");
        } catch (error) {
          audioStatus.textContent = tr(
            "Audiobefehl fehlgeschlagen: {1}",
            error instanceof Error ? error.message : String(error),
          );
        } finally {
          stop.disabled = false;
        }
      });
      audioTracks.append(stop);
    }
    audioControls.hidden = !audioTracks.childElementCount;
  }

  function displayQuestion() {
    const { categoryIndex, rowIndex, answerRevealed } = boardState.activeQuestion!;
    const category = state.config!.games.jeopardy!.categories[categoryIndex];
    const item = category.questions[rowIndex];
    questionValue.textContent = tr(
      "±{1} Punkte",
      formatInteger(state.config!.games.jeopardy!.values[rowIndex]),
    );
    renderMedia(questionContent, item.question, item.questionImage, fitQuestionText);
    renderMedia(answerContent, item.answer, item.answerImage, fitQuestionText);
    renderAudioControls(item, answerRevealed);
    const showingPrivateSolution = privateSolutionPreview && !answerRevealed;
    questionContent.hidden = answerRevealed || showingPrivateSolution;
    answerContent.hidden = !answerRevealed && !showingPrivateSolution;
    answerContent.classList.toggle("answer-only", answerRevealed || showingPrivateSolution);
    answerContent.classList.toggle("private-answer-preview", showingPrivateSolution);
    privateSolutionLabel.hidden = !showingPrivateSolution;
    privateSolutionButton.hidden = answerRevealed;
    privateSolutionButton.textContent = showingPrivateSolution ? tr("Frage ansehen") : tr("Lösung ansehen");
    privateSolutionButton.setAttribute("aria-pressed", String(showingPrivateSolution));
    revealButton.hidden = answerRevealed && !category.reviewQuestionAfterAnswer;
    revealButton.textContent = answerRevealed ? tr("Frage nochmals anzeigen") : tr("Antwort anzeigen");
    boardView.hidden = true;
    questionView.hidden = false;
    rulesButton.hidden = true;
    fitQuestionText();
  }

  function syncScoreTarget() {
    const tile = boardState.activeQuestion;
    setScoreTarget(
      tile
        ? {
            roundId: tile.categoryIndex + ":" + tile.rowIndex,
            value: state.config!.games.jeopardy!.values[tile.rowIndex],
          }
        : null,
    );
  }
  function openQuestion(tile: HTMLElement, categoryIndex: number, rowIndex: number) {
    boardState.visibleCategories = categoryCount;
    updateRevealControls();
    boardState.activeQuestion = { categoryIndex, rowIndex, answerRevealed: false };
    privateSolutionPreview = false;
    boardState.usedTiles.add(`${categoryIndex}:${rowIndex}`);
    setTileUsed(tile, true);
    syncScoreTarget();
    displayQuestion();
    saveState().catch(() => undefined);
    commandJeopardyAudio("stop").catch(() => undefined);
  }

  revealButton.addEventListener("click", () => {
    const category = state.config!.games.jeopardy!.categories[boardState.activeQuestion!.categoryIndex];
    privateSolutionPreview = false;
    boardState.activeQuestion!.answerRevealed = boardState.activeQuestion!.answerRevealed
      ? !category.reviewQuestionAfterAnswer
      : true;
    displayQuestion();
    saveState().catch(() => undefined);
    commandJeopardyAudio("stop").catch(() => undefined);
  });

  privateSolutionButton.addEventListener("click", () => {
    privateSolutionPreview = !privateSolutionPreview;
    displayQuestion();
  });

  root.querySelector<HTMLButtonElement>("#continue-button")!.addEventListener("click", () => {
    if (currentRound()?.open) controlBuzzer("close").catch(() => undefined);
    commandJeopardyAudio("stop").catch(() => undefined);
    boardState.activeQuestion = null;
    privateSolutionPreview = false;
    syncScoreTarget();
    questionView.hidden = true;
    boardView.hidden = false;
    updateRevealControls();
    rulesButton.hidden = false;
    requestAnimationFrame(fitBoard);
    saveState().catch(() => undefined);
    publishJeopardy().catch(() => undefined);
  });

  renderBoard();
  const observer = new ResizeObserver(fitBoard);
  observer.observe(board);
  const questionObserver = new ResizeObserver(fitQuestionText);
  questionObserver.observe(root.querySelector<HTMLElement>("#card-content")!);
  if (boardState.activeQuestion) {
    syncScoreTarget();
    displayQuestion();
  } else {
    syncScoreTarget();
    requestAnimationFrame(fitBoard);
  }
  return () => {
    if (boardState.activeQuestion) commandJeopardyAudio("stop").catch(() => undefined);
    if (currentRound()?.open) {
      hostCommand("buzzer", { action: "close" }, true).catch(() => undefined);
    }
    observer.disconnect();
    questionObserver.disconnect();
    disconnectBuzzer();
    window.removeEventListener("quiz-score-changed", handleScoreChange);
  };
}
