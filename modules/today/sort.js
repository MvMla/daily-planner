export function bindTaskSorting(list, move) {
  const controller = new AbortController();
  const options = { signal: controller.signal };
  const rows = () => [...list.querySelectorAll("li[data-id]")];

  let drag;

  function clearMarkers() {
    for (const row of rows()) {
      row.removeAttribute("data-sort-source");
      row.removeAttribute("data-sort-drop");
    }
  }

  function cancel() {
    if (!drag) return;
    const { handle, pointerId } = drag;
    drag = undefined;
    clearMarkers();
    if (handle.hasPointerCapture(pointerId)) handle.releasePointerCapture(pointerId);
  }

  function findDrop(event) {
    const box = list.getBoundingClientRect();
    if (event.clientX < box.left || event.clientX > box.right ||
      event.clientY < box.top - 12 || event.clientY > box.bottom + 12) return null;
    const candidates = rows().filter((row) => row.dataset.id !== drag.id);
    if (!candidates.length) return null;

    const next = candidates.find((row) => {
      const rect = row.getBoundingClientRect();
      return event.clientY < rect.top + rect.height / 2;
    });
    return { before: next?.dataset.id ?? null, marker: next || candidates.at(-1) };
  }

  list.addEventListener("pointerdown", (event) => {
    const handle = event.target.closest("[data-sort-task]");
    if (!handle || event.button !== 0 || drag) return;
    drag = { id: handle.dataset.sortTask, handle, pointerId: event.pointerId, fromY: event.clientY, active: false };
    handle.setPointerCapture(event.pointerId);
  }, options);

  list.addEventListener("pointermove", (event) => {
    if (!drag || drag.pointerId !== event.pointerId) return;
    if (!drag.active && Math.abs(event.clientY - drag.fromY) < 5) return;
    drag.active = true;
    clearMarkers();
    drag.handle.closest("li").dataset.sortSource = "true";
    const drop = findDrop(event);
    if (drop) drop.marker.dataset.sortDrop = drop.before === null ? "after" : "before";
  }, options);

  list.addEventListener("pointerup", (event) => {
    if (!drag || drag.pointerId !== event.pointerId) return;
    const { id, active } = drag;
    const drop = active ? findDrop(event) : null;
    cancel();
    if (drop) move(id, drop.before);
  }, options);

  for (const event of ["pointercancel", "lostpointercapture"]) {
    list.addEventListener(event, ({ pointerId }) => {
      if (drag?.pointerId === pointerId) cancel();
    }, options);
  }

  list.addEventListener("keydown", (event) => {
    const handle = event.target.closest("[data-sort-task]");
    if (!handle) return;
    if (event.key === "Escape" && drag) {
      cancel();
      return;
    }
    if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
    event.preventDefault();
    const current = rows();
    const id = handle.dataset.sortTask;
    const index = current.findIndex((row) => row.dataset.id === id);
    const target = index + (event.key === "ArrowUp" ? -1 : 1);
    if (target < 0 || target >= current.length) return;
    const other = current.filter((row) => row.dataset.id !== id);
    move(id, other[target]?.dataset.id ?? null);
  }, options);

  return {
    cancel,
    stop() {
      cancel();
      controller.abort();
    },
  };
}
