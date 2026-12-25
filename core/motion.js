const easing = "cubic-bezier(.2, .78, .25, 1)";
const reduced = matchMedia("(prefers-reduced-motion: reduce)");

function play(element, keyframes, duration) {
  if (!element?.animate || reduced.matches) return;
  return element.animate(keyframes, { duration, easing });
}

export function enterView(element) {
  play(element, [{ opacity: 0, transform: "translateY(8px)" }, { opacity: 1, transform: "translateY(0)" }], 210);
}

export function confirmControl(element) {
  play(element, [
    { transform: "scale(.88)" }, { transform: "scale(1.06)", offset: .65 }, { transform: "scale(1)" },
  ], 185);
}

export function closeDialog(dialog) {
  if (!dialog.open || dialog.hasAttribute("data-closing")) return;
  const animation = play(dialog, [
    { opacity: 1, transform: "translateY(0) scale(1)" },
    { opacity: 0, transform: "translateY(8px) scale(.985)" },
  ], 145);
  if (!animation) { dialog.close(); return; }
  dialog.setAttribute("data-closing", "");
  const finish = () => {
    if (dialog.open) dialog.close();
    dialog.removeAttribute("data-closing");
  };
  animation.finished.then(finish, finish);
}

export function animateMeter(element, previousWidth) {
  if (previousWidth && element && previousWidth !== element.style.width) {
    play(element, [{ width: previousWidth }, { width: element.style.width }], 290);
  }
}

export function animateOrder(list, before) {
  if (reduced.matches) return;
  for (const row of list.querySelectorAll("[data-id]")) {
    const oldTop = before.get(row.dataset.id);
    if (oldTop === undefined) continue;
    const delta = oldTop - row.getBoundingClientRect().top;
    if (delta) play(row, [{ transform: `translateY(${delta}px)` }, { transform: "translateY(0)" }], 205);
  }
}
