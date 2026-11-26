/* ==========================================================================
   Smart School Planner – Interactive Prototype Logic
   ========================================================================== */

document.addEventListener('DOMContentLoaded', () => {
  initTasksPage();
  initSubjectsPage();
  initTaskDetailPage();
  initGradesPage();
  initTimerPage();
  initSettingsPage();
});

/* --------------------------------------------------------------------------
   Toast Helper
   -------------------------------------------------------------------------- */
function showToast(message) {
  let container = document.getElementById('sspToastContainer');
  if (!container) {
    container = document.createElement('div');
    container.id = 'sspToastContainer';
    container.className = 'toast-container position-fixed bottom-0 end-0 p-3';
    container.style.zIndex = '1080';
    document.body.appendChild(container);
  }
  const toastEl = document.createElement('div');
  toastEl.className = 'toast align-items-center text-bg-dark border-0 rounded-3 shadow';
  toastEl.setAttribute('role', 'status');
  toastEl.innerHTML = `
    <div class="d-flex">
      <div class="toast-body d-flex align-items-center gap-2">
        <i class="bi bi-check-circle-fill text-success"></i>
        <span>${message}</span>
      </div>
      <button type="button" class="btn-close btn-close-white me-2 m-auto" data-bs-dismiss="toast" aria-label="Schliessen"></button>
    </div>`;
  container.appendChild(toastEl);
  const toast = new bootstrap.Toast(toastEl, { delay: 2600 });
  toast.show();
  toastEl.addEventListener('hidden.bs.toast', () => toastEl.remove());
}

/* --------------------------------------------------------------------------
   2. Aufgabenliste (Filter, Checkbox Toggle, Neue Aufgabe)
   -------------------------------------------------------------------------- */
function initTasksPage() {
  const taskList = document.getElementById('taskList');
  if (!taskList) return;

  const filterSubject = document.getElementById('filterSubject');
  const filterStatus = document.getElementById('filterStatus');
  const filterPriority = document.getElementById('filterPriority');
  const filterPeriod = document.getElementById('filterPeriod');
  const taskCountEl = document.getElementById('visibleTaskCount');
  const emptyState = document.getElementById('taskEmptyState');

  function applyFilters() {
    const subj = filterSubject ? filterSubject.value : 'all';
    const stat = filterStatus ? filterStatus.value : 'all';
    const prio = filterPriority ? filterPriority.value : 'all';
    const period = filterPeriod ? filterPeriod.value : 'all';

    let visible = 0;
    taskList.querySelectorAll('.task-row').forEach((row) => {
      const matchSubj = subj === 'all' || row.dataset.subject === subj;
      const matchStat = stat === 'all' || row.dataset.status === stat;
      const matchPrio = prio === 'all' || row.dataset.priority === prio;
      const matchPeriod = period === 'all' || row.dataset.period === period;

      const show = matchSubj && matchStat && matchPrio && matchPeriod;
      row.classList.toggle('d-none', !show);
      if (show) visible++;
    });

    if (taskCountEl) taskCountEl.textContent = `${visible} Aufgabe${visible === 1 ? '' : 'n'}`;
    if (emptyState) emptyState.classList.toggle('d-none', visible > 0);
  }

  [filterSubject, filterStatus, filterPriority, filterPeriod].forEach((el) => {
    if (el) el.addEventListener('change', applyFilters);
  });

  // Checkbox toggle
  taskList.addEventListener('change', (e) => {
    if (!e.target.classList.contains('task-checkbox')) return;
    const row = e.target.closest('.task-row');
    const checked = e.target.checked;
    row.classList.toggle('is-done', checked);
    row.dataset.status = checked ? 'erledigt' : 'offen';

    const pctLabel = row.querySelector('.task-pct-label');
    const bar = row.querySelector('.progress-bar');
    const prioEl = row.querySelector('.priority-indicator');

    if (checked) {
      if (pctLabel) pctLabel.textContent = '100 %';
      if (bar) {
        bar.style.width = '100%';
        bar.className = 'progress-bar bg-success';
      }
      if (prioEl) {
        prioEl.innerHTML = '<i class="bi bi-check-lg"></i>';
        prioEl.className = 'priority-indicator priority-done';
      }
    } else {
      const prevPct = row.dataset.progress || '0';
      if (pctLabel) pctLabel.textContent = `${prevPct} %`;
      if (bar) {
        bar.style.width = `${prevPct}%`;
        bar.className = 'progress-bar bg-primary';
      }
      if (prioEl) {
        if (row.dataset.priority === 'hoch') {
          prioEl.textContent = '!!';
          prioEl.className = 'priority-indicator priority-high';
        } else if (row.dataset.priority === 'mittel') {
          prioEl.textContent = '!';
          prioEl.className = 'priority-indicator priority-medium';
        } else {
          prioEl.textContent = '–';
          prioEl.className = 'priority-indicator priority-low';
        }
      }
    }
    applyFilters();
  });

  // Reset filters button
  const resetBtn = document.getElementById('resetFiltersBtn');
  if (resetBtn) {
    resetBtn.addEventListener('click', () => {
      [filterSubject, filterStatus, filterPriority, filterPeriod].forEach((el) => {
        if (el) el.value = 'all';
      });
      applyFilters();
    });
  }

  // Add new task form
  const newTaskForm = document.getElementById('newTaskForm');
  if (newTaskForm) {
    newTaskForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const title = document.getElementById('taskTitleInput').value.trim();
      const subject = document.getElementById('taskSubjectInput').value;
      const type = document.getElementById('taskTypeInput').value;
      const priority = document.getElementById('taskPriorityInput').value;
      const dateRaw = document.getElementById('taskDateInput').value;

      if (!title) return;

      const badgeClass =
        type === 'Prüfung' ? 'badge-pruefung' : type === 'Abgabe' ? 'badge-abgabe' : 'badge-ha';
      const prioHtml =
        priority === 'hoch'
          ? '<span class="priority-indicator priority-high" title="Priorität: Hoch">!!</span>'
          : priority === 'mittel'
          ? '<span class="priority-indicator priority-medium" title="Priorität: Mittel">!</span>'
          : '<span class="priority-indicator priority-low" title="Priorität: Niedrig">–</span>';

      const dateFormatted = dateRaw
        ? new Date(dateRaw + 'T00:00:00').toLocaleDateString('de-CH', {
            weekday: 'short',
            day: '2-digit',
            month: 'short',
          })
        : 'Ohne Datum';

      const subjectColorMap = {
        Mathe: 'bg-mathe',
        Deutsch: 'bg-deutsch',
        Informatik: 'bg-informatik',
        Englisch: 'bg-englisch',
        BWL: 'bg-bwl',
      };

      const row = document.createElement('div');
      row.className = 'task-row';
      row.dataset.subject = subject;
      row.dataset.status = 'offen';
      row.dataset.priority = priority;
      row.dataset.period = 'woche';
      row.dataset.progress = '0';
      row.innerHTML = `
        <input class="form-check-input task-checkbox m-0" type="checkbox" aria-label="${subject} – ${title}">
        <span class="subject-dot ${subjectColorMap[subject] || 'bg-primary'} d-none d-sm-inline-block"></span>
        <div class="flex-grow-1 min-w-0">
          <a href="aufgabe-detail.html" class="task-title-link d-block text-truncate">${subject} – ${title}</a>
          <div class="small text-secondary mt-1">
            <i class="bi bi-calendar3 me-1"></i>${dateFormatted}
          </div>
        </div>
        <span class="badge-type ${badgeClass}">${type}</span>
        ${prioHtml}
        <div class="task-progress-col d-none d-md-block" style="width: 150px;">
          <div class="d-flex justify-content-end small fw-bold mb-1 tabular-nums task-pct-label">0 %</div>
          <div class="progress progress-clean">
            <div class="progress-bar bg-primary" style="width: 0%"></div>
          </div>
        </div>
        <a href="aufgabe-detail.html" class="btn-icon-soft" title="Details öffnen"><i class="bi bi-chevron-right"></i></a>
      `;

      taskList.prepend(row);
      newTaskForm.reset();
      const modal = bootstrap.Modal.getInstance(document.getElementById('newTaskModal'));
      if (modal) modal.hide();
      applyFilters();
      showToast(`Aufgabe «${subject} – ${title}» hinzugefügt.`);
    });
  }

  applyFilters();
}

/* --------------------------------------------------------------------------
   3. Fächer-Verwaltung (Hinzufügen, Bearbeiten, Löschen)
   -------------------------------------------------------------------------- */
function initSubjectsPage() {
  const subjectList = document.getElementById('subjectList');
  if (!subjectList) return;

  const modalEl = document.getElementById('subjectModal');
  const modalTitle = document.getElementById('subjectModalLabel');
  const form = document.getElementById('subjectForm');
  const nameInput = document.getElementById('subjectNameInput');
  const codeInput = document.getElementById('subjectCodeInput');
  const teacherInput = document.getElementById('subjectTeacherInput');
  const colorInput = document.getElementById('subjectColorInput');
  const colorButtons = document.querySelectorAll('.color-option-btn');
  const countBadge = document.getElementById('subjectCountBadge');

  let editingRow = null;

  function updateCount() {
    const count = subjectList.querySelectorAll('.subject-row').length;
    if (countBadge) countBadge.textContent = `${count} Fächer`;
  }

  function selectColor(color) {
    if (colorInput) colorInput.value = color;
    colorButtons.forEach((btn) => {
      btn.classList.toggle('selected', btn.dataset.color === color);
    });
  }

  colorButtons.forEach((btn) => {
    btn.addEventListener('click', () => selectColor(btn.dataset.color));
  });

  const addBtn = document.getElementById('openAddSubjectBtn');
  if (addBtn) {
    addBtn.addEventListener('click', () => {
      editingRow = null;
      if (modalTitle) modalTitle.textContent = 'Neues Fach hinzufügen';
      form.reset();
      selectColor('#3b82f6');
    });
  }

  subjectList.addEventListener('click', (e) => {
    const editBtn = e.target.closest('.btn-edit-subject');
    const deleteBtn = e.target.closest('.btn-delete-subject');

    if (editBtn) {
      editingRow = editBtn.closest('.subject-row');
      if (modalTitle) modalTitle.textContent = 'Fach bearbeiten';
      nameInput.value = editingRow.dataset.name || '';
      codeInput.value = editingRow.dataset.code || '';
      teacherInput.value = editingRow.dataset.teacher || '';
      selectColor(editingRow.dataset.color || '#3b82f6');
      new bootstrap.Modal(modalEl).show();
    }

    if (deleteBtn) {
      const row = deleteBtn.closest('.subject-row');
      const name = row.dataset.name;
      row.remove();
      updateCount();
      showToast(`Fach «${name}» entfernt.`);
    }
  });

  if (form) {
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const name = nameInput.value.trim();
      const code = codeInput.value.trim().toUpperCase();
      const teacher = teacherInput.value.trim() || 'Nicht zugewiesen';
      const color = colorInput.value || '#3b82f6';
      if (!name || !code) return;

      if (editingRow) {
        editingRow.dataset.name = name;
        editingRow.dataset.code = code;
        editingRow.dataset.teacher = teacher;
        editingRow.dataset.color = color;
        editingRow.querySelector('.subject-swatch').style.backgroundColor = color;
        editingRow.querySelector('.subject-name-text').textContent = name;
        editingRow.querySelector('.subject-teacher-text').textContent = teacher;
        editingRow.querySelector('.subject-code-badge').textContent = code;
        showToast(`Fach «${name}» aktualisiert.`);
      } else {
        const row = document.createElement('div');
        row.className = 'subject-row';
        row.dataset.name = name;
        row.dataset.code = code;
        row.dataset.teacher = teacher;
        row.dataset.color = color;
        row.innerHTML = `
          <div class="d-flex align-items-center gap-3 min-w-0">
            <span class="subject-swatch" style="background-color: ${color};"></span>
            <div class="min-w-0">
              <div class="fw-bold text-dark subject-name-text text-truncate">${name}</div>
              <div class="small text-secondary subject-teacher-text">${teacher}</div>
            </div>
          </div>
          <div class="d-flex align-items-center gap-3">
            <span class="subject-code-badge">${code}</span>
            <div class="d-flex gap-2">
              <button type="button" class="btn-icon-soft btn-edit-subject" title="Bearbeiten"><i class="bi bi-pencil"></i></button>
              <button type="button" class="btn-icon-soft btn-danger-soft btn-delete-subject" title="Löschen"><i class="bi bi-trash3"></i></button>
            </div>
          </div>
        `;
        subjectList.appendChild(row);
        updateCount();
        showToast(`Fach «${name}» hinzugefügt.`);
      }

      const modal = bootstrap.Modal.getInstance(modalEl);
      if (modal) modal.hide();
    });
  }
}

/* --------------------------------------------------------------------------
   4. Aufgabe / Prüfung (Detailansicht – Lernziele & Fortschritt)
   -------------------------------------------------------------------------- */
function initTaskDetailPage() {
  const goalList = document.getElementById('learningGoalList');
  if (!goalList) return;

  const progressBar = document.getElementById('detailProgressBar');
  const progressText = document.getElementById('detailProgressText');
  const goalCounter = document.getElementById('goalCounterBadge');
  const addGoalForm = document.getElementById('addGoalForm');
  const newGoalInput = document.getElementById('newGoalInput');

  function updateProgress(recalc) {
    const checkboxes = goalList.querySelectorAll('.goal-checkbox');
    const total = checkboxes.length;
    const checked = Array.from(checkboxes).filter((cb) => cb.checked).length;

    if (goalCounter) goalCounter.textContent = `${checked} von ${total} erledigt`;

    if (recalc && total > 0) {
      const pct = Math.round((checked / total) * 100);
      if (progressBar) {
        progressBar.style.width = `${pct}%`;
        progressBar.className = `progress-bar ${pct === 100 ? 'bg-success' : 'bg-primary'}`;
      }
      if (progressText) progressText.textContent = `${pct} %`;
    }
  }

  goalList.addEventListener('change', (e) => {
    if (!e.target.classList.contains('goal-checkbox')) return;
    const item = e.target.closest('.goal-item');
    item.classList.toggle('completed', e.target.checked);
    updateProgress(true);
  });

  if (addGoalForm) {
    addGoalForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const text = newGoalInput.value.trim();
      if (!text) return;

      const label = document.createElement('label');
      label.className = 'goal-item';
      label.innerHTML = `
        <input class="form-check-input task-checkbox goal-checkbox m-0" type="checkbox">
        <span class="fw-medium">${text}</span>
      `;
      goalList.appendChild(label);
      newGoalInput.value = '';
      updateProgress(true);
      showToast('Lernziel hinzugefügt.');
    });
  }

  updateProgress(false);
}

/* --------------------------------------------------------------------------
   6. Noten- und Schnitt-Rechner
   -------------------------------------------------------------------------- */
function initGradesPage() {
  const tableBody = document.getElementById('gradesTableBody');
  if (!tableBody) return;

  const subjectData = {
    Mathe: [
      { title: 'Test 1', grade: 5.0, weight: 30 },
      { title: 'Prüfung 1', grade: 4.5, weight: 50 },
      { title: 'Projekt', grade: 5.5, weight: 20 },
    ],
    Deutsch: [
      { title: 'Textanalyse', grade: 5.2, weight: 40 },
      { title: 'Vortrag Literatur', grade: 5.5, weight: 30 },
      { title: 'Grammatik-Test', grade: 4.9, weight: 30 },
    ],
    Informatik: [
      { title: 'Web-Projekt HTML/CSS', grade: 5.5, weight: 40 },
      { title: 'Datenbanken Prüfung', grade: 5.0, weight: 40 },
      { title: 'Übungsserie JS', grade: 5.5, weight: 20 },
    ],
    Englisch: [
      { title: 'Vocabulary Unit 4', grade: 5.0, weight: 40 },
      { title: 'Essay Writing', grade: 5.0, weight: 30 },
      { title: 'Listening Test', grade: 5.0, weight: 30 },
    ],
    BWL: [
      { title: 'Rechnungswesen Test', grade: 4.5, weight: 50 },
      { title: 'Fallstudie Marketing', grade: 5.0, weight: 50 },
    ],
  };

  let currentSubject = 'Mathe';

  const headingEl = document.getElementById('gradeSubjectHeading');
  const subjectAvgEl = document.getElementById('subjectAverageVal');
  const overallAvgEl = document.getElementById('overallAverageVal');
  const weightSumEl = document.getElementById('weightSumText');
  const tabs = document.querySelectorAll('#gradeSubjectTabs .nav-link');

  function calcSubjectAvg(entries) {
    const totalWeight = entries.reduce((sum, item) => sum + item.weight, 0);
    if (totalWeight === 0) return 0;
    const weightedSum = entries.reduce((sum, item) => sum + item.grade * (item.weight / 100), 0);
    return weightedSum / (totalWeight / 100);
  }

  function renderGrades() {
    const entries = subjectData[currentSubject] || [];
    if (headingEl) headingEl.textContent = `Noten – ${currentSubject}`;

    tableBody.innerHTML = '';
    let totalWeight = 0;

    entries.forEach((item, idx) => {
      totalWeight += item.weight;
      const weighted = item.grade * (item.weight / 100);
      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td class="fw-semibold text-dark">${item.title}</td>
        <td class="tabular-nums fw-bold ${item.grade >= 4.0 ? 'text-dark' : 'text-danger'}">${item.grade.toFixed(1)}</td>
        <td class="tabular-nums text-secondary">${item.weight} %</td>
        <td class="tabular-nums fw-semibold text-primary">${weighted.toFixed(2)}</td>
        <td class="text-end">
          <button type="button" class="btn-icon-soft btn-danger-soft btn-delete-grade" data-index="${idx}" title="Note löschen">
            <i class="bi bi-trash3"></i>
          </button>
        </td>
      `;
      tableBody.appendChild(tr);
    });

    if (weightSumEl) {
      weightSumEl.textContent = `Gesamtgewichtung: ${totalWeight} %`;
      weightSumEl.className = `small fw-semibold ${totalWeight === 100 ? 'text-success' : 'text-warning'}`;
    }

    const subjAvg = calcSubjectAvg(entries);
    if (subjectAvgEl) subjectAvgEl.textContent = subjAvg.toFixed(2);

    // Overall average across all subjects
    const allAvgs = Object.values(subjectData)
      .map(calcSubjectAvg)
      .filter((v) => v > 0);
    const overall = allAvgs.reduce((a, b) => a + b, 0) / (allAvgs.length || 1);
    if (overallAvgEl) overallAvgEl.textContent = overall.toFixed(2);
  }

  tabs.forEach((tab) => {
    tab.addEventListener('click', (e) => {
      e.preventDefault();
      tabs.forEach((t) => t.classList.remove('active'));
      tab.classList.add('active');
      currentSubject = tab.dataset.subject;
      renderGrades();
    });
  });

  tableBody.addEventListener('click', (e) => {
    const delBtn = e.target.closest('.btn-delete-grade');
    if (!delBtn) return;
    const idx = parseInt(delBtn.dataset.index, 10);
    subjectData[currentSubject].splice(idx, 1);
    renderGrades();
    showToast('Note gelöscht.');
  });

  const addGradeForm = document.getElementById('addGradeForm');
  if (addGradeForm) {
    addGradeForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const title = document.getElementById('gradeTitleInput').value.trim();
      const grade = parseFloat(document.getElementById('gradeValueInput').value);
      const weight = parseInt(document.getElementById('gradeWeightInput').value, 10);
      if (!title || isNaN(grade) || isNaN(weight)) return;

      subjectData[currentSubject].push({ title, grade, weight });
      addGradeForm.reset();
      const modal = bootstrap.Modal.getInstance(document.getElementById('addGradeModal'));
      if (modal) modal.hide();
      renderGrades();
      showToast(`Note für ${currentSubject} gespeichert.`);
    });
  }

  renderGrades();
}

/* --------------------------------------------------------------------------
   7. Fokus-Timer (Pomodoro Countdown)
   -------------------------------------------------------------------------- */
function initTimerPage() {
  const displayEl = document.getElementById('timerDisplay');
  if (!displayEl) return;

  const modeLabelEl = document.getElementById('timerModeLabel');
  const ringEl = document.getElementById('timerRingProgress');
  const toggleBtn = document.getElementById('timerToggleBtn');
  const resetBtn = document.getElementById('timerResetBtn');
  const modeButtons = document.querySelectorAll('.timer-mode-btn');

  const radius = 104;
  const circumference = 2 * Math.PI * radius;
  if (ringEl) {
    ringEl.style.strokeDasharray = `${circumference}`;
    ringEl.style.strokeDashoffset = `${circumference * 0.25}`; // decorative initial arc like mockup
  }

  let totalSeconds = 25 * 60;
  let remainingSeconds = totalSeconds;
  let intervalId = null;
  let hasStarted = false;

  function updateDisplay() {
    const mins = Math.floor(remainingSeconds / 60);
    const secs = remainingSeconds % 60;
    displayEl.textContent = `${String(mins).padStart(2, '0')} : ${String(secs).padStart(2, '0')}`;

    if (ringEl && hasStarted) {
      const progress = remainingSeconds / totalSeconds;
      ringEl.style.strokeDashoffset = `${circumference * (1 - progress)}`;
    }
  }

  function stopTimer() {
    if (intervalId) {
      clearInterval(intervalId);
      intervalId = null;
    }
    toggleBtn.innerHTML = '<i class="bi bi-play-fill"></i>';
    toggleBtn.setAttribute('aria-label', 'Starten');
  }

  toggleBtn.addEventListener('click', () => {
    if (intervalId) {
      stopTimer();
      return;
    }
    hasStarted = true;
    toggleBtn.innerHTML = '<i class="bi bi-pause-fill"></i>';
    toggleBtn.setAttribute('aria-label', 'Pausieren');
    updateDisplay();

    intervalId = setInterval(() => {
      if (remainingSeconds > 0) {
        remainingSeconds--;
        updateDisplay();
      } else {
        stopTimer();
        showToast('Fokus-Einheit abgeschlossen! Gut gemacht.');
      }
    }, 1000);
  });

  resetBtn.addEventListener('click', () => {
    stopTimer();
    hasStarted = false;
    remainingSeconds = totalSeconds;
    updateDisplay();
    if (ringEl) ringEl.style.strokeDashoffset = `${circumference * 0.25}`;
  });

  modeButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      modeButtons.forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      stopTimer();
      hasStarted = false;
      totalSeconds = parseInt(btn.dataset.minutes, 10) * 60;
      remainingSeconds = totalSeconds;
      if (modeLabelEl) modeLabelEl.textContent = btn.dataset.label;
      updateDisplay();
      if (ringEl) ringEl.style.strokeDashoffset = `${circumference * 0.25}`;
    });
  });

  updateDisplay();
}

/* --------------------------------------------------------------------------
   8. Einstellungen
   -------------------------------------------------------------------------- */
function initSettingsPage() {
  const form = document.getElementById('settingsForm');
  if (!form) return;
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    showToast('Einstellungen erfolgreich gespeichert.');
  });
}
