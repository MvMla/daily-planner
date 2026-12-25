import { subtasksFor } from "../../core/task-completion.js?v=26";

const h = (text) => String(text ?? "").replace(/[&<>"]/g, (char) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[char]));

export function subtaskView(task) {
  const subtasks = subtasksFor(task);
  const completed = subtasks.filter(({ count, doneCount }) => count === doneCount).length;
  return `<div class="listing-detail subtask-progress">
    <div class="today-section-head"><strong>小任务 ${completed} / ${subtasks.length} 项</strong></div>
    ${subtasks.map(({ title, count, doneCount }, index) => {
      const label = h(title);
      return count === 1
        ? `<label class="subtask-progress-row">
          <input type="checkbox" data-subtask="${index}" ${doneCount === 1 ? "checked" : ""}>
          <span>${label}</span>
        </label>`
        : `<div class="subtask-progress-row">
          <span class="subtask-progress-title">${label}</span>
          <div class="subtask-controls">
            <button type="button" class="today-button" data-subtask="${index}" data-subtask-delta="-1"
              aria-label="${label} 减少一次" ${doneCount === 0 ? "disabled" : ""}>−</button>
            <output aria-label="已完成 ${doneCount} 次，共 ${count} 次">${doneCount} / ${count} 次</output>
            ${doneCount === count ? '<span class="subtask-done" aria-label="已达标">✓</span>' : ""}
            <button type="button" class="today-button" data-subtask="${index}" data-subtask-delta="1"
              aria-label="${label} 完成一次" ${doneCount === count ? "disabled" : ""}>＋</button>
          </div>
        </div>`;
    }).join("")}
  </div>`;
}
