// The quiz projection uses a Unicode line separator between language variants.
// Preserve authored punctuation, ordinary line breaks and plain-text input.
export function setQuizText(node: HTMLElement, text: string) {
  const split = text.indexOf("\u2028");
  if (split < 0) {
    node.textContent = text;
    return;
  }
  // A single wrapper keeps both lines in the same grid cell or flex item.
  const block = node.ownerDocument.createElement("span");
  block.className = "quiz-copy";
  const translation = node.ownerDocument.createElement("span");
  translation.className = "quiz-translation";
  translation.textContent = text.slice(split + 1);
  block.append(text.slice(0, split), " ", translation);
  node.replaceChildren(block);
}
