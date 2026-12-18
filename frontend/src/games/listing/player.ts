export function appendUniqueItem(items: string[], value: string) {
  const item = value.trim();
  if (!item) return { items, error: "empty" };
  if (items.some((candidate) => candidate.toLocaleLowerCase() === item.toLocaleLowerCase())) {
    return { items, error: "duplicate" };
  }
  return { items: [...items, item], error: null };
}
