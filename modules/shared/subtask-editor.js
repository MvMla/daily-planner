import { enterView } from "../../core/motion.js?v=26";

export function mountSubtaskEditor(fieldset) {
  fieldset.innerHTML = `<legend>小任务</legend>
    <div class="subtask-editor-rows"></div>
    <div class="today-actions"><button type="button" class="today-button" data-add-subtask>＋ 添加小任务</button></div>`;
  const rows = fieldset.querySelector(".subtask-editor-rows");
  const add = fieldset.querySelector("[data-add-subtask]");

  function append({ title = "", count = 1 } = {}) {
    const row = document.createElement("div");
    row.className = "subtask-editor-row";
    row.innerHTML = `<label>小任务内容<input name="subtaskTitle" maxlength="80" required></label>
      <label>次数<input name="subtaskCount" type="number" min="1" step="1" required></label>
      <button class="today-button" type="button" aria-label="移除此小任务" data-remove-subtask>移除</button>`;
    row.querySelector("input").value = title;
    row.querySelector('input[type="number"]').value = count;
    rows.append(row);
    updateRemoveButtons();
    return row;
  }

  function updateRemoveButtons() {
    for (const button of rows.querySelectorAll("[data-remove-subtask]")) button.disabled = rows.children.length === 1;
  }

  add.addEventListener("click", () => {
    const row = append();
    enterView(row);
    row.querySelector("input").focus();
  });
  rows.addEventListener("click", (event) => {
    const button = event.target.closest("[data-remove-subtask]");
    if (!button || rows.children.length <= 1) return;
    const row = button.closest(".subtask-editor-row");
    const next = row.nextElementSibling || row.previousElementSibling;
    row.remove();
    updateRemoveButtons();
    next.querySelector("input").focus();
  });

  function set(subtasks = []) {
    rows.replaceChildren();
    if (subtasks.length) subtasks.forEach(append);
    else append();
  }
  set();
  return {
    set,
    setVisible(visible) {
      fieldset.hidden = fieldset.disabled = !visible;
    },
    values() {
      return [...rows.children].map((row) => ({
        title: row.querySelector('[name="subtaskTitle"]').value,
        count: row.querySelector('[name="subtaskCount"]').valueAsNumber,
      }));
    },
  };
}
