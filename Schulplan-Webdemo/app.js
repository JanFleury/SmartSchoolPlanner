"use strict";

if ("serviceWorker" in navigator && window.isSecureContext) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./service-worker.js").catch((error) => {
      console.warn("Der Offline-Modus konnte nicht aktiviert werden:", error);
    });
  });
}

let installPromptEvent = null;
const installAppButton = document.getElementById("install-app");

window.addEventListener("beforeinstallprompt", (event) => {
  event.preventDefault();
  installPromptEvent = event;
  installAppButton.hidden = false;
});

installAppButton.addEventListener("click", async () => {
  if (!installPromptEvent) return;
  installPromptEvent.prompt();
  await installPromptEvent.userChoice;
  installPromptEvent = null;
  installAppButton.hidden = true;
});

window.addEventListener("appinstalled", () => {
  installPromptEvent = null;
  installAppButton.hidden = true;
});

// ==========================================
// SUPABASE VERBINDUNG
// ==========================================

const supabaseUrl = "https://qfzsteknngcfyqpmktgg.supabase.co";
const supabaseKey = "sb_publishable_363DLFp6XoQr3Q40cPLsGQ_YIL5OfxI";

const db = window.supabase.createClient(supabaseUrl, supabaseKey);

console.log("Supabase initialisiert!");

// ==========================================
// VARIABLEN
// ==========================================

const byId = (id) => document.getElementById(id);

const shell = document.querySelector(".shell");
const authPanel = byId("auth-panel");

const entryList = byId("entry-list");
const todoLists = byId("todo-lists");
const calendarDays = byId("calendar-days");
const entryReminderSelect = byId("entry-reminder");
const learningForm = byId("learning-form");
const learningDonut = byId("learning-donut");
const learningLegend = byId("learning-legend");
const learningTooltip = byId("learning-tooltip");
const timetableGrid = byId("timetable-grid");
const lessonDialog = byId("lesson-dialog");
const lessonForm = byId("lesson-form");

const entryForm = byId("entry-form");
const listForm = byId("list-form");

const entryDialog = byId("entry-dialog");
const listDialog = byId("list-dialog");
const confirmDialog = byId("confirm-dialog");
const lessonDeleteButton = byId("delete-lesson");

const kindNames = {
  homework: "Hausaufgabe",
  test: "Test",
};

let activeUser = null;
let busy = false;

let state = {
  entries: [],
  lists: [],
};

let statusFilter = "all";
let selectedDate = "";
let editingEntry = null;
let confirmAction = null;
let calendarMonth = firstOfMonth(new Date());
let calendarReminders = {};
let sentReminderKeys = new Set();
let reminderTimer = null;
let learningEntries = [];
let learningPeriod = "month";
let selectedLearningSubject = null;
let timetableLessons = [];
let timetableWeekOffset = 0;
let editingLessonId = null;

const learningColors = [
  "#7047c8", "#e28a45", "#2b9875", "#d95878", "#3986c6", "#b68a21",
  "#8065a8", "#4c9d9d", "#cc6752", "#6675c9", "#8b9f3d", "#bc5ca6",
];

function learningColorFor(subject) {
  const hash = [...subject].reduce((value, character) => value + character.codePointAt(0), 0);
  return learningColors[hash % learningColors.length];
}

// ==========================================
// HILFSMETHODEN
// ==========================================

function check(result) {
  if (result.error) {
    throw result.error;
  }

  return result.data;
}

function announce(message) {
  byId("sync-status").textContent = message;
  byId("announcement").textContent = message;
}

function element(tag, className, text) {
  const node = document.createElement(tag);

  if (className) {
    node.className = className;
  }

  if (text !== undefined) {
    node.textContent = text;
  }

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
  input.checked = checked;
  input.setAttribute("aria-label", label);

  return input;
}

function dateKey(date) {
  return [
    date.getFullYear(),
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

function formatDate(date) {
  return new Date(date + "T12:00:00").toLocaleDateString("de-CH");
}

function calendarReminderStorageKey() {
  return activeUser ? `schulplan-eintrag-erinnerungen:${activeUser.id}` : null;
}

function loadCalendarReminders() {
  const key = calendarReminderStorageKey();
  calendarReminders = {};
  sentReminderKeys = new Set();
  if (!key) return;
  try {
    const saved = JSON.parse(localStorage.getItem(key) || "{}");
    calendarReminders = saved.reminders || {};
    sentReminderKeys = new Set(saved.sent || []);
  } catch {
    calendarReminders = {};
    sentReminderKeys = new Set();
  }
}

function saveCalendarReminders() {
  const key = calendarReminderStorageKey();
  if (!key) return;
  try {
    localStorage.setItem(key, JSON.stringify({
      reminders: calendarReminders,
      sent: [...sentReminderKeys],
    }));
  } catch (error) {
    console.warn("Erinnerungen konnten nicht lokal gespeichert werden:", error);
  }
}

function reminderKey(entry, mode) {
  return `${entry.id}:${entry.date}:${mode}`;
}

function reminderDate(entry, mode) {
  const date = new Date(`${entry.date}T08:00:00`);
  if (mode === "day-before") date.setDate(date.getDate() - 1);
  return date;
}

async function checkCalendarReminders() {
  if (!activeUser || !("Notification" in window) || Notification.permission !== "granted") return;

  const now = Date.now();
  for (const entry of state.entries) {
    const mode = calendarReminders[entry.id];
    if (!mode || mode === "none" || entry.done) continue;

    const key = reminderKey(entry, mode);
    const scheduledAt = reminderDate(entry, mode).getTime();
    const lateness = now - scheduledAt;
    if (sentReminderKeys.has(key) || lateness < 0 || lateness > 12 * 60 * 60 * 1000) continue;

    try {
      const registration = await navigator.serviceWorker.ready;
      await registration.showNotification(entry.title, {
        body: `${entry.subject} · fällig am ${formatDate(entry.date)}`,
        icon: "./icons/icon-192.png",
        badge: "./icons/icon-192.png",
        tag: `schulplan-entry-${entry.id}`,
        data: { url: "./index.html#aufgaben" },
      });
      sentReminderKeys.add(key);
      saveCalendarReminders();
    } catch (error) {
      console.warn("Kalender-Erinnerung konnte nicht angezeigt werden:", error);
    }
  }
}

function scheduleCalendarReminders() {
  window.clearInterval(reminderTimer);
  if (!activeUser) return;
  checkCalendarReminders();
  reminderTimer = window.setInterval(checkCalendarReminders, 30_000);
}

// ==========================================
// AUTHENTIFIZIERUNG
// ==========================================

async function showSession(session) {
  activeUser = session?.user ?? null;
  window.clearInterval(reminderTimer);

  state = {
    entries: [],
    lists: [],
  };

  renderPlanner();
  renderTodo();

  shell.hidden = !activeUser;
  shell.inert = true;

  authPanel.hidden = Boolean(activeUser);

  if (!activeUser) {
    calendarReminders = {};
    sentReminderKeys = new Set();
    return;
  }

  const displayName =
    activeUser.user_metadata?.full_name ||
    activeUser.user_metadata?.name ||
    activeUser.email?.split("@")[0] ||
    "Konto";
  byId("account-name").textContent = displayName;
  byId("account-email").textContent = activeUser.email ?? "";
  byId("account-avatar").textContent = displayName
    .trim()
    .charAt(0)
    .toUpperCase();

  loadLearningEntries();
  renderLearningTimes();
  loadCalendarReminders();
  loadTimetableLessons();
  renderTimetable();

  try {
    await loadRemote();

    announce("Daten erfolgreich geladen.");
  } catch (error) {
    announce(error.message);

    alert("Fehler beim Laden: " + error.message);
  } finally {
    shell.inert = false;
  }
}

async function authAction(register) {
  const form = byId("auth-form");
  const status = byId("auth-status");

  if (!form.reportValidity()) {
    return;
  }

  const email = byId("auth-email").value.trim();
  const password = byId("auth-password").value;

  form.querySelectorAll("button").forEach((button) => {
    button.disabled = true;
  });

  try {
    let result;

    if (register) {
      if (!["http:", "https:"].includes(location.protocol)) {
        throw new Error("Bitte starte die Webseite über einen Webserver.");
      }

      result = await db.auth.signUp({
        email: email,
        password: password,
        options: {
          emailRedirectTo: location.origin + location.pathname,
        },
      });
    } else {
      result = await db.auth.signInWithPassword({
        email: email,
        password: password,
      });
    }

    const data = check(result);

    byId("auth-password").value = "";

    if (data.session) {
      status.textContent = "";

      await showSession(data.session);
    } else {
      status.textContent = "Bitte bestätige deine E-Mail-Adresse.";
    }
  } catch (error) {
    console.error("Authentifizierungsfehler:", error);
    status.textContent = error.message;
    alert(error.message);
  } finally {
    form.querySelectorAll("button").forEach((button) => {
      button.disabled = false;
    });
  }
}

// Login

byId("auth-form").addEventListener("submit", (event) => {
  event.preventDefault();

  console.log("Anmeldebutton wurde geklickt");

  authAction(false);
});

// Registrierung

byId("register").addEventListener("click", () => {
  authAction(true);
});

// Logout

byId("logout").addEventListener("click", async () => {
  if (busy) return;

  try {
    check(await db.auth.signOut());

    await showSession(null);
  } catch (error) {
    alert(error.message);
  }
});

// ==========================================
// DATENBANK: DATEN LADEN
// ==========================================

async function loadRemote() {
  const [entriesResult, listsResult, tasksResult] = await Promise.all([
    db.from("eintraege").select("*").order("id"),

    db.from("todo_listen").select("*").order("id"),

    db.from("todo_aufgaben").select("*").order("id"),
  ]);

  const entries = check(entriesResult);
  const lists = check(listsResult);
  const tasks = check(tasksResult);

  state.entries = entries.map((entry) => ({
    id: String(entry.id),
    title: entry.titel,
    subject: entry.fach,
    kind: entry.typ === "Test" ? "test" : "homework",
    date: entry.faellig_am,
    notes: entry.notizen ?? "",
    done: entry.erledigt,
  }));

  state.lists = lists.map((list) => ({
    id: String(list.id),
    name: list.name,

    tasks: tasks
      .filter((task) => String(task.liste_id) === String(list.id))
      .map((task) => ({
        id: String(task.id),
        title: task.titel,
        done: task.erledigt,
      })),
  }));

  renderPlanner();
  renderTodo();
  scheduleCalendarReminders();
}

async function runChange(operation, message) {
  if (busy || !activeUser) {
    return false;
  }

  busy = true;
  shell.inert = true;

  document.querySelectorAll("dialog").forEach((dialog) => {
    dialog.inert = true;
  });

  try {
    const result = check(await operation());

    await loadRemote();

    announce(message);

    return result ?? true;
  } catch (error) {
    alert("Datenbankfehler: " + error.message);

    announce(error.message);

    try {
      await loadRemote();
    } catch {
      // Letzte geladene Ansicht behalten.
    }

    return false;
  } finally {
    busy = false;
    shell.inert = !activeUser;

    document.querySelectorAll("dialog").forEach((dialog) => {
      dialog.inert = false;
    });
  }
}

// ==========================================
// EINTRÄGE ANZEIGEN
// ==========================================

function renderEntries() {
  const open = state.entries.filter((entry) => !entry.done);

  byId("open-count").textContent = open.length;

  byId("done-count").textContent = state.entries.length - open.length;

  byId("week-count").textContent = open.filter(
    (entry) => entry.date >= dayOffset(0) && entry.date <= dayOffset(7),
  ).length;

  const search = byId("entry-search").value.toLowerCase();
  const kind = byId("entry-kind").value;

  const entries = state.entries
    .filter((entry) => {
      const matchesStatus =
        statusFilter === "all" || entry.done === (statusFilter === "done");

      const matchesKind = kind === "all" || entry.kind === kind;

      const matchesDate = !selectedDate || entry.date === selectedDate;

      const matchesSearch = [entry.title, entry.subject, entry.notes].some(
        (value) => value.toLowerCase().includes(search),
      );

      return matchesStatus && matchesKind && matchesDate && matchesSearch;
    })
    .sort(
      (a, b) => Number(a.done) - Number(b.done) || a.date.localeCompare(b.date),
    );

  entryList.replaceChildren();

  byId("entry-count").textContent = entries.length + " Einträge";

  byId("entry-empty").hidden = entries.length > 0;
  byId("entry-empty").textContent = "Keine Einträge vorhanden.";

  byId("selected-day").hidden = !selectedDate;
  byId("selected-date").textContent = selectedDate
    ? formatDate(selectedDate)
    : "";

  entries.forEach((entry) => {
    const row = element("li", entry.done ? "entry-row is-done" : "entry-row");

    row.dataset.entryId = entry.id;

    const id = "entry-check-" + entry.id;

    const input = checkbox(
      "toggle-entry",
      id,
      entry.title + " als erledigt markieren",
      entry.done,
    );

    const content = element("div");

    const title = element("label", "entry-title", entry.title);
    title.htmlFor = id;

    const details = element("div", "entry-details");

    details.append(
      element(
        "span",
        "badge " + (entry.kind === "test" ? "orange" : "purple"),
        kindNames[entry.kind],
      ),
      element("span", "", entry.subject),
      element("time", "", formatDate(entry.date)),
    );
    if (calendarReminders[entry.id]) {
      details.append(element("span", "badge reminder-badge", "Erinnerung"));
    }

    content.append(title, details);

    if (entry.notes) {
      content.append(element("p", "entry-notes", entry.notes));
    }

    const actions = element("div", "item-actions");

    actions.append(
      actionButton("edit-entry", "Bearbeiten", "✎"),
      actionButton("delete-entry", "Löschen", "×"),
    );

    row.append(input, content, actions);

    entryList.append(row);
  });
}

// ==========================================
// EINTRAG ERSTELLEN UND BEARBEITEN
// ==========================================

function openEntry(entry) {
  editingEntry = entry?.id ?? null;

  entryForm.reset();

  byId("entry-dialog-title").textContent = entry
    ? "Eintrag bearbeiten"
    : "Neuer Eintrag";

  const fields = entryForm.elements;

  fields.title.value = entry?.title ?? "";
  fields.subject.value = entry?.subject ?? "";
  fields.kind.value = entry?.kind ?? "homework";
  fields.date.value = entry?.date ?? (selectedDate || dayOffset(0));
  fields.notes.value = entry?.notes ?? "";
  fields.reminder.value = entry ? (calendarReminders[entry.id] ?? "none") : "none";

  entryDialog.showModal();
}

entryForm.addEventListener("submit", async (event) => {
  event.preventDefault();

  const fields = entryForm.elements;

  const row = {
    titel: fields.title.value.trim(),
    fach: fields.subject.value.trim(),
    typ: kindNames[fields.kind.value],
    faellig_am: fields.date.value,
    notizen: fields.notes.value.trim(),
  };

  if (!row.titel || !row.fach) return;

  const reminderMode = fields.reminder.value;
  let permissionRequest = null;
  if (reminderMode !== "none") {
    if (!("Notification" in window)) {
      alert("Dieser Browser unterstützt keine Benachrichtigungen.");
    } else if (Notification.permission === "default") {
      permissionRequest = Notification.requestPermission();
    }
  }

  const permission = permissionRequest
    ? await permissionRequest
    : "Notification" in window
      ? Notification.permission
      : "unsupported";
  const id = editingEntry;

  const savedEntry = await runChange(() => {
    if (id) {
      return db
        .from("eintraege")
        .update(row)
        .eq("id", id)
        .select("id")
        .single();
    } else {
      return db
        .from("eintraege")
        .insert({
          ...row,
          user_id: activeUser.id,
        })
        .select("id")
        .single();
    }
  }, "Eintrag gespeichert.");

  if (savedEntry) {
    const savedId = String(id ?? savedEntry.id);
    if (reminderMode === "none") {
      delete calendarReminders[savedId];
    } else {
      calendarReminders[savedId] = reminderMode;
    }
    saveCalendarReminders();
    renderEntries();
    scheduleCalendarReminders();

    if (reminderMode !== "none" && permission !== "granted") {
      announce("Eintrag gespeichert. Erlaube Benachrichtigungen in den Browser-Einstellungen, um Erinnerungen zu erhalten.");
    }

    entryDialog.close();

    resetFilters();

    selectedDate = "";

    calendarMonth = firstOfMonth(new Date(row.faellig_am + "T12:00:00"));

    renderPlanner();
  }
});

// ==========================================
// EINTRAG ABHAKEN
// ==========================================

entryList.addEventListener("change", async (event) => {
  if (event.target.dataset.action !== "toggle-entry") return;

  const id = event.target.closest("[data-entry-id]").dataset.entryId;

  const done = event.target.checked;

  await runChange(
    () =>
      db
        .from("eintraege")
        .update({ erledigt: done })
        .eq("id", id)
        .select("id")
        .single(),

    "Eintrag aktualisiert.",
  );
});

// ==========================================
// KALENDER
// ==========================================

function renderCalendar() {
  byId("month-label").textContent = calendarMonth.toLocaleDateString("de-CH", {
    month: "long",
    year: "numeric",
  });

  calendarDays.replaceChildren();

  const year = calendarMonth.getFullYear();
  const month = calendarMonth.getMonth();

  const padding = (calendarMonth.getDay() + 6) % 7;

  const daysInMonth = new Date(year, month + 1, 0).getDate();

  const openDates = new Set(
    state.entries.filter((entry) => !entry.done).map((entry) => entry.date),
  );

  for (let i = 0; i < padding; i++) {
    calendarDays.append(element("span"));
  }

  for (let day = 1; day <= daysInMonth; day++) {
    const date = new Date(year, month, day);
    const key = dateKey(date);

    const button = actionButton(
      "choose-date",
      formatDate(key),
      day,
      openDates.has(key) ? "day has-entries" : "day",
    );

    button.dataset.date = key;

    button.setAttribute("aria-pressed", String(selectedDate === key));

    if (key === dayOffset(0)) {
      button.setAttribute("aria-current", "date");
    }

    calendarDays.append(button);
  }
}

function renderPlanner() {
  renderEntries();
  renderCalendar();
}

// ==========================================
// TODO-LISTEN ANZEIGEN
// ==========================================

function renderTodo() {
  todoLists.replaceChildren();

  byId("todo-empty").hidden = state.lists.length > 0;

  state.lists.forEach((list) => {
    const panel = element("section", "panel todo-panel");
    panel.dataset.listId = list.id;

    const header = element("header", "panel-head");

    header.append(
      element("h2", "", list.name),
      actionButton("delete-list", "Liste löschen", "×"),
    );

    const progress = element(
      "p",
      "counter",
      list.tasks.filter((task) => task.done).length +
        " von " +
        list.tasks.length +
        " erledigt",
    );

    const tasks = element("ul", "todo-items");

    list.tasks.forEach((task) => {
      const row = element("li", task.done ? "todo-row is-done" : "todo-row");

      row.dataset.taskId = task.id;

      const id = "todo-check-" + task.id;

      const label = element("label", "todo-task-label", task.title);

      label.htmlFor = id;

      row.append(
        checkbox("toggle-task", id, task.title, task.done),
        label,
        actionButton("delete-task", "Aufgabe löschen", "×"),
      );

      tasks.append(row);
    });

    const form = element("form", "task-form");
    const input = element("input");

    input.name = "title";
    input.required = true;
    input.maxLength = 100;
    input.placeholder = "Neue Aufgabe";
    input.setAttribute("aria-label", "Neue Aufgabe");

    const button = element("button", "secondary", "Hinzufügen");

    button.type = "submit";

    form.append(input, button);

    panel.append(header, progress, tasks, form);

    todoLists.append(panel);
  });
}

// ==========================================
// TODO-LISTE ERSTELLEN
// ==========================================

listForm.addEventListener("submit", async (event) => {
  event.preventDefault();

  const name = listForm.elements.name.value.trim();

  if (!name) return;

  const success = await runChange(
    () =>
      db
        .from("todo_listen")
        .insert({
          user_id: activeUser.id,
          name: name,
        })
        .select("id")
        .single(),

    "Liste erstellt.",
  );

  if (success) {
    listDialog.close();
  }
});

// ==========================================
// TODO-AUFGABE ERSTELLEN
// ==========================================

todoLists.addEventListener("submit", async (event) => {
  if (!event.target.matches(".task-form")) return;

  event.preventDefault();

  const listId = event.target.closest("[data-list-id]").dataset.listId;

  const title = event.target.elements.title.value.trim();

  if (!title) return;

  await runChange(
    () =>
      db
        .from("todo_aufgaben")
        .insert({
          liste_id: listId,
          titel: title,
        })
        .select("id")
        .single(),

    "Aufgabe hinzugefügt.",
  );
});

// ==========================================
// TODO-AUFGABE ABHAKEN
// ==========================================

todoLists.addEventListener("change", async (event) => {
  if (event.target.dataset.action !== "toggle-task") return;

  const id = event.target.closest("[data-task-id]").dataset.taskId;

  const done = event.target.checked;

  await runChange(
    () =>
      db
        .from("todo_aufgaben")
        .update({ erledigt: done })
        .eq("id", id)
        .select("id")
        .single(),

    "Aufgabe aktualisiert.",
  );
});

// ==========================================
// LÖSCHEN
// ==========================================

function requestConfirmation(title, message, action) {
  byId("confirm-title").textContent = title;
  byId("confirm-text").textContent = message;

  confirmAction = action;

  confirmDialog.returnValue = "cancel";

  confirmDialog.showModal();
}

function deleteRow(table, id) {
  requestConfirmation(
    "Wirklich löschen?",
    "Dieser Datensatz wird dauerhaft entfernt.",
    async () => {
      const deleted = await runChange(
        () => db.from(table).delete().eq("id", id).select("id").single(),
        "Erfolgreich gelöscht.",
      );
      if (deleted && table === "eintraege") {
        delete calendarReminders[id];
        saveCalendarReminders();
        renderEntries();
      }
    },
  );
}

confirmDialog.addEventListener("close", () => {
  if (confirmDialog.returnValue === "confirm") {
    confirmAction?.();
  }

  confirmAction = null;
});

// ==========================================
// FILTER
// ==========================================

function setStatus(status) {
  statusFilter = status;

  document.querySelectorAll("[data-status]").forEach((button) => {
    button.setAttribute(
      "aria-pressed",
      String(button.dataset.status === status),
    );
  });
}

function resetFilters() {
  byId("entry-search").value = "";
  byId("entry-kind").value = "all";

  setStatus("all");
}

document.querySelectorAll("[data-status]").forEach((button) => {
  button.addEventListener("click", () => {
    setStatus(button.dataset.status);

    renderEntries();
  });
});

byId("entry-search").addEventListener("input", renderEntries);

byId("entry-kind").addEventListener("change", renderEntries);

// ==========================================
// NAVIGATION UND BUTTONS
// ==========================================

const sidebar = document.querySelector(".sidebar");
let sidebarCloseTimer;

sidebar.addEventListener("pointerenter", () => {
  window.clearTimeout(sidebarCloseTimer);
  shell.classList.add("sidebar-expanded");
});

sidebar.addEventListener("pointerleave", () => {
  sidebarCloseTimer = window.setTimeout(() => {
    if (!sidebar.matches(":focus-within")) {
      shell.classList.remove("sidebar-expanded");
    }
  }, 140);
});

sidebar.addEventListener("focusin", () => {
  window.clearTimeout(sidebarCloseTimer);
  shell.classList.add("sidebar-expanded");
});

sidebar.addEventListener("focusout", (event) => {
  if (!sidebar.contains(event.relatedTarget) && !sidebar.matches(":hover")) {
    shell.classList.remove("sidebar-expanded");
  }
});

function renderPage() {
  const page = location.hash.slice(1) || "aufgaben";
  const showTodo = page === "todo";
  const showLearning = page === "lernzeiten";
  const showTimetable = page === "stundenplan";

  byId("planner-page").hidden = showTodo || showLearning || showTimetable;
  byId("todo-page").hidden = !showTodo;
  byId("lernzeiten-page").hidden = !showLearning;
  byId("stundenplan-page").hidden = !showTimetable;

  byId("breadcrumb").textContent = showTodo
    ? "To-do-Listen"
    : showLearning
      ? "Lernzeiten"
      : showTimetable
        ? "Stundenplan"
        : "Hausaufgaben & Tests";

  document.querySelectorAll("[data-page]").forEach((link) => {
    if (link.dataset.page === page) {
      link.setAttribute("aria-current", "page");
    } else {
      link.removeAttribute("aria-current");
    }
  });
}

function timetableStorageKey() {
  return activeUser ? `schulplan-stundenplan:${activeUser.id}` : null;
}

function loadTimetableLessons() {
  const key = timetableStorageKey();
  if (!key) {
    timetableLessons = [];
    return;
  }
  try {
    timetableLessons = JSON.parse(localStorage.getItem(key) || "[]");
  } catch {
    timetableLessons = [];
  }
}

function saveTimetableLessons() {
  const key = timetableStorageKey();
  if (key) localStorage.setItem(key, JSON.stringify(timetableLessons));
}

function mondayForWeek(offset = timetableWeekOffset) {
  const monday = new Date();
  monday.setHours(0, 0, 0, 0);
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7) + offset * 7);
  return monday;
}

function formatWeekday(date) {
  return date.toLocaleDateString("de-CH", { weekday: "short" });
}

function timetableColor(subject) {
  const hash = [...subject.toLowerCase()].reduce(
    (value, character) => (value * 31 + character.codePointAt(0)) >>> 0,
    7,
  );
  return `hsl(${hash % 360} 62% 48%)`;
}

function renderTimetable() {
  const monday = mondayForWeek();
  const friday = new Date(monday);
  friday.setDate(friday.getDate() + 4);
  byId("timetable-week-label").textContent = `${monday.toLocaleDateString("de-CH", { day: "numeric", month: "short" })} – ${friday.toLocaleDateString("de-CH", { day: "numeric", month: "long", year: "numeric" })}`;

  const weekdays = Array.from({ length: 5 }, (_, index) => {
    const date = new Date(monday);
    date.setDate(date.getDate() + index);
    return date;
  });
  const dates = new Set(weekdays.map(dateKey));
  const visibleLessons = timetableLessons
    .filter((lesson) => dates.has(lesson.date))
    .sort((a, b) => a.start.localeCompare(b.start));

  byId("timetable-empty").hidden = visibleLessons.length > 0;
  byId("timetable-scroll").hidden = visibleLessons.length === 0;
  timetableGrid.replaceChildren();
  if (timetableLessons.length === 0) return;

  const corner = element("div", "timetable-corner", "");
  timetableGrid.append(corner);
  weekdays.forEach((date) => {
    const header = element("div", "timetable-day-header");
    header.append(element("strong", "", formatWeekday(date)), element("span", "", date.toLocaleDateString("de-CH", { day: "numeric", month: "numeric" })));
    timetableGrid.append(header);
  });

  const axis = element("div", "timetable-time-axis");
  for (let hour = 8; hour < 18; hour++) {
    axis.append(element("span", "", `${String(hour).padStart(2, "0")}:00`));
  }
  timetableGrid.append(axis);

  weekdays.forEach((date) => {
    const key = dateKey(date);
    const day = element("div", "timetable-day-body");
    day.setAttribute("aria-label", `Lektionen am ${date.toLocaleDateString("de-CH", { weekday: "long", day: "numeric", month: "long" })}`);
    for (let hour = 0; hour < 10; hour++) day.append(element("span", "timetable-hour-line"));

    visibleLessons.filter((lesson) => lesson.date === key).forEach((lesson) => {
      const card = element("button", "schedule-lesson");
      const [startHour, startMinute] = lesson.start.split(":").map(Number);
      const [endHour, endMinute] = lesson.end.split(":").map(Number);
      const start = startHour * 60 + startMinute;
      const duration = endHour * 60 + endMinute - start;
      card.style.setProperty("--lesson-color", timetableColor(lesson.subject));
      card.style.top = `${Math.max(0, (start - 480) * 80 / 60)}px`;
      card.style.height = `${Math.max(56, duration * 80 / 60 - 5)}px`;
      card.setAttribute("aria-label", `${lesson.subject}, ${lesson.teacher}, Raum ${lesson.room}, ${lesson.start} bis ${lesson.end}. Bearbeiten.`);
      card.append(
        element("strong", "lesson-subject", lesson.subject),
        element("span", "lesson-meta", `${lesson.teacher} · Raum ${lesson.room}`),
        element("span", "lesson-time", `${lesson.start}–${lesson.end}`),
      );
      card.dataset.lessonId = lesson.id;
      card.dataset.action = "edit-lesson";
      day.append(card);
    });
    timetableGrid.append(day);
  });
}

function openLessonDialog(lesson = null) {
  editingLessonId = lesson?.id ?? null;
  lessonForm.reset();
  byId("lesson-dialog-title").textContent = lesson ? "Lektion bearbeiten" : "Lektion hinzufügen";
  lessonDeleteButton.hidden = !lesson;
  const monday = mondayForWeek();
  lessonForm.elements.subject.value = lesson?.subject ?? "";
  lessonForm.elements.teacher.value = lesson?.teacher ?? "";
  lessonForm.elements.room.value = lesson?.room ?? "";
  lessonForm.elements.date.value = lesson?.date ?? dateKey(monday);
  lessonForm.elements.start.value = lesson?.start ?? "08:00";
  lessonForm.elements.end.value = lesson?.end ?? "08:45";
  lessonDialog.showModal();
}

lessonForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const fields = lessonForm.elements;
  const lesson = {
    id: editingLessonId ?? crypto.randomUUID(),
    subject: fields.subject.value.trim(),
    teacher: fields.teacher.value.trim(),
    room: fields.room.value.trim(),
    date: fields.date.value,
    start: fields.start.value,
    end: fields.end.value,
  };
  const weekday = lesson.date ? new Date(`${lesson.date}T12:00:00`).getDay() : 0;
  if (!lesson.subject || !lesson.teacher || !lesson.room || !lesson.date || weekday === 0 || weekday === 6 || lesson.end <= lesson.start || lesson.start < "08:00" || lesson.end > "18:00") {
    alert("Bitte prüfe die Angaben: Wähle Montag bis Freitag und eine Zeit zwischen 08:00 und 18:00 Uhr. Das Ende muss nach dem Beginn liegen.");
    return;
  }
  if (editingLessonId) {
    timetableLessons = timetableLessons.map((item) => item.id === editingLessonId ? lesson : item);
  } else {
    timetableLessons.push(lesson);
  }
  saveTimetableLessons();
  timetableWeekOffset = Math.round((new Date(lesson.date + "T12:00:00") - mondayForWeek(0)) / (7 * 24 * 60 * 60 * 1000));
  lessonDialog.close();
  renderTimetable();
});

lessonDeleteButton.addEventListener("click", () => {
  const id = editingLessonId;
  lessonDialog.close();
  requestConfirmation("Lektion löschen?", "Diese Lektion wird aus deinem Stundenplan entfernt.", () => {
    timetableLessons = timetableLessons.filter((lesson) => lesson.id !== id);
    saveTimetableLessons();
    renderTimetable();
  });
});

function learningStorageKey() {
  return activeUser ? `schulplan-lernzeiten:${activeUser.id}` : null;
}

function loadLearningEntries() {
  const key = learningStorageKey();
  if (!key) {
    learningEntries = [];
    return;
  }
  try {
    learningEntries = JSON.parse(localStorage.getItem(key) || "[]");
  } catch {
    learningEntries = [];
  }
}

function saveLearningEntries() {
  const key = learningStorageKey();
  if (key) localStorage.setItem(key, JSON.stringify(learningEntries));
}

function formatLearningDuration(minutes) {
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  if (hours && remainder) return `${hours} Std. ${remainder} Min.`;
  if (hours) return `${hours} Std.`;
  return `${remainder} Min.`;
}

function currentPeriodStart(period) {
  const today = new Date();
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  if (period === "week") {
    start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
  } else if (period === "month") {
    start.setDate(1);
  }
  return dateKey(start);
}

function renderLearningTimes() {
  const start = currentPeriodStart(learningPeriod);
  const today = dateKey(new Date());
  const entries = learningEntries.filter((entry) =>
    learningPeriod === "all" || (entry.date >= start && entry.date <= today),
  );
  const bySubject = new Map();
  entries.forEach((entry) => {
    const subject = entry.subject.trim();
    bySubject.set(subject, (bySubject.get(subject) || 0) + Number(entry.minutes));
  });
  const subjects = [...bySubject.entries()]
    .map(([name, minutes]) => ({ name, minutes }))
    .sort((a, b) => b.minutes - a.minutes || a.name.localeCompare(b.name));
  const total = subjects.reduce((sum, item) => sum + item.minutes, 0);

  byId("learning-period-label").textContent =
    learningPeriod === "week" ? "Diese Woche" : learningPeriod === "month" ? "Dieser Monat" : "Gesamter Zeitraum";
  byId("learning-total").textContent = formatLearningDuration(total);
  byId("donut-total").textContent = total.toLocaleString("de-CH");
  byId("learning-empty").hidden = total > 0;
  byId("learning-chart-content").hidden = total === 0;
  if (total === 0) return;

  learningDonut.replaceChildren();
  learningLegend.replaceChildren();
  const circumference = 2 * Math.PI * 82;
  let offset = 0;

  subjects.forEach((subject) => {
    const color = learningColorFor(subject.name);
    const segmentLength = (subject.minutes / total) * circumference;
    const circle = document.createElementNS("http://www.w3.org/2000/svg", "circle");
    circle.setAttribute("cx", "110");
    circle.setAttribute("cy", "110");
    circle.setAttribute("r", "82");
    circle.setAttribute("fill", "none");
    circle.setAttribute("stroke", color);
    circle.setAttribute("stroke-width", "34");
    circle.setAttribute("stroke-dasharray", `${segmentLength} ${circumference - segmentLength}`);
    circle.setAttribute("stroke-dashoffset", String(-offset));
    circle.setAttribute("transform", "rotate(-90 110 110)");
    circle.setAttribute("tabindex", "0");
    circle.setAttribute("role", "button");
    circle.setAttribute("aria-label", `${subject.name}: ${formatLearningDuration(subject.minutes)}, ${Math.round(subject.minutes / total * 100)} Prozent`);
    circle.classList.add("donut-segment");
    circle.style.setProperty("--segment-color", color);
    circle.addEventListener("pointerenter", () => showLearningTooltip(subject, total, color));
    circle.addEventListener("pointerleave", () => { learningTooltip.hidden = true; });
    circle.addEventListener("focus", () => showLearningTooltip(subject, total, color));
    circle.addEventListener("blur", () => { learningTooltip.hidden = true; });
    circle.addEventListener("click", () => showLearningTooltip(subject, total, color));
    learningDonut.append(circle);

    const row = document.createElement("button");
    row.type = "button";
    row.className = "legend-row";
    row.innerHTML = `<span class="legend-swatch" style="--swatch-color:${color}"></span><span class="legend-subject"></span><strong class="legend-duration"></strong>`;
    row.querySelector(".legend-subject").textContent = subject.name;
    row.querySelector(".legend-duration").textContent = formatLearningDuration(subject.minutes);
    row.addEventListener("pointerenter", () => showLearningTooltip(subject, total, color));
    row.addEventListener("pointerleave", () => { learningTooltip.hidden = true; });
    row.addEventListener("focus", () => showLearningTooltip(subject, total, color));
    row.addEventListener("blur", () => { learningTooltip.hidden = true; });
    row.addEventListener("click", () => showLearningTooltip(subject, total, color));
    learningLegend.append(row);
    offset += segmentLength;
  });
}

function showLearningTooltip(subject, total, color) {
  learningTooltip.innerHTML = "";
  learningTooltip.style.setProperty("--tooltip-color", color);
  const name = document.createElement("strong");
  name.textContent = subject.name;
  const details = document.createElement("span");
  details.textContent = `${formatLearningDuration(subject.minutes)} · ${Math.round(subject.minutes / total * 100)} %`;
  learningTooltip.append(name, details);
  learningTooltip.hidden = false;
}

learningForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const form = learningForm.elements;
  const subject = form.subject.value.trim();
  const minutes = Number(form.minutes.value);
  const date = form.date.value;
  if (!subject || !Number.isInteger(minutes) || minutes < 1 || !date || date > dateKey(new Date())) return;
  learningEntries.push({ id: crypto.randomUUID(), subject, minutes, date });
  saveLearningEntries();
  learningPeriod = "month";
  document.querySelectorAll("[data-learning-period]").forEach((button) => {
    button.setAttribute("aria-pressed", String(button.dataset.learningPeriod === learningPeriod));
  });
  learningForm.reset();
  form.date.value = dateKey(new Date());
  renderLearningTimes();
});

document.querySelectorAll("[data-learning-period]").forEach((button) => {
  button.addEventListener("click", () => {
    learningPeriod = button.dataset.learningPeriod;
    document.querySelectorAll("[data-learning-period]").forEach((option) => {
      option.setAttribute("aria-pressed", String(option === button));
    });
    renderLearningTimes();
  });
});

window.addEventListener("hashchange", renderPage);

document.addEventListener("click", (event) => {
  const close = event.target.closest("[data-close]");

  if (close) {
    close.closest("dialog").close();
  }

  const button = event.target.closest("button[data-action]");

  if (!button || !activeUser || busy) return;

  switch (button.dataset.action) {
    case "new-entry":
      openEntry();

      break;

    case "edit-entry": {
      const id = button.closest("[data-entry-id]").dataset.entryId;

      const entry = state.entries.find((item) => item.id === id);

      if (entry) openEntry(entry);

      break;
    }

    case "delete-entry":
      deleteRow("eintraege", button.closest("[data-entry-id]").dataset.entryId);

      break;

    case "new-list":
      listForm.reset();
      listDialog.showModal();

      break;

    case "new-lesson":
      openLessonDialog();

      break;

    case "edit-lesson": {
      const lesson = timetableLessons.find((item) => item.id === button.dataset.lessonId);
      if (lesson) openLessonDialog(lesson);

      break;
    }

    case "previous-week":
      timetableWeekOffset -= 1;
      renderTimetable();

      break;

    case "next-week":
      timetableWeekOffset += 1;
      renderTimetable();

      break;

    case "current-week":
      timetableWeekOffset = 0;
      renderTimetable();

      break;

    case "delete-list":
      deleteRow("todo_listen", button.closest("[data-list-id]").dataset.listId);

      break;

    case "delete-task":
      deleteRow(
        "todo_aufgaben",
        button.closest("[data-task-id]").dataset.taskId,
      );

      break;

    case "previous-month":
      calendarMonth = firstOfMonth(calendarMonth, -1);
      renderCalendar();

      break;

    case "next-month":
      calendarMonth = firstOfMonth(calendarMonth, 1);
      renderCalendar();

      break;

    case "today":
      calendarMonth = firstOfMonth(new Date());
      selectedDate = dayOffset(0);
      renderPlanner();

      break;

    case "choose-date":
      selectedDate =
        selectedDate === button.dataset.date ? "" : button.dataset.date;

      renderPlanner();

      break;

    case "clear-date":
      selectedDate = "";
      renderPlanner();

      break;
  }
});

// ==========================================
// DATEN AKTUALISIEREN
// ==========================================

byId("reload-data").addEventListener("click", async () => {
  if (!activeUser || busy) return;

  busy = true;
  shell.inert = true;

  try {
    await loadRemote();

    announce("Daten aktualisiert.");
  } catch (error) {
    alert(error.message);
  } finally {
    busy = false;
    shell.inert = false;
  }
});

// ==========================================
// ANWENDUNG STARTEN
// ==========================================

async function init() {
  const today = new Date();

  learningForm.elements.date.value = dateKey(today);
  learningForm.elements.date.max = dateKey(today);

  renderPage();
  renderPlanner();
  renderTodo();

  try {
    const result = await db.auth.getSession();

    const data = check(result);

    await showSession(data.session);
  } catch (error) {
    console.error("Anmeldefehler:", error);
    status.textContent = error.message;
    alert("Anmeldefehler: " + error.message);
  } finally {
  }
}

db.auth.signOut().then(() => init());
