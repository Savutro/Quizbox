import { serverError, tr, language, syncLanguage } from "../i18n.js";
import { confirmAction } from "../confirm-dialog.js";
import { configuredGames } from "../game-catalog.js";
import { setLibrary, setGameStarted, loadQuizConfig, loadQuizLibrary, saveState, state } from "../store.js";
import { publishStandby } from "../presentation-host.js";

async function control(
  action: string,
  extra: { name?: string; newName?: string; variationId?: string } = {},
) {
  const base = "/api/v1/instances";
  const target =
    action === "create"
      ? base
      : base + "/" + encodeURIComponent(extra.name ?? "") + (action === "activate" ? "/activate" : "");
  const response = await fetch(target, {
    method: action === "rename" ? "PATCH" : action === "delete" ? "DELETE" : "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action, ...extra }),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(serverError(payload.error) || `HTTP ${response.status}`);
  setLibrary(payload);
  return payload;
}

function formatTime(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.valueOf())
    ? tr("Unbekannt")
    : new Intl.DateTimeFormat(language, {
        dateStyle: "medium",
        timeStyle: "short",
      }).format(date);
}

function reloadAt(path: string) {
  window.history.replaceState(null, "", path);
  window.location.reload();
}

export async function mount(root: HTMLElement) {
  if (state.gameStarted) await saveState();
  if (state.library?.activeInstanceName) await publishStandby();
  const groups = root.querySelector<HTMLElement>("#master-save-groups")!;
  const form = root.querySelector<HTMLFormElement>("#master-new-form")!;
  const nameInput = root.querySelector<HTMLInputElement>("#master-slot-name")!;
  const configSelect = root.querySelector<HTMLSelectElement>("#master-config")!;
  const errorLine = root.querySelector<HTMLElement>("#master-new-error")!;
  const picker = root.querySelector<HTMLSelectElement>("#ui-language")!;
  picker.value = language;
  picker.onchange = async () => {
    picker.disabled = true;
    try {
      const response = await fetch("/api/v1/language", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(picker.value),
      });
      if (!response.ok) throw new Error();
      syncLanguage(await response.json());
    } catch {
      picker.value = language;
      picker.disabled = false;
      errorLine.textContent = tr("Sprache konnte nicht gespeichert werden.");
    }
  };
  const initialError = state.library?.configError;
  let library = await loadQuizLibrary();
  const variations = new Map<
    string,
    {
      id: string;
      url: string;
      title: string;
      valid: boolean;
      games?: ReturnType<typeof configuredGames>;
      error?: string;
    }
  >();
  if (initialError) errorLine.textContent = initialError;

  async function switchSlot(action: string, payload: object, destination: string) {
    const wasStarted = state.gameStarted;
    setGameStarted(false);
    try {
      await control(action, payload);
      reloadAt(`/#/${destination}`);
    } catch (error) {
      setGameStarted(wasStarted);
      throw error;
    }
  }

  await Promise.all(
    library.variations.map(async (item) => {
      try {
        const config = await loadQuizConfig(item.url);
        variations.set(item.id, {
          ...item,
          title: config.title,
          games: configuredGames(config),
          valid: true,
        });
      } catch (error) {
        variations.set(item.id, {
          ...item,
          title: item.id,
          valid: false,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }),
  );

  function renderConfigOptions() {
    configSelect.replaceChildren();
    [...variations.values()]
      .sort((a, b) => a.title.localeCompare(b.title, language))
      .forEach((config) => {
        const option = document.createElement("option");
        option.value = config.id;
        option.textContent = config.valid ? config.title : tr("{1} (ungültig)", config.title);
        option.disabled = !config.valid;
        configSelect.append(option);
      });
    const available = [...variations.values()].some(({ valid }) => valid);
    form.querySelector<HTMLButtonElement>("button")!.disabled = !available;
    if (!available)
      errorLine.textContent = tr("Legt eine gültige Quiz-Variante unter quiz-data/variations ab.");
  }

  function actionButton(text: string, className: string, action: () => Promise<void>) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = className;
    button.textContent = text;
    button.addEventListener("click", async () => {
      button.disabled = true;
      try {
        await action();
      } catch (error) {
        errorLine.textContent = error instanceof Error ? error.message : String(error);
      } finally {
        button.disabled = false;
      }
    });
    return button;
  }

  function renameGame(current: string) {
    const dialog = root.querySelector<HTMLDialogElement>("#rename-game")!;
    const input = dialog.querySelector("input")!;
    input.maxLength = nameInput.maxLength;
    input.pattern = nameInput.pattern;
    input.value = current;
    dialog.returnValue = "";
    dialog.showModal();
    input.select();
    return new Promise<string | null>((resolve) => {
      dialog.addEventListener("close", () => resolve(dialog.returnValue === "save" ? input.value : null), {
        once: true,
      });
    });
  }

  function renderSlots() {
    root.querySelector("#save-count")!.textContent = String(library.instances.length);
    groups.replaceChildren();
    if (!library.instances.length) {
      const empty = document.createElement("p");
      empty.className = "master-empty panel";
      empty.textContent = tr("Noch keine gespeicherten Spiele.");
      groups.append(empty);
      return;
    }
    const byConfig = new Map<string, import("../contracts").Instance[]>();
    library.instances.forEach((instance) => {
      if (!byConfig.has(instance.variationId)) byConfig.set(instance.variationId, []);
      byConfig.get(instance.variationId)!.push(instance);
    });
    byConfig.forEach((instances, variationId) => {
      const section = document.createElement("section");
      section.className = "master-save-group";
      const heading = document.createElement("h3");
      heading.textContent = variations.get(variationId)?.title || tr("{1} (Variante fehlt)", variationId);
      section.append(heading);
      const grid = document.createElement("div");
      grid.className = "master-save-grid";
      instances.forEach((instance) => {
        const card = document.createElement("article");
        card.className = `master-save-card panel${instance.name === library.activeInstanceName ? " active" : ""}`;
        const title = document.createElement("h4");
        title.textContent = instance.name;
        const detail = document.createElement("p");
        const status = instance.hasState
          ? tr("Spiel begonnen")
          : instance.hasResults
            ? tr("Nur historische Ergebnisse")
            : tr("Noch nicht begonnen");
        const lastStarted = instance.lastStartedAt
          ? tr(" · Zuletzt gestartet: {1}", formatTime(instance.lastStartedAt))
          : "";
        detail.textContent = `${status}${instance.hasResults ? tr(" · Ergebnisse vorhanden") : ""}${lastStarted}`;
        const actions = document.createElement("div");
        actions.className = "master-save-actions";
        actions.append(
          actionButton(tr("Fortsetzen"), "primary-button", async () => {
            await switchSlot("activate", { name: instance.name }, instance.hasState ? "hub" : "setup");
          }),
        );
        (actions.lastElementChild as HTMLButtonElement).disabled =
          !instance.variationAvailable || !variations.get(variationId)?.valid;
        actions.append(
          actionButton(tr("Umbenennen"), "secondary-button", async () => {
            const name = await renameGame(instance.name);
            if (name === null) return;
            library = await control("rename", { name: instance.name, newName: name });
            renderSlots();
          }),
        );
        actions.append(
          actionButton(tr("Löschen"), "danger-button", async () => {
            const resultWarning = instance.hasResults
              ? tr(" Die bisherigen Ergebnisse werden mit der Instanz archiviert.")
              : "";
            if (
              !(await confirmAction({
                title: tr("Spiel löschen?"),
                message: tr("«{1}» wird aus der Spielauswahl entfernt.{2}", instance.name, resultWarning),
                confirmLabel: tr("Löschen"),
              }))
            )
              return;
            const wasActive = instance.name === library.activeInstanceName;
            const wasStarted = state.gameStarted;
            if (wasActive) setGameStarted(false);
            try {
              library = await control("delete", { name: instance.name });
            } catch (error) {
              setGameStarted(wasStarted);
              throw error;
            }
            if (wasActive) reloadAt("/#/master");
            else renderSlots();
          }),
        );
        if (!instance.variationAvailable) {
          const warning = document.createElement("p");
          warning.className = "master-save-warning";
          warning.textContent = tr("Die zugehörige Quiz-Variante fehlt.");
          card.append(title, detail, warning, actions);
        } else card.append(title, detail, actions);
        grid.append(card);
      });
      section.append(grid);
      groups.append(section);
    });
  }

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    errorLine.textContent = "";
    const button = form.querySelector<HTMLButtonElement>("button")!;
    button.disabled = true;
    try {
      await switchSlot("create", { name: nameInput.value, variationId: configSelect.value }, "intro");
    } catch (error) {
      errorLine.textContent = error instanceof Error ? error.message : String(error);
      button.disabled = false;
    }
  });

  function renderModules() {
    const strip = root.querySelector<HTMLElement>("#module-strip")!;
    const games = variations.get(configSelect.value)?.games ?? [];
    strip.hidden = games.length === 0;
    strip.replaceChildren(tr("Spielmodule"));
    for (const game of games) {
      const entry = document.createElement("span");
      const image = new Image(36, 36);
      image.src = game.logo;
      image.alt = "";
      entry.append(image, game.label);
      strip.append(entry);
    }
  }
  renderConfigOptions();
  configSelect.addEventListener("change", renderModules);
  renderModules();
  renderSlots();
}
