import { tr } from "../i18n.js";
const cache = new Map<string, Promise<string>>();
export function loadTemplate(path: string) {
  let pending = cache.get(path);
  if (!pending) {
    pending = fetch(path)
      .then((response) => {
        if (!response.ok) throw new Error(path + tr(" konnte nicht geladen werden."));
        return response.text();
      })
      .catch((error) => {
        cache.delete(path);
        throw error;
      });
    cache.set(path, pending);
  }
  return pending;
}
