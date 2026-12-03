"use strict";

const storageKey = "schulplan-webdemo-v1";
const shortDate = new Intl.DateTimeFormat("de-CH", { day: "numeric", month: "short" });
const longDate = new Intl.DateTimeFormat("de-CH", { dateStyle: "full" });
const monthName = new Intl.DateTimeFormat("de-CH", { month: "long", year: "numeric" });
const kindNames = { homework: "Hausaufgabe", test: "Test" };
const byId = (id) => document.getElementById(id);

const plannerPage = byId("planner-page");
const todoPage = byId("todo-page");
const entryList = byId("entry-list");
const calendarDays = byId("calendar-days");
const todoLists = byId("todo-lists");
const entryDialog = byId("entry-dialog");
const listDialog = byId("list-dialog");
const confirmDialog = byId("confirm-dialog");
const entryForm = byId("entry-form");
const listForm = byId("list-form");

let state = loadState();
let statusFilter = "all";
let calendarMonth = firstOfMonth(new Date());
let selectedDate = "";
let editingEntry = null;
let confirmAction = null;

function dateKey(date) {
  return [
    String(date.getFullYear()).padStart(4, "0"),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
}

function dayOffset(offset) {
  const date = new Date();
  date.setDate(date.getDate() + offset);
  return dateKey(date);
}

function firstOfMonth(date, offset = 0) {
  return new Date(date.getFullYear(), date.getMonth() + offset, 1);
}

function formatDate(date, formatter) {
  return formatter.format(new Date(date + "T12:00:00"));
}

function exampleState() {
  return {
    entries: [
      { id: "sample-math", title: "Bruchrechnen üben", subject: "Mathematik", kind: "homework", date: dayOffset(1), notes: "Seite 42, Aufgaben 1–4", done: false },
      { id: "sample-french", title: "Vokabeltest Unité 3", subject: "Französisch", kind: "test", date: dayOffset(4), notes: "Wörter bis Seite 37", done: false },
      { id: "sample-science", title: "Skizze zum Wasserkreislauf", subject: "Natur und Technik", kind: "homework", date: dayOffset(6), notes: "", done: false },
      { id: "sample-german", title: "Lesetagebuch ergänzen", subject: "Deutsch", kind: "homework", date: dayOffset(0), notes: "", done: true },
    ],
    lists: [
      { id: "sample-bag", name: "Schultasche packen", tasks: [
        { id: "sample-notebook", title: "Matheheft einpacken", done: true },
        { id: "sample-cards", title: "Vokabelkarten mitnehmen", done: false },
      ] },
    ],
  };
}

function loadState() {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey));
    if (Array.isArray(saved?.entries) && Array.isArray(saved?.lists)) return saved;
  } catch {
    // A browser may disable storage for a file opened directly.
  }
  return exampleState();
}

function announce(message) {
  byId("announcement").textContent = message;
}

function save(message) {
  try {
    localStorage.setItem(storageKey, JSON.stringify(state));
  } catch {
    message += " Änderungen gelten bis zum Schliessen der Seite.";
  }
  announce(message);
}

function newId() {
  return globalThis.crypto?.randomUUID?.() ?? Date.now().toString(36) + Math.random().toString(36).slice(2);
}

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function actionButton(action, label, text, className = "icon-button") {
  const button = element("button", className, text);
  button.type = "button";
  button.dataset.action = action;
  button.setAttribute("aria-label", label);
  return button;
}

function checkbox(action, id, label, checked) {
  const input = element("input", "check");
  input.type = "checkbox";
  input.dataset.action = action;
  input.id = id;
  input.setAttribute("aria-label", label);
  input.checked = checked;
  return input;
}

function renderPage() {
  const showTodo = location.hash === "#todo";
  plannerPage.hidden = showTodo;
  todoPage.hidden = !showTodo;
  byId("breadcrumb").textContent = showTodo ? "To-do-Listen" : "Hausaufgaben & Tests";
  document.querySelectorAll("[data-page]").forEach((link) => {
    if ((link.dataset.page === "todo") === showTodo) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  });
}

function renderEntries() {
  const open = state.entries.filter((entry) => !entry.done);
  byId("open-count").textContent = open.length;
  byId("week-count").textContent = open.filter((entry) => entry.date >= dayOffset(0) && entry.date <= dayOffset(7)).length;
  byId("done-count").textContent = state.entries.length - open.length;
  byId("selected-day").hidden = !selectedDate;
  byId("selected-date").textContent = selectedDate ? formatDate(selectedDate, longDate) : "";

  const kind = byId("entry-kind").value;
  const search = byId("entry-search").value.trim().toLocaleLowerCase("de-CH");
  const entries = state.entries.filter((entry) =>
    (statusFilter === "all" || entry.done === (statusFilter === "done")) &&
    (kind === "all" || entry.kind === kind) &&
    (!selectedDate || entry.date === selectedDate) &&
    [entry.title, entry.subject, entry.notes].some((value) => value.toLocaleLowerCase("de-CH").includes(search))
  ).sort((a, b) => Number(a.done) - Number(b.done) || a.date.localeCompare(b.date));

  byId("entry-count").textContent = entries.length + (entries.length === 1 ? " Eintrag" : " Einträge");
  entryList.replaceChildren(...entries.map(entryRow));
  const empty = byId("entry-empty");
  empty.hidden = entries.length > 0;
  empty.textContent = state.entries.length ? "Für diese Auswahl gibt es keine Einträge." : "Füge deine erste Hausaufgabe oder deinen nächsten Test hinzu.";
}

function entryRow(entry) {
  const row = element("li", entry.done ? "entry-row is-done" : "entry-row");
  row.dataset.entryId = entry.id;
  const id = "entry-check-" + entry.id;
  const input = checkbox("toggle-entry", id, entry.title + " als erledigt markieren", entry.done);
  const content = element("div");
  const title = element("label", "entry-title", entry.title);
  title.htmlFor = id;
  const details = element("div", "entry-details");
  const due = element("time", "", formatDate(entry.date, shortDate));
  due.dateTime = entry.date;
  details.append(
    element("span", "badge " + (entry.kind === "test" ? "orange" : "purple"), kindNames[entry.kind]),
    element("span", "", entry.subject),
    due
  );
  content.append(title, details);
  if (entry.notes) content.append(element("p", "entry-notes", entry.notes));
  const actions = element("div", "item-actions");
  actions.append(
    actionButton("edit-entry", entry.title + " bearbeiten", "✎"),
    actionButton("delete-entry", entry.title + " löschen", "×")
  );
  row.append(input, content, actions);
  return row;
}

function renderCalendar() {
  byId("month-label").textContent = monthName.format(calendarMonth);
  const year = calendarMonth.getFullYear();
  const month = calendarMonth.getMonth();
  const padding = (calendarMonth.getDay() + 6) % 7;
  const today = dayOffset(0);
  const openDates = new Set(state.entries.filter((entry) => !entry.done).map((entry) => entry.date));
  const days = [];

  for (let i = 0; i < padding; i++) days.push(element("span"));
  for (let day = 1; day <= new Date(year, month + 1, 0).getDate(); day++) {
    const date = new Date(year, month, day);
    const key = dateKey(date);
    const hasEntries = openDates.has(key);
    const button = actionButton("choose-date", longDate.format(date) + (hasEntries ? ", offene Einträge" : ""), day, hasEntries ? "day has-entries" : "day");
    button.dataset.date = key;
    button.setAttribute("aria-pressed", String(selectedDate === key));
    if (key === today) button.setAttribute("aria-current", "date");
    days.push(button);
  }
  calendarDays.replaceChildren(...days);
}

function renderPlanner() {
  renderEntries();
  renderCalendar();
}

function renderTodo() {
  byId("todo-empty").hidden = state.lists.length > 0;
  todoLists.replaceChildren(...state.lists.map(todoPanel));
}

function todoPanel(list) {
  const panel = element("section", "panel todo-panel");
  panel.dataset.listId = list.id;
  const header = element("header", "panel-head");
  const title = element("h2", "", list.name);
  title.id = "list-title-" + list.id;
  panel.setAttribute("aria-labelledby", title.id);
  header.append(title, actionButton("delete-list", list.name + " löschen", "×"));
  const progress = element("p", "counter", list.tasks.filter((task) => task.done).length + " von " + list.tasks.length + " erledigt");
  const tasks = element("ul", "todo-items");
  tasks.append(...list.tasks.map(todoRow));

  const form = element("form", "task-form");
  const label = element("label", "visually-hidden", "Aufgabe für " + list.name);
  const input = element("input");
  input.id = "new-task-" + list.id;
  input.name = "title";
  input.required = true;
  input.maxLength = 100;
  input.placeholder = "Neue Aufgabe";
  label.htmlFor = input.id;
  const add = element("button", "secondary", "Hinzufügen");
  add.type = "submit";
  form.append(label, input, add);
  panel.append(header, progress, tasks, form);
  return panel;
}

function todoRow(task) {
  const row = element("li", task.done ? "todo-row is-done" : "todo-row");
  row.dataset.taskId = task.id;
  const id = "todo-check-" + task.id;
  const label = element("label", "todo-task-label", task.title);
  label.htmlFor = id;
  row.append(
    checkbox("toggle-task", id, task.title + " als erledigt markieren", task.done),
    label,
    actionButton("delete-task", task.title + " löschen", "×")
  );
  return row;
}

function openEntry(entry) {
  editingEntry = entry?.id ?? null;
  entryForm.reset();
  entryForm.elements.title.setCustomValidity("");
  entryForm.elements.subject.setCustomValidity("");
  byId("entry-dialog-title").textContent = entry ? "Eintrag bearbeiten" : "Neuer Eintrag";
  entryForm.elements.title.value = entry?.title ?? "";
  entryForm.elements.subject.value = entry?.subject ?? "";
  entryForm.elements.kind.value = entry?.kind ?? "homework";
  entryForm.elements.date.value = entry?.date ?? (selectedDate || dayOffset(0));
  entryForm.elements.notes.value = entry?.notes ?? "";
  entryDialog.showModal();
}

function requestConfirmation(title, message, buttonText, action) {
  byId("confirm-title").textContent = title;
  byId("confirm-text").textContent = message;
  byId("confirm-button").textContent = buttonText;
  confirmAction = action;
  confirmDialog.returnValue = "cancel";
  confirmDialog.showModal();
}

function getText(input) {
  const value = input.value.trim();
  if (!value) {
    input.setCustomValidity("Bitte gib etwas ein.");
    input.reportValidity();
  }
  return value;
}

document.addEventListener("input", (event) => {
  if (event.target instanceof HTMLInputElement) event.target.setCustomValidity("");
});

entryForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const fields = entryForm.elements;
  const title = getText(fields.title);
  const subject = title && getText(fields.subject);
  if (!title || !subject) return;

  const existing = state.entries.find((entry) => entry.id === editingEntry);
  const entry = {
    id: existing?.id ?? newId(),
    title,
    subject,
    kind: fields.kind.value,
    date: fields.date.value,
    notes: fields.notes.value.trim(),
    done: existing?.done ?? false,
  };
  if (existing) Object.assign(existing, entry);
  else state.entries.push(entry);
  entryDialog.close();
  if (!existing && (statusFilter === "done" || byId("entry-kind").value !== "all" || byId("entry-search").value)) resetFilters();
  if (selectedDate && selectedDate !== entry.date) selectedDate = "";
  calendarMonth = firstOfMonth(new Date(entry.date + "T12:00:00"));
  save(existing ? "Eintrag aktualisiert." : "Eintrag hinzugefügt.");
  renderPlanner();
  document.querySelector('[data-action="new-entry"]').focus();
});

listForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const name = getText(listForm.elements.name);
  if (!name) return;
  const id = newId();
  state.lists.push({ id, name, tasks: [] });
  listDialog.close();
  save("Liste erstellt.");
  renderTodo();
  byId("new-task-" + id).focus();
});

todoLists.addEventListener("submit", (event) => {
  if (!event.target.matches(".task-form")) return;
  event.preventDefault();
  const list = state.lists.find((item) => item.id === event.target.closest("[data-list-id]").dataset.listId);
  const title = getText(event.target.elements.title);
  if (!title) return;
  list.tasks.push({ id: newId(), title, done: false });
  save("Aufgabe hinzugefügt.");
  renderTodo();
  byId("new-task-" + list.id).focus();
});

entryList.addEventListener("change", (event) => {
  if (event.target.dataset.action !== "toggle-entry") return;
  const entry = state.entries.find((item) => item.id === event.target.closest("[data-entry-id]").dataset.entryId);
  entry.done = event.target.checked;
  save(entry.done ? "Eintrag erledigt." : "Eintrag wieder geöffnet.");
  renderPlanner();
  const focus = byId(event.target.id) ?? document.querySelector("[data-status][aria-pressed=true]");
  focus.focus();
});

todoLists.addEventListener("change", (event) => {
  if (event.target.dataset.action !== "toggle-task") return;
  const list = state.lists.find((item) => item.id === event.target.closest("[data-list-id]").dataset.listId);
  const task = list.tasks.find((item) => item.id === event.target.closest("[data-task-id]").dataset.taskId);
  task.done = event.target.checked;
  save(task.done ? "Aufgabe erledigt." : "Aufgabe wieder geöffnet.");
  renderTodo();
  byId(event.target.id).focus();
});

function setStatus(status) {
  statusFilter = status;
  document.querySelectorAll("[data-status]").forEach((button) => {
    button.setAttribute("aria-pressed", String(button.dataset.status === status));
  });
}

function resetFilters() {
  byId("entry-search").value = "";
  byId("entry-kind").value = "all";
  setStatus("all");
}

document.querySelector(".segmented").addEventListener("click", (event) => {
  const button = event.target.closest("[data-status]");
  if (!button) return;
  setStatus(button.dataset.status);
  renderEntries();
});
byId("entry-search").addEventListener("input", renderEntries);
byId("entry-kind").addEventListener("change", renderEntries);

const actions = {
  "new-entry": () => openEntry(),
  "edit-entry": (button) => openEntry(state.entries.find((entry) => entry.id === button.closest("[data-entry-id]").dataset.entryId)),
  "delete-entry": (button) => {
    const id = button.closest("[data-entry-id]").dataset.entryId;
    requestConfirmation("Eintrag löschen?", "Der Eintrag wird aus dem Schulplan entfernt.", "Löschen", () => {
      state.entries = state.entries.filter((entry) => entry.id !== id);
      save("Eintrag gelöscht.");
      renderPlanner();
      document.querySelector('[data-action="new-entry"]').focus();
    });
  },
  "previous-month": () => {
    calendarMonth = firstOfMonth(calendarMonth, -1);
    renderCalendar();
  },
  "next-month": () => {
    calendarMonth = firstOfMonth(calendarMonth, 1);
    renderCalendar();
  },
  today: () => {
    calendarMonth = firstOfMonth(new Date());
    selectedDate = dayOffset(0);
    renderPlanner();
  },
  "choose-date": (button) => {
    const date = button.dataset.date;
    selectedDate = selectedDate === date ? "" : date;
    renderPlanner();
    calendarDays.querySelector('[data-date="' + date + '"]').focus();
  },
  "clear-date": () => {
    selectedDate = "";
    renderPlanner();
    byId("entry-search").focus();
  },
  "new-list": () => {
    listForm.reset();
    listForm.elements.name.setCustomValidity("");
    listDialog.showModal();
  },
  "delete-list": (button) => {
    const id = button.closest("[data-list-id]").dataset.listId;
    requestConfirmation("Liste löschen?", "Die Liste und ihre Aufgaben werden entfernt.", "Löschen", () => {
      state.lists = state.lists.filter((list) => list.id !== id);
      save("Liste gelöscht.");
      renderTodo();
      document.querySelector('[data-action="new-list"]').focus();
    });
  },
  "delete-task": (button) => {
    const list = state.lists.find((item) => item.id === button.closest("[data-list-id]").dataset.listId);
    const id = button.closest("[data-task-id]").dataset.taskId;
    list.tasks = list.tasks.filter((task) => task.id !== id);
    save("Aufgabe gelöscht.");
    renderTodo();
    byId("new-task-" + list.id).focus();
  },
};

document.addEventListener("click", (event) => {
  const close = event.target.closest("[data-close]");
  if (close) close.closest("dialog").close();
  const button = event.target.closest("button[data-action]");
  if (button) actions[button.dataset.action]?.(button);
});

byId("reset").addEventListener("click", () => {
  requestConfirmation("Demo zurücksetzen?", "Deine Änderungen werden durch die Beispieldaten ersetzt.", "Zurücksetzen", () => {
    state = exampleState();
    resetFilters();
    calendarMonth = firstOfMonth(new Date());
    selectedDate = "";
    save("Demo wurde zurückgesetzt.");
    renderPlanner();
    renderTodo();
  });
});
confirmDialog.addEventListener("close", () => {
  if (confirmDialog.returnValue === "confirm") confirmAction?.();
  confirmAction = null;
});

const today = new Date();
byId("today").textContent = longDate.format(today);
byId("today").dateTime = dateKey(today);
window.addEventListener("hashchange", renderPage);
renderPage();
renderPlanner();
renderTodo();
