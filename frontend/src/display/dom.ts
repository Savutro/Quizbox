import { setQuizText } from "../quiz-text";
export function element<T extends keyof HTMLElementTagNameMap>(
  tag: T,
  className = "",
  text?: string,
  documentApi = document,
) {
  const node = documentApi.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) setQuizText(node, text);
  return node;
}

export function retryingLogo(className: string, source: string, retryDelay = 2000) {
  const logo = element("img", className);
  let retryTimer: number | undefined;
  logo.addEventListener("load", () => clearTimeout(retryTimer));
  logo.addEventListener("error", () => {
    clearTimeout(retryTimer);
    retryTimer = window.setTimeout(() => {
      if (!logo.isConnected) return;
      const separator = source.includes("?") ? "&" : "?";
      logo.src = `${source}${separator}retry=${Date.now()}`;
    }, retryDelay);
  });
  logo.src = source;
  logo.alt = "";
  logo.setAttribute("aria-hidden", "true");
  return logo;
}

export function transitionOverlay(source: HTMLElement) {
  const bounds = source.getBoundingClientRect();
  const overlay = source.cloneNode(true) as HTMLElement;
  overlay.classList.add("jeopardy-transition-overlay");
  overlay.setAttribute("aria-hidden", "true");
  Object.assign(overlay.style, {
    position: "fixed",
    top: `${bounds.top}px`,
    left: `${bounds.left}px`,
    width: `${bounds.width}px`,
    height: `${bounds.height}px`,
  });
  return { bounds, overlay };
}
