const STORAGE_KEY = "daily-life-tracker:v1";

const views = [
  ["dashboard", "LayoutDashboard", "Dashboard"],
  ["calendar", "CalendarDays", "Calendar"],
  ["study", "BookOpen", "Study"],
  ["gym", "Dumbbell", "Gym"],
  ["food", "Apple", "Food"],
  ["work", "Kanban", "Work"],
  ["files", "Paperclip", "Files"],
  ["habits", "Repeat", "Habits"],
  ["sleep", "Moon", "Sleep"],
  ["review", "BarChart3", "Review"],
  ["settings", "Settings", "Settings"]
];

const mobileViews = views.map(([id]) => id);
const DB_NAME = "daily-life-tracker-files";
const DB_VERSION = 1;
const FILE_STORE = "attachments";

const todayISO = () => new Date().toISOString().slice(0, 10);
const uid = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const sum = (items, pick) => items.reduce((total, item) => total + Number(pick(item) || 0), 0);
const byDate = (items, date) => items.filter((item) => item.date === date);
const escapeHtml = (value = "") =>
  String(value).replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" }[char]));

const defaultState = {
  view: "dashboard",
  selectedDate: todayISO(),
  calendarMonth: todayISO(),
  theme: "light",
  profile: {
    name: "My Life",
    studyGoal: 4,
    calorieGoal: 2200,
    proteinGoal: 130,
    carbGoal: 240,
    fatGoal: 70,
    waterGoal: 8,
    sleepGoal: 8
  },
  timetable: [
    { id: uid(), date: todayISO(), time: "07:30", type: "food", title: "Breakfast and water" },
    { id: uid(), date: todayISO(), time: "09:00", type: "study", title: "Deep study block" },
    { id: uid(), date: todayISO(), time: "17:30", type: "gym", title: "Push workout" },
    { id: uid(), date: todayISO(), time: "20:00", type: "work", title: "Assignment review" }
  ],
  study: {
    subjects: [
      { id: uid(), name: "Excel Analytics", progress: 68, notes: "Practice dashboards, pivot tables, and formulas.", flashcards: [{ q: "What does a pivot table do?", a: "Summarizes and groups data quickly." }] },
      { id: uid(), name: "Statistics", progress: 42, notes: "Focus on probability, distributions, and hypothesis tests.", flashcards: [] }
    ],
    sessions: [{ id: uid(), date: todayISO(), subject: "Excel Analytics", topic: "Dashboard practice", hours: 1.5 }],
    deadlines: [{ id: uid(), title: "Finish restaurant sales dashboard", date: todayISO(), priority: "high" }]
  },
  gym: {
    workouts: [{ id: uid(), date: todayISO(), split: "Push", exercise: "Bench press", sets: 4, reps: 8, weight: 45, duration: 55, calories: 330 }],
    templates: ["Push", "Pull", "Legs", "Cardio", "Full body"]
  },
  food: {
    logs: [
      { id: uid(), date: todayISO(), meal: "Breakfast", name: "Oats and eggs", calories: 520, protein: 34, carbs: 54, fat: 18 },
      { id: uid(), date: todayISO(), meal: "Lunch", name: "Rice, chicken, vegetables", calories: 720, protein: 48, carbs: 82, fat: 19 }
    ],
    water: { [todayISO()]: 4 }
  },
  work: {
    tasks: [
      { id: uid(), title: "Clean workbook formulas", due: todayISO(), priority: "medium", status: "todo", details: "Review sheets and remove duplicate calculations." },
      { id: uid(), title: "Submit assignment notes", due: todayISO(), priority: "high", status: "doing", details: "Add screenshots and summary." }
    ]
  },
  habits: [
    { id: uid(), name: "Morning review", color: "study", done: { [todayISO()]: true } },
    { id: uid(), name: "No junk food", color: "food", done: {} },
    { id: uid(), name: "Walk outside", color: "gym", done: { [todayISO()]: true } }
  ],
  sleep: {
    logs: [{ id: uid(), date: todayISO(), start: "23:30", end: "07:00", hours: 7.5, energy: 7, mood: "Calm" }]
  }
};

let state = loadState();
let attachmentCache = [];
let fileStatus = "";
const app = document.querySelector("#app");

function loadState() {
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY));
    return stored ? mergeDefaults(defaultState, stored) : structuredClone(defaultState);
  } catch {
    return structuredClone(defaultState);
  }
}

function mergeDefaults(base, stored) {
  if (Array.isArray(base)) return Array.isArray(stored) ? stored : base;
  if (typeof base !== "object" || base === null) return stored ?? base;
  return Object.fromEntries(Object.keys(base).map((key) => [key, mergeDefaults(base[key], stored?.[key])]));
}

function saveState() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function openFilesDb() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(FILE_STORE)) {
        const store = db.createObjectStore(FILE_STORE, { keyPath: "id" });
        store.createIndex("date", "date");
        store.createIndex("category", "category");
        store.createIndex("createdAt", "createdAt");
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function withFileStore(mode, callback) {
  const db = await openFilesDb();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(FILE_STORE, mode);
    const store = transaction.objectStore(FILE_STORE);
    const result = callback(store);
    transaction.oncomplete = () => {
      db.close();
      resolve(result);
    };
    transaction.onerror = () => {
      db.close();
      reject(transaction.error);
    };
  });
}

async function loadAttachments() {
  try {
    await withFileStore("readonly", (store) => {
      const request = store.getAll();
      request.onsuccess = () => {
        attachmentCache = request.result.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      };
    });
  } catch {
    fileStatus = "File storage is not available in this browser.";
  }
}

async function saveAttachment(record) {
  await withFileStore("readwrite", (store) => store.put(record));
  attachmentCache = [record, ...attachmentCache.filter((item) => item.id !== record.id)];
}

async function removeAttachment(id) {
  await withFileStore("readwrite", (store) => store.delete(id));
  attachmentCache = attachmentCache.filter((item) => item.id !== id);
}

async function clearAttachments() {
  await withFileStore("readwrite", (store) => store.clear());
  attachmentCache = [];
}

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

async function handleAttachmentUpload(form, data) {
  const files = Array.from(form.elements.files.files || []);
  if (!files.length) {
    fileStatus = "Choose at least one file.";
    render();
    return;
  }
  fileStatus = "Saving files...";
  render();
  try {
    for (const file of files) {
      const record = {
        id: uid(),
        date: data.date || state.selectedDate,
        category: data.category || "study",
        title: data.title || file.name,
        name: file.name,
        type: file.type || "application/octet-stream",
        size: file.size,
        dataUrl: await readFileAsDataUrl(file),
        createdAt: new Date().toISOString()
      };
      await saveAttachment(record);
    }
    fileStatus = `${files.length} file${files.length === 1 ? "" : "s"} saved.`;
  } catch {
    fileStatus = "Could not save that file.";
  }
  render();
}

async function deleteAttachment(id) {
  try {
    await removeAttachment(id);
    fileStatus = "File deleted.";
  } catch {
    fileStatus = "Could not delete that file.";
  }
  render();
}

function setState(updater) {
  const next = typeof updater === "function" ? updater(state) : updater;
  state = next;
  saveState();
  render();
}

function update(path, value) {
  const keys = path.split(".");
  setState((draft) => {
    const next = structuredClone(draft);
    let target = next;
    keys.slice(0, -1).forEach((key) => (target = target[key]));
    target[keys.at(-1)] = value;
    return next;
  });
}

function navButton([id, icon, label], compact = false) {
  return `<button class="nav-item ${state.view === id ? "active" : ""}" data-action="view" data-view="${id}" title="${label}">
    <i data-lucide="${icon}"></i><span>${compact ? "" : label}</span>
  </button>`;
}

function render() {
  document.documentElement.dataset.theme = state.theme;
  document.body.dataset.theme = state.theme;
  const current = views.find(([id]) => id === state.view) || views[0];
  app.innerHTML = `
    <div class="app-shell">
      <aside class="sidebar">
        <div class="brand">
          <div class="brand-mark"><i data-lucide="Leaf"></i></div>
          <div>
            <h1>${escapeHtml(state.profile.name)}</h1>
            <p>${formatDate(state.selectedDate)}</p>
          </div>
        </div>
        <nav class="nav-list">${views.map((view) => navButton(view)).join("")}</nav>
        <div class="sidebar-footer">
          ${weeklySummaryLine()}
        </div>
      </aside>
      <main class="content">
        <div class="topbar">
          <div>
            <div class="eyebrow">${escapeHtml(current[2])}</div>
            <h1 class="page-title">${pageTitle(current[0])}</h1>
          </div>
          <div class="top-actions">
            <input type="date" value="${state.selectedDate}" data-action="select-date" aria-label="Selected date" />
            <button class="btn" data-action="theme"><i data-lucide="${state.theme === "dark" ? "Sun" : "Moon"}"></i>${state.theme === "dark" ? "Light" : "Dark"}</button>
          </div>
        </div>
        ${renderView()}
      </main>
      <nav class="bottom-nav">${views.filter(([id]) => mobileViews.includes(id)).map((view) => navButton(view, true)).join("")}</nav>
    </div>`;
  bindEvents();
  if (window.lucide) window.lucide.createIcons();
}

function pageTitle(view) {
  const titles = {
    dashboard: "Today, in balance",
    calendar: "Calendar rhythm",
    study: "Study sanctuary",
    gym: "Training log",
    food: "Nutrition garden",
    work: "Work board",
    files: "Files and images",
    habits: "Daily rituals",
    sleep: "Sleep and energy",
    review: "Weekly review",
    settings: "Settings"
  };
  return titles[view] || "Daily Life Tracker";
}

function renderView() {
  return {
    dashboard: renderDashboard,
    calendar: renderCalendar,
    study: renderStudy,
    gym: renderGym,
    food: renderFood,
    work: renderWork,
    files: renderFiles,
    habits: renderHabits,
    sleep: renderSleep,
    review: renderReview,
    settings: renderSettings
  }[state.view]();
}

function bindEvents() {
  app.querySelectorAll("[data-action='view']").forEach((button) => {
    button.addEventListener("click", () => update("view", button.dataset.view));
  });
  app.querySelector("[data-action='theme']")?.addEventListener("click", () => update("theme", state.theme === "dark" ? "light" : "dark"));
  app.querySelectorAll("[data-action='select-date']").forEach((control) => {
    control.addEventListener(control.tagName === "BUTTON" ? "click" : "change", (event) => selectDate(event.currentTarget.value));
  });
  app.querySelectorAll("[data-action='calendar-month']").forEach((button) => {
    button.addEventListener("click", () => shiftCalendarMonth(Number(button.dataset.offset)));
  });
  app.querySelector("[data-action='today']")?.addEventListener("click", () => selectDate(todayISO()));
  app.querySelectorAll("form[data-form]").forEach((form) => form.addEventListener("submit", handleForm));
  app.querySelectorAll("[data-delete]").forEach((button) => button.addEventListener("click", () => deleteItem(button.dataset.delete, button.dataset.id)));
  app.querySelectorAll("[data-file-delete]").forEach((button) => button.addEventListener("click", () => deleteAttachment(button.dataset.fileDelete)));
  app.querySelectorAll("[data-task-status]").forEach((button) => button.addEventListener("click", () => moveTask(button.dataset.id, button.dataset.taskStatus)));
  app.querySelectorAll("[data-water]").forEach((button) => button.addEventListener("click", () => setWater(Number(button.dataset.water))));
  app.querySelectorAll("[data-habit]").forEach((button) => button.addEventListener("click", () => toggleHabit(button.dataset.habit)));
  app.querySelectorAll("[data-progress]").forEach((input) => input.addEventListener("change", () => updateSubject(input.dataset.progress, { progress: Number(input.value) })));
  app.querySelectorAll("[data-notes]").forEach((textarea) => textarea.addEventListener("change", () => updateSubject(textarea.dataset.notes, { notes: textarea.value })));
  app.querySelector("[data-export]")?.addEventListener("click", () => exportData());
  app.querySelector("[data-import]")?.addEventListener("change", importData);
  app.querySelector("[data-reset]")?.addEventListener("click", resetData);
}

async function handleForm(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const data = Object.fromEntries(new FormData(form).entries());
  const type = form.dataset.form;
  if (type === "attachment") {
    await handleAttachmentUpload(form, data);
    return;
  }
  const next = structuredClone(state);
  if (type === "timetable") next.timetable.push({ id: uid(), date: state.selectedDate, time: data.time, type: data.type, title: data.title });
  if (type === "study-session") next.study.sessions.push({ id: uid(), date: data.date || state.selectedDate, subject: data.subject, topic: data.topic, hours: Number(data.hours) });
  if (type === "subject") next.study.subjects.push({ id: uid(), name: data.name, progress: Number(data.progress || 0), notes: data.notes || "", flashcards: [] });
  if (type === "deadline") next.study.deadlines.push({ id: uid(), title: data.title, date: data.date, priority: data.priority });
  if (type === "flashcard") {
    const subject = next.study.subjects.find((item) => item.id === data.subjectId);
    subject?.flashcards.push({ q: data.q, a: data.a });
  }
  if (type === "workout") next.gym.workouts.push({ id: uid(), date: data.date || state.selectedDate, split: data.split, exercise: data.exercise, sets: Number(data.sets), reps: Number(data.reps), weight: Number(data.weight), duration: Number(data.duration), calories: Number(data.calories) });
  if (type === "food") next.food.logs.push({ id: uid(), date: data.date || state.selectedDate, meal: data.meal, name: data.name, calories: Number(data.calories), protein: Number(data.protein), carbs: Number(data.carbs), fat: Number(data.fat) });
  if (type === "task") next.work.tasks.push({ id: uid(), title: data.title, due: data.due, priority: data.priority, status: data.status, details: data.details || "" });
  if (type === "habit") next.habits.push({ id: uid(), name: data.name, color: data.color, done: {} });
  if (type === "sleep") {
    const hours = Number(data.hours) || computeSleepHours(data.start, data.end);
    next.sleep.logs.push({ id: uid(), date: data.date || state.selectedDate, start: data.start, end: data.end, hours, energy: Number(data.energy), mood: data.mood });
  }
  if (type === "settings") {
    next.profile = { ...next.profile, ...Object.fromEntries(Object.entries(data).map(([key, value]) => [key, isNaN(Number(value)) || key === "name" ? value : Number(value)])) };
  }
  state = next;
  saveState();
  render();
}

function deleteItem(collection, id) {
  setState((draft) => {
    const next = structuredClone(draft);
    const map = {
      timetable: next.timetable,
      sessions: next.study.sessions,
      subjects: next.study.subjects,
      deadlines: next.study.deadlines,
      workouts: next.gym.workouts,
      food: next.food.logs,
      tasks: next.work.tasks,
      habits: next.habits,
      sleep: next.sleep.logs
    };
    const list = map[collection];
    const index = list?.findIndex((item) => item.id === id);
    if (index > -1) list.splice(index, 1);
    return next;
  });
}

function selectDate(date) {
  if (!date) return;
  setState((draft) => ({ ...draft, selectedDate: date, calendarMonth: date }));
}

function shiftCalendarMonth(offset) {
  setState((draft) => {
    const current = new Date(`${draft.calendarMonth || draft.selectedDate}T12:00:00`);
    const nextMonth = new Date(current.getFullYear(), current.getMonth() + offset, 1, 12);
    return { ...draft, calendarMonth: nextMonth.toISOString().slice(0, 10) };
  });
}

function moveTask(id, status) {
  setState((draft) => {
    const next = structuredClone(draft);
    const task = next.work.tasks.find((item) => item.id === id);
    if (task) task.status = status;
    return next;
  });
}

function setWater(cups) {
  setState((draft) => {
    const next = structuredClone(draft);
    next.food.water[state.selectedDate] = cups;
    return next;
  });
}

function toggleHabit(id) {
  setState((draft) => {
    const next = structuredClone(draft);
    const habit = next.habits.find((item) => item.id === id);
    if (habit) habit.done[state.selectedDate] = !habit.done[state.selectedDate];
    return next;
  });
}

function updateSubject(id, patch) {
  setState((draft) => {
    const next = structuredClone(draft);
    const subject = next.study.subjects.find((item) => item.id === id);
    if (subject) Object.assign(subject, patch);
    return next;
  });
}

function renderDashboard() {
  const metrics = dayMetrics(state.selectedDate);
  const dueTasks = state.work.tasks.filter((task) => task.status !== "done").sort((a, b) => a.due.localeCompare(b.due)).slice(0, 4);
  return `
    <section class="hero-strip">
      <div class="hero-content">
        <div>
          <div class="eyebrow">Daily Life Tracker</div>
          <h2 class="page-title">Build the day gently, then follow it clearly.</h2>
        </div>
        <p>Study notes, workout logs, nutrition, assignments, habits, and sleep live together here, so every part of the day has a place without feeling crowded.</p>
        <div class="hero-metrics">
          <span class="metric-pill"><i data-lucide="BookOpen"></i>${metrics.studyHours.toFixed(1)}h study</span>
          <span class="metric-pill"><i data-lucide="Dumbbell"></i>${metrics.workouts} workout${metrics.workouts === 1 ? "" : "s"}</span>
          <span class="metric-pill"><i data-lucide="Apple"></i>${metrics.calories} kcal</span>
          <span class="metric-pill"><i data-lucide="CheckCircle2"></i>${metrics.doneTasks} done</span>
        </div>
      </div>
    </section>
    <section class="grid four">
      ${statCard("Study", `${metrics.studyHours.toFixed(1)}h`, `${state.profile.studyGoal}h goal`, metrics.studyHours / state.profile.studyGoal)}
      ${statCard("Protein", `${metrics.protein}g`, `${state.profile.proteinGoal}g goal`, metrics.protein / state.profile.proteinGoal)}
      ${statCard("Water", `${metrics.water}/${state.profile.waterGoal}`, "cups today", metrics.water / state.profile.waterGoal)}
      ${statCard("Sleep", `${metrics.sleepHours.toFixed(1)}h`, `${state.profile.sleepGoal}h goal`, metrics.sleepHours / state.profile.sleepGoal)}
    </section>
    <section class="grid two" style="margin-top:16px">
      <div class="tool-panel">
        <div class="section-head">
          <div><h2>Today timetable</h2><p>${formatDate(state.selectedDate)}</p></div>
          <button class="btn" data-action="view" data-view="calendar"><i data-lucide="CalendarPlus"></i>Plan</button>
        </div>
        ${renderTimeline(state.selectedDate)}
      </div>
      <div class="tool-panel">
        <div class="section-head">
          <div><h2>Focus queue</h2><p>Assignments and tasks that need attention next.</p></div>
          <button class="btn" data-action="view" data-view="work"><i data-lucide="Kanban"></i>Board</button>
        </div>
        <div class="list">${dueTasks.length ? dueTasks.map(renderTaskCompact).join("") : `<div class="empty">No pending work tasks.</div>`}</div>
      </div>
    </section>
    <section class="grid two" style="margin-top:16px">
      <div class="tool-panel">
        <div class="section-head">
          <div><h2>Study progress</h2><p>Subject progress and weak spots stay close to your daily plan.</p></div>
        </div>
        <div class="list">${state.study.subjects.map(renderSubjectMini).join("")}</div>
      </div>
      <div class="tool-panel">
        <div class="section-head">
          <div><h2>Daily rituals</h2><p>Small habits that keep the bigger goals moving.</p></div>
        </div>
        ${renderHabitChecks()}
      </div>
    </section>`;
}

function renderCalendar() {
  return `
    <section class="section-head">
      <div><h2>Calendar and timetable</h2><p>Tap a day, add blocks, and keep study, gym, meals, work, and rest visible in one rhythm.</p></div>
    </section>
    <section class="calendar-layout">
      <div class="tool-panel">${renderMonth()}</div>
      <div class="tool-panel">
        <div class="section-head">
          <div><h2>${formatDate(state.selectedDate)}</h2><p>Items added here go only onto the selected calendar day.</p></div>
        </div>
        ${renderTimeline(state.selectedDate)}
        <hr style="border:0;border-top:1px solid var(--line);margin:16px 0" />
        ${timetableForm()}
      </div>
    </section>`;
}

function renderStudy() {
  const sessions = byDate(state.study.sessions, state.selectedDate);
  const subjectOptions = state.study.subjects.map((subject) => `<option>${escapeHtml(subject.name)}</option>`).join("");
  return `
    <section class="section-head">
      <div><h2>Study hub</h2><p>Track hours, notes, topics, flashcards, deadlines, and progress for every subject.</p></div>
    </section>
    <section class="grid three">
      ${statCard("Today", `${sum(sessions, (s) => s.hours).toFixed(1)}h`, `${state.profile.studyGoal}h goal`, sum(sessions, (s) => s.hours) / state.profile.studyGoal)}
      ${statCard("Subjects", state.study.subjects.length, "active subjects", 1)}
      ${statCard("Deadlines", state.study.deadlines.length, "tracked", 1)}
    </section>
    <section class="grid two" style="margin-top:16px">
      <div class="tool-panel">
        <h2>Log study session</h2>
        <form class="form-grid" data-form="study-session">
          ${dateField()}
          <div class="field"><label>Subject</label><select name="subject">${subjectOptions}</select></div>
          <div class="field"><label>Topic</label><input name="topic" placeholder="Topic covered" required /></div>
          <div class="field"><label>Hours</label><input name="hours" type="number" step="0.25" min="0" required /></div>
          <button class="btn primary" type="submit"><i data-lucide="Plus"></i>Add session</button>
        </form>
      </div>
      <div class="tool-panel">
        <h2>Add subject</h2>
        <form class="form-grid" data-form="subject">
          <div class="field"><label>Name</label><input name="name" placeholder="Subject" required /></div>
          <div class="field"><label>Progress</label><input name="progress" type="number" min="0" max="100" value="0" /></div>
          <div class="field full"><label>Starting notes</label><textarea name="notes" placeholder="Important formulas, chapters, weak topics"></textarea></div>
          <button class="btn primary" type="submit"><i data-lucide="Plus"></i>Add subject</button>
        </form>
      </div>
    </section>
    <section class="grid two" style="margin-top:16px">
      <div class="tool-panel">
        <div class="section-head"><div><h2>Subjects and notes</h2><p>Edit progress and keep notes inside each subject.</p></div></div>
        <div class="list">${state.study.subjects.map(renderSubjectFull).join("")}</div>
      </div>
      <div class="tool-panel">
        <div class="section-head"><div><h2>Deadlines and flashcards</h2><p>Keep urgency and quick revision together.</p></div></div>
        ${deadlineForm()}
        <div class="list" style="margin-top:12px">${state.study.deadlines.sort((a, b) => a.date.localeCompare(b.date)).map(renderDeadline).join("") || `<div class="empty">No deadlines yet.</div>`}</div>
        <hr style="border:0;border-top:1px solid var(--line);margin:16px 0" />
        ${flashcardForm()}
        <div class="list" style="margin-top:12px">${renderFlashcards()}</div>
      </div>
    </section>`;
}

function renderGym() {
  const workouts = byDate(state.gym.workouts, state.selectedDate);
  return `
    <section class="section-head">
      <div><h2>Gym and fitness</h2><p>Log split, exercise, sets, reps, weight, duration, and calories so progress is easy to see over time.</p></div>
    </section>
    <section class="grid four">
      ${statCard("Sessions today", workouts.length, "workouts", workouts.length ? 1 : 0)}
      ${statCard("Volume", `${sum(workouts, (w) => w.sets * w.reps * w.weight)}kg`, "sets x reps x kg", 1)}
      ${statCard("Calories", sum(workouts, (w) => w.calories), "burned", 1)}
      ${statCard("Duration", `${sum(workouts, (w) => w.duration)}m`, "training", 1)}
    </section>
    <section class="grid two" style="margin-top:16px">
      <div class="tool-panel">
        <h2>Log workout</h2>
        <form class="form-grid" data-form="workout">
          ${dateField()}
          <div class="field"><label>Split</label><select name="split">${state.gym.templates.map((x) => `<option>${x}</option>`).join("")}</select></div>
          <div class="field"><label>Exercise</label><input name="exercise" placeholder="Exercise" required /></div>
          <div class="field"><label>Sets</label><input name="sets" type="number" min="1" required /></div>
          <div class="field"><label>Reps</label><input name="reps" type="number" min="1" required /></div>
          <div class="field"><label>Weight kg</label><input name="weight" type="number" min="0" step="0.5" /></div>
          <div class="field"><label>Duration min</label><input name="duration" type="number" min="0" /></div>
          <div class="field"><label>Calories</label><input name="calories" type="number" min="0" /></div>
          <button class="btn primary" type="submit"><i data-lucide="Plus"></i>Add workout</button>
        </form>
      </div>
      <div class="tool-panel">
        <div class="section-head"><div><h2>Workout history</h2><p>Your latest training logs, newest first.</p></div></div>
        <div class="list">${state.gym.workouts.slice().sort((a, b) => b.date.localeCompare(a.date)).map(renderWorkout).join("") || `<div class="empty">No workouts logged.</div>`}</div>
      </div>
    </section>`;
}

function renderFood() {
  const logs = byDate(state.food.logs, state.selectedDate);
  const metrics = dayMetrics(state.selectedDate);
  return `
    <section class="section-head">
      <div><h2>Food and nutrition</h2><p>Track meal type, calories, protein, carbs, fat, and water with quick daily feedback.</p></div>
    </section>
    <section class="macro-grid">
      ${macroBox("Calories", metrics.calories, state.profile.calorieGoal, "kcal")}
      ${macroBox("Protein", metrics.protein, state.profile.proteinGoal, "g")}
      ${macroBox("Carbs", metrics.carbs, state.profile.carbGoal, "g")}
      ${macroBox("Fat", metrics.fat, state.profile.fatGoal, "g")}
    </section>
    <section class="grid two" style="margin-top:16px">
      <div class="tool-panel">
        <h2>Log meal</h2>
        <form class="form-grid" data-form="food">
          ${dateField()}
          <div class="field"><label>Meal</label><select name="meal"><option>Breakfast</option><option>Lunch</option><option>Snack</option><option>Dinner</option></select></div>
          <div class="field"><label>Food</label><input name="name" placeholder="What you ate" required /></div>
          <div class="field"><label>Calories</label><input name="calories" type="number" min="0" required /></div>
          <div class="field"><label>Protein g</label><input name="protein" type="number" min="0" /></div>
          <div class="field"><label>Carbs g</label><input name="carbs" type="number" min="0" /></div>
          <div class="field"><label>Fat g</label><input name="fat" type="number" min="0" /></div>
          <button class="btn primary" type="submit"><i data-lucide="Plus"></i>Add meal</button>
        </form>
      </div>
      <div class="tool-panel">
        <h2>Water</h2>
        <p class="muted small">${metrics.water} of ${state.profile.waterGoal} cups today</p>
        <div class="cup-row">${Array.from({ length: state.profile.waterGoal }, (_, i) => `<button class="cup ${i < metrics.water ? "filled" : ""}" data-water="${i + 1}" title="${i + 1} cup"><i data-lucide="GlassWater"></i></button>`).join("")}</div>
      </div>
    </section>
    <section class="tool-panel" style="margin-top:16px">
      <div class="section-head"><div><h2>Meal log</h2><p>Everything logged for ${formatDate(state.selectedDate)}.</p></div></div>
      <div class="list">${logs.map(renderFoodLog).join("") || `<div class="empty">No meals logged for this day.</div>`}</div>
    </section>`;
}

function renderWork() {
  const statuses = [["todo", "To Do"], ["doing", "In Progress"], ["done", "Done"]];
  return `
    <section class="section-head">
      <div><h2>Work and assignments</h2><p>Assignments, projects, tasks, due dates, priorities, and status all stay in one board.</p></div>
    </section>
    <section class="tool-panel">
      <h2>Add task</h2>
      <form class="form-grid" data-form="task">
        <div class="field"><label>Title</label><input name="title" placeholder="Task or assignment" required /></div>
        <div class="field"><label>Due</label><input name="due" type="date" value="${state.selectedDate}" required /></div>
        <div class="field"><label>Priority</label><select name="priority"><option>high</option><option>medium</option><option>low</option></select></div>
        <div class="field"><label>Status</label><select name="status"><option value="todo">To Do</option><option value="doing">In Progress</option><option value="done">Done</option></select></div>
        <div class="field full"><label>Details</label><textarea name="details" placeholder="Subtasks, links, notes"></textarea></div>
        <button class="btn primary" type="submit"><i data-lucide="Plus"></i>Add task</button>
      </form>
    </section>
    <section class="kanban" style="margin-top:16px">
      ${statuses.map(([status, label]) => renderKanbanColumn(status, label)).join("")}
    </section>`;
}

function renderFiles() {
  const selectedFiles = attachmentCache.filter((item) => item.date === state.selectedDate);
  const categories = ["study", "gym", "food", "work", "sleep"];
  return `
    <section class="section-head">
      <div><h2>Files and images</h2><p>Upload study notes, PDFs, assignment files, gym photos, meal photos, and screenshots for the selected day.</p></div>
    </section>
    <section class="grid four">
      ${statCard("Files", attachmentCache.length, "total saved", attachmentCache.length ? 1 : 0)}
      ${statCard("Today", selectedFiles.length, formatDate(state.selectedDate), selectedFiles.length ? 1 : 0)}
      ${statCard("Images", attachmentCache.filter((item) => item.type.startsWith("image/")).length, "photo files", 1)}
      ${statCard("Storage", formatBytes(sum(attachmentCache, (item) => item.size)), "browser saved", 1)}
    </section>
    <section class="grid two" style="margin-top:16px">
      <div class="tool-panel">
        <h2>Upload</h2>
        <form class="form-grid" data-form="attachment">
          ${dateField()}
          <div class="field"><label>Section</label><select name="category">${categories.map((category) => `<option value="${category}">${capitalize(category)}</option>`).join("")}</select></div>
          <div class="field"><label>Title</label><input name="title" placeholder="Optional title" /></div>
          <div class="field full"><label>Files</label><input name="files" type="file" multiple accept="image/*,.pdf,.doc,.docx,.xls,.xlsx,.csv,.txt,.md" /></div>
          <button class="btn primary" type="submit"><i data-lucide="Upload"></i>Save upload</button>
        </form>
        ${fileStatus ? `<p class="muted small">${escapeHtml(fileStatus)}</p>` : ""}
      </div>
      <div class="tool-panel">
        <div class="section-head">
          <div><h2>${formatDate(state.selectedDate)}</h2><p>Files connected to the currently selected date.</p></div>
        </div>
        <div class="attachment-grid">${selectedFiles.length ? selectedFiles.map(renderAttachment).join("") : `<div class="empty">No files for this day.</div>`}</div>
      </div>
    </section>
    <section class="tool-panel" style="margin-top:16px">
      <div class="section-head"><div><h2>All uploads</h2><p>Newest files appear first.</p></div></div>
      <div class="attachment-grid">${attachmentCache.length ? attachmentCache.map(renderAttachment).join("") : `<div class="empty">No uploaded files yet.</div>`}</div>
    </section>`;
}

function renderAttachment(file) {
  const isImage = file.type.startsWith("image/");
  return `<div class="attachment-card">
    <div class="attachment-preview">
      ${isImage ? `<img src="${file.dataUrl}" alt="${escapeHtml(file.title)}" />` : `<i data-lucide="${fileIcon(file.type)}"></i>`}
    </div>
    <div class="attachment-body">
      <div class="list-title">
        <strong>${escapeHtml(file.title || file.name)}</strong>
        <span class="tag ${file.category}">${escapeHtml(file.category)}</span>
      </div>
      <p class="muted small">${escapeHtml(file.name)} · ${formatBytes(file.size)} · ${formatDate(file.date)}</p>
      <div class="row">
        <a class="btn" href="${file.dataUrl}" download="${escapeHtml(file.name)}"><i data-lucide="Download"></i>Download</a>
        <a class="btn" href="${file.dataUrl}" target="_blank" rel="noreferrer"><i data-lucide="ExternalLink"></i>Open</a>
        <button class="icon-btn" data-file-delete="${file.id}" title="Delete file"><i data-lucide="Trash2"></i></button>
      </div>
    </div>
  </div>`;
}

function renderHabits() {
  return `
    <section class="section-head">
      <div><h2>Habit tracker</h2><p>Track the small repeatable actions that support study, fitness, food, sleep, and focus.</p></div>
    </section>
    <section class="grid two">
      <div class="tool-panel">
        <h2>Add habit</h2>
        <form class="form-grid" data-form="habit">
          <div class="field"><label>Name</label><input name="name" placeholder="Habit" required /></div>
          <div class="field"><label>Type</label><select name="color"><option value="study">Study</option><option value="gym">Gym</option><option value="food">Food</option><option value="work">Work</option><option value="sleep">Sleep</option></select></div>
          <button class="btn primary" type="submit"><i data-lucide="Plus"></i>Add habit</button>
        </form>
      </div>
      <div class="tool-panel">
        <h2>${formatDate(state.selectedDate)}</h2>
        ${renderHabitChecks()}
      </div>
    </section>
    <section class="tool-panel" style="margin-top:16px">
      <div class="section-head"><div><h2>Habit streaks</h2><p>Streaks are counted backwards from the selected day.</p></div></div>
      <div class="habit-grid">${state.habits.map(renderHabitStreak).join("") || `<div class="empty">No habits yet.</div>`}</div>
    </section>`;
}

function renderSleep() {
  const logs = byDate(state.sleep.logs, state.selectedDate);
  const avg = state.sleep.logs.length ? sum(state.sleep.logs, (s) => s.hours) / state.sleep.logs.length : 0;
  return `
    <section class="section-head">
      <div><h2>Sleep and energy</h2><p>Record sleep duration, mood, and energy so you can connect rest with study and gym performance.</p></div>
    </section>
    <section class="grid three">
      ${statCard("Today sleep", `${sum(logs, (s) => s.hours).toFixed(1)}h`, `${state.profile.sleepGoal}h goal`, sum(logs, (s) => s.hours) / state.profile.sleepGoal)}
      ${statCard("Average", `${avg.toFixed(1)}h`, "all logs", avg / state.profile.sleepGoal)}
      ${statCard("Energy", `${logs[0]?.energy || "-"} / 10`, logs[0]?.mood || "not logged", (logs[0]?.energy || 0) / 10)}
    </section>
    <section class="grid two" style="margin-top:16px">
      <div class="tool-panel">
        <h2>Log sleep</h2>
        <form class="form-grid" data-form="sleep">
          ${dateField()}
          <div class="field"><label>Sleep time</label><input name="start" type="time" required /></div>
          <div class="field"><label>Wake time</label><input name="end" type="time" required /></div>
          <div class="field"><label>Hours override</label><input name="hours" type="number" min="0" step="0.25" placeholder="Optional" /></div>
          <div class="field"><label>Energy</label><input name="energy" type="number" min="1" max="10" required /></div>
          <div class="field"><label>Mood</label><input name="mood" placeholder="Calm, tired, focused" required /></div>
          <button class="btn primary" type="submit"><i data-lucide="Plus"></i>Add sleep</button>
        </form>
      </div>
      <div class="tool-panel">
        <div class="section-head"><div><h2>Sleep history</h2><p>Newest logs first.</p></div></div>
        <div class="list">${state.sleep.logs.slice().sort((a, b) => b.date.localeCompare(a.date)).map(renderSleepLog).join("") || `<div class="empty">No sleep logs yet.</div>`}</div>
      </div>
    </section>`;
}

function renderReview() {
  const days = lastNDays(7, state.selectedDate);
  const rows = days.map((date) => ({ date, ...dayMetrics(date) }));
  const totals = {
    study: sum(rows, (r) => r.studyHours),
    workouts: sum(rows, (r) => r.workouts),
    calories: Math.round(sum(rows, (r) => r.calories) / 7),
    done: sum(rows, (r) => r.doneTasks),
    sleep: sum(rows, (r) => r.sleepHours) / 7
  };
  return `
    <section class="section-head">
      <div><h2>Weekly review</h2><p>See the week in one place: study hours, gym sessions, nutrition averages, completed work, sleep, and habit consistency.</p></div>
    </section>
    <section class="grid five"></section>
    <section class="grid four">
      ${statCard("Study", `${totals.study.toFixed(1)}h`, "last 7 days", totals.study / (state.profile.studyGoal * 7))}
      ${statCard("Gym", totals.workouts, "sessions", totals.workouts / 4)}
      ${statCard("Calories", totals.calories, "daily avg", totals.calories / state.profile.calorieGoal)}
      ${statCard("Sleep", `${totals.sleep.toFixed(1)}h`, "daily avg", totals.sleep / state.profile.sleepGoal)}
    </section>
    <section class="grid two" style="margin-top:16px">
      <div class="tool-panel">
        <h2>Study by day</h2>
        ${barChart(rows, "studyHours", state.profile.studyGoal, "h")}
      </div>
      <div class="tool-panel">
        <h2>Calories by day</h2>
        ${barChart(rows, "calories", state.profile.calorieGoal, "kcal")}
      </div>
    </section>
    <section class="grid two" style="margin-top:16px">
      <div class="tool-panel">
        <h2>Completed tasks</h2>
        ${barChart(rows, "doneTasks", Math.max(1, Math.max(...rows.map((r) => r.doneTasks))), "")}
      </div>
      <div class="tool-panel">
        <h2>Habit consistency</h2>
        <div class="chart-bars">${state.habits.map((habit) => {
          const done = days.filter((date) => habit.done[date]).length;
          return `<div class="bar-row"><span>${escapeHtml(habit.name)}</span><div class="progress"><span style="width:${(done / 7) * 100}%"></span></div><span>${done}/7</span></div>`;
        }).join("") || `<div class="empty">No habits yet.</div>`}</div>
      </div>
    </section>`;
}

function renderSettings() {
  return `
    <section class="section-head">
      <div><h2>Goals and data</h2><p>Adjust your targets, export your saved data, import a backup, or reset the tracker.</p></div>
    </section>
    <section class="grid two">
      <div class="tool-panel">
        <h2>Daily targets</h2>
        <form class="form-grid" data-form="settings">
          ${settingsInput("name", "App name", "text")}
          ${settingsInput("studyGoal", "Study hours")}
          ${settingsInput("calorieGoal", "Calories")}
          ${settingsInput("proteinGoal", "Protein g")}
          ${settingsInput("carbGoal", "Carbs g")}
          ${settingsInput("fatGoal", "Fat g")}
          ${settingsInput("waterGoal", "Water cups")}
          ${settingsInput("sleepGoal", "Sleep hours")}
          <button class="btn primary" type="submit"><i data-lucide="Save"></i>Save goals</button>
        </form>
      </div>
      <div class="tool-panel">
        <h2>Data tools</h2>
        <div class="list">
          <button class="btn" data-export><i data-lucide="Download"></i>Export JSON backup</button>
          <label class="btn" for="import-file"><i data-lucide="Upload"></i>Import JSON backup</label>
          <input id="import-file" data-import type="file" accept="application/json" style="display:none" />
          <button class="btn danger" data-reset><i data-lucide="Trash2"></i>Reset app data</button>
        </div>
      </div>
    </section>`;
}

function statCard(label, value, hint, percent) {
  return `<div class="card stat">
    <span class="muted small">${escapeHtml(label)}</span>
    <span class="stat-value">${escapeHtml(value)}</span>
    <span class="muted small">${escapeHtml(hint)}</span>
    <div class="progress"><span style="width:${clamp((Number(percent) || 0) * 100, 0, 100)}%"></span></div>
  </div>`;
}

function macroBox(label, value, goal, unit) {
  return `<div class="macro-box">
    <div class="list-title"><strong>${label}</strong><span class="muted small">${value}/${goal} ${unit}</span></div>
    <div class="progress"><span style="width:${clamp((value / goal) * 100, 0, 100)}%"></span></div>
  </div>`;
}

function renderMonth() {
  const current = new Date(`${state.calendarMonth || state.selectedDate}T12:00:00`);
  const year = current.getFullYear();
  const month = current.getMonth();
  const first = new Date(year, month, 1);
  const start = new Date(first);
  start.setDate(first.getDate() - first.getDay());
  const cells = Array.from({ length: 42 }, (_, index) => {
    const day = new Date(start);
    day.setDate(start.getDate() + index);
    const iso = day.toISOString().slice(0, 10);
    const blocks = byDate(state.timetable, iso).slice(0, 5);
    return `<button class="day-cell ${iso === state.selectedDate ? "active" : ""} ${day.getMonth() !== month ? "muted-day" : ""}" data-action="select-date" value="${iso}" title="Select ${formatDate(iso)}">
      <span>${day.getDate()}</span>
      <span class="dots">${blocks.map((block) => `<span class="dot ${block.type}"></span>`).join("")}</span>
    </button>`;
  }).join("");
  return `<div class="calendar-toolbar">
      <button class="icon-btn" data-action="calendar-month" data-offset="-1" title="Previous month"><i data-lucide="ChevronLeft"></i></button>
      <div>
        <h2>${current.toLocaleString(undefined, { month: "long", year: "numeric" })}</h2>
        <p>Dots show busy days by activity type.</p>
      </div>
      <button class="icon-btn" data-action="calendar-month" data-offset="1" title="Next month"><i data-lucide="ChevronRight"></i></button>
      <button class="btn" data-action="today"><i data-lucide="CalendarClock"></i>Today</button>
    </div>
    <div class="calendar-grid">
      ${["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((day) => `<div class="weekday">${day}</div>`).join("")}
      ${cells}
    </div>`;
}

function renderTimeline(date) {
  const blocks = byDate(state.timetable, date).sort((a, b) => a.time.localeCompare(b.time));
  if (!blocks.length) return `<div class="empty">No timetable blocks yet. Add one below.</div>`;
  return `<div class="timeline">${blocks.map((block) => `<div class="time-block ${block.type}">
    <strong>${escapeHtml(block.time)}</strong>
    <div><div>${escapeHtml(block.title)}</div><span class="tag ${block.type}">${escapeHtml(block.type)}</span></div>
    <button class="icon-btn" data-delete="timetable" data-id="${block.id}" title="Delete"><i data-lucide="Trash2"></i></button>
  </div>`).join("")}</div>`;
}

function timetableForm() {
  return `<form class="form-grid" data-form="timetable">
    <div class="field full">
      <label>Selected calendar day</label>
      <input value="${formatDate(state.selectedDate)}" readonly />
    </div>
    <div class="field"><label>Time</label><input name="time" type="time" required /></div>
    <div class="field"><label>Type</label><select name="type"><option value="study">Study</option><option value="gym">Gym</option><option value="food">Food</option><option value="work">Work</option><option value="sleep">Sleep</option></select></div>
    <div class="field"><label>Title</label><input name="title" placeholder="Activity" required /></div>
    <button class="btn primary" type="submit"><i data-lucide="Plus"></i>Add block</button>
  </form>`;
}

function dateField() {
  return `<div class="field"><label>Date</label><input name="date" type="date" value="${state.selectedDate}" /></div>`;
}

function renderSubjectMini(subject) {
  return `<div class="list-item">
    <div class="list-title"><strong>${escapeHtml(subject.name)}</strong><span>${subject.progress}%</span></div>
    <div class="progress"><span style="width:${subject.progress}%"></span></div>
  </div>`;
}

function renderSubjectFull(subject) {
  return `<div class="list-item">
    <div class="list-title">
      <strong>${escapeHtml(subject.name)}</strong>
      <button class="icon-btn" data-delete="subjects" data-id="${subject.id}" title="Delete subject"><i data-lucide="Trash2"></i></button>
    </div>
    <div class="field"><label>Progress</label><input data-progress="${subject.id}" type="range" min="0" max="100" value="${subject.progress}" /></div>
    <div class="field"><label>Notes</label><textarea data-notes="${subject.id}">${escapeHtml(subject.notes)}</textarea></div>
  </div>`;
}

function deadlineForm() {
  return `<form class="form-grid" data-form="deadline">
    <div class="field"><label>Title</label><input name="title" placeholder="Deadline" required /></div>
    <div class="field"><label>Date</label><input name="date" type="date" value="${state.selectedDate}" required /></div>
    <div class="field"><label>Priority</label><select name="priority"><option>high</option><option>medium</option><option>low</option></select></div>
    <button class="btn primary" type="submit"><i data-lucide="Plus"></i>Add</button>
  </form>`;
}

function renderDeadline(item) {
  return `<div class="list-item">
    <div class="list-title"><strong>${escapeHtml(item.title)}</strong><span class="tag ${item.priority}">${item.priority}</span></div>
    <div class="row"><span class="muted small">${formatDate(item.date)}</span><button class="icon-btn" data-delete="deadlines" data-id="${item.id}" title="Delete"><i data-lucide="Trash2"></i></button></div>
  </div>`;
}

function flashcardForm() {
  return `<form class="form-grid" data-form="flashcard">
    <div class="field"><label>Subject</label><select name="subjectId">${state.study.subjects.map((subject) => `<option value="${subject.id}">${escapeHtml(subject.name)}</option>`).join("")}</select></div>
    <div class="field"><label>Question</label><input name="q" required /></div>
    <div class="field"><label>Answer</label><input name="a" required /></div>
    <button class="btn primary" type="submit"><i data-lucide="Plus"></i>Add card</button>
  </form>`;
}

function renderFlashcards() {
  const cards = state.study.subjects.flatMap((subject) => subject.flashcards.map((card) => ({ ...card, subject: subject.name })));
  return cards.map((card) => `<div class="list-item"><span class="tag study">${escapeHtml(card.subject)}</span><strong>${escapeHtml(card.q)}</strong><p class="muted small">${escapeHtml(card.a)}</p></div>`).join("") || `<div class="empty">No flashcards yet.</div>`;
}

function renderWorkout(workout) {
  return `<div class="list-item">
    <div class="list-title"><strong>${escapeHtml(workout.exercise)}</strong><span class="tag gym">${escapeHtml(workout.split)}</span></div>
    <div class="row muted small"><span>${formatDate(workout.date)}</span><span>${workout.sets} sets</span><span>${workout.reps} reps</span><span>${workout.weight}kg</span><span>${workout.duration}m</span><span>${workout.calories} kcal</span></div>
    <button class="icon-btn" data-delete="workouts" data-id="${workout.id}" title="Delete"><i data-lucide="Trash2"></i></button>
  </div>`;
}

function renderFoodLog(item) {
  return `<div class="list-item">
    <div class="list-title"><strong>${escapeHtml(item.name)}</strong><span class="tag food">${escapeHtml(item.meal)}</span></div>
    <div class="row muted small"><span>${item.calories} kcal</span><span>${item.protein}g protein</span><span>${item.carbs}g carbs</span><span>${item.fat}g fat</span></div>
    <button class="icon-btn" data-delete="food" data-id="${item.id}" title="Delete"><i data-lucide="Trash2"></i></button>
  </div>`;
}

function renderTaskCompact(task) {
  return `<div class="list-item">
    <div class="list-title"><strong>${escapeHtml(task.title)}</strong><span class="tag ${task.priority}">${task.priority}</span></div>
    <span class="muted small">${formatDate(task.due)} · ${statusLabel(task.status)}</span>
  </div>`;
}

function renderKanbanColumn(status, label) {
  const tasks = state.work.tasks.filter((task) => task.status === status).sort((a, b) => a.due.localeCompare(b.due));
  return `<div class="kanban-column">
    <h3>${label}<span class="muted">${tasks.length}</span></h3>
    ${tasks.map(renderTask).join("") || `<div class="empty">Nothing here.</div>`}
  </div>`;
}

function renderTask(task) {
  const nextButtons = ["todo", "doing", "done"].filter((status) => status !== task.status).map((status) =>
    `<button class="btn" data-task-status="${status}" data-id="${task.id}">${statusLabel(status)}</button>`
  ).join("");
  return `<div class="task-card">
    <div class="list-title"><strong>${escapeHtml(task.title)}</strong><span class="tag ${task.priority}">${task.priority}</span></div>
    <span class="muted small">Due ${formatDate(task.due)}</span>
    ${task.details ? `<p class="muted small">${escapeHtml(task.details)}</p>` : ""}
    <div class="row">${nextButtons}<button class="icon-btn" data-delete="tasks" data-id="${task.id}" title="Delete"><i data-lucide="Trash2"></i></button></div>
  </div>`;
}

function renderHabitChecks() {
  return `<div class="list">${state.habits.map((habit) => `<button class="list-item" data-habit="${habit.id}" style="text-align:left">
    <div class="list-title"><strong>${escapeHtml(habit.name)}</strong><span class="tag ${habit.color}">${habit.done[state.selectedDate] ? "done" : "open"}</span></div>
    <span class="muted small">Streak: ${habitStreak(habit, state.selectedDate)} days</span>
  </button>`).join("") || `<div class="empty">No habits yet.</div>`}</div>`;
}

function renderHabitStreak(habit) {
  return `<div class="habit-day">
    <div class="list-title"><strong>${escapeHtml(habit.name)}</strong><span class="tag ${habit.color}">${habit.color}</span></div>
    <div class="stat-value">${habitStreak(habit, state.selectedDate)}</div>
    <span class="muted small">day streak</span>
  </div>`;
}

function renderSleepLog(log) {
  return `<div class="list-item">
    <div class="list-title"><strong>${log.hours} hours</strong><span class="tag sleep">${escapeHtml(log.mood)}</span></div>
    <div class="row muted small"><span>${formatDate(log.date)}</span><span>${log.start} to ${log.end}</span><span>Energy ${log.energy}/10</span></div>
    <button class="icon-btn" data-delete="sleep" data-id="${log.id}" title="Delete"><i data-lucide="Trash2"></i></button>
  </div>`;
}

function barChart(rows, key, goal, suffix) {
  return `<div class="chart-bars">${rows.map((row) => `<div class="bar-row">
    <span>${new Date(`${row.date}T12:00:00`).toLocaleDateString(undefined, { weekday: "short" })}</span>
    <div class="progress"><span style="width:${clamp((row[key] / goal) * 100, 0, 100)}%"></span></div>
    <span>${Number(row[key]).toFixed(key === "studyHours" || key === "sleepHours" ? 1 : 0)}${suffix}</span>
  </div>`).join("")}</div>`;
}

function settingsInput(name, label, type = "number") {
  return `<div class="field"><label>${label}</label><input name="${name}" type="${type}" value="${escapeHtml(state.profile[name])}" ${type === "number" ? "step='0.25'" : ""} required /></div>`;
}

function dayMetrics(date) {
  const sessions = byDate(state.study.sessions, date);
  const workouts = byDate(state.gym.workouts, date);
  const foods = byDate(state.food.logs, date);
  const sleep = byDate(state.sleep.logs, date);
  return {
    studyHours: sum(sessions, (s) => s.hours),
    workouts: workouts.length,
    calories: sum(foods, (f) => f.calories),
    protein: sum(foods, (f) => f.protein),
    carbs: sum(foods, (f) => f.carbs),
    fat: sum(foods, (f) => f.fat),
    water: state.food.water[date] || 0,
    sleepHours: sum(sleep, (s) => s.hours),
    doneTasks: state.work.tasks.filter((task) => task.status === "done" && task.due === date).length
  };
}

function lastNDays(count, anchorDate) {
  const anchor = new Date(`${anchorDate}T12:00:00`);
  return Array.from({ length: count }, (_, index) => {
    const day = new Date(anchor);
    day.setDate(anchor.getDate() - (count - 1 - index));
    return day.toISOString().slice(0, 10);
  });
}

function habitStreak(habit, anchorDate) {
  let streak = 0;
  let cursor = new Date(`${anchorDate}T12:00:00`);
  while (habit.done[cursor.toISOString().slice(0, 10)]) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

function computeSleepHours(start, end) {
  const [startHour, startMinute] = start.split(":").map(Number);
  const [endHour, endMinute] = end.split(":").map(Number);
  let startTotal = startHour * 60 + startMinute;
  let endTotal = endHour * 60 + endMinute;
  if (endTotal <= startTotal) endTotal += 24 * 60;
  return Math.round(((endTotal - startTotal) / 60) * 4) / 4;
}

function formatDate(date) {
  return new Date(`${date}T12:00:00`).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

function statusLabel(status) {
  return { todo: "To Do", doing: "In Progress", done: "Done" }[status] || status;
}

function capitalize(value) {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function formatBytes(bytes = 0) {
  if (!bytes) return "0 KB";
  const units = ["B", "KB", "MB", "GB"];
  const index = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  return `${(bytes / 1024 ** index).toFixed(index ? 1 : 0)} ${units[index]}`;
}

function fileIcon(type) {
  if (type.includes("pdf")) return "FileText";
  if (type.includes("sheet") || type.includes("excel") || type.includes("csv")) return "Sheet";
  if (type.includes("word") || type.includes("document")) return "FileText";
  if (type.includes("text") || type.includes("markdown")) return "NotebookText";
  return "File";
}

function weeklySummaryLine() {
  const metrics = lastNDays(7, state.selectedDate).map(dayMetrics);
  return `This week: ${sum(metrics, (m) => m.studyHours).toFixed(1)} study hours, ${sum(metrics, (m) => m.workouts)} workouts, ${sum(metrics, (m) => m.doneTasks)} tasks completed.`;
}

async function exportData() {
  const backup = { version: 2, state, attachments: attachmentCache };
  const blob = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `daily-life-tracker-${todayISO()}.json`;
  link.click();
  URL.revokeObjectURL(url);
}

function importData(event) {
  const file = event.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = async () => {
    try {
      const backup = JSON.parse(reader.result);
      state = mergeDefaults(defaultState, backup.state || backup);
      if (Array.isArray(backup.attachments)) {
        await clearAttachments();
        for (const file of backup.attachments) await saveAttachment(file);
      }
      saveState();
      render();
    } catch {
      alert("That backup file could not be imported.");
    }
  };
  reader.readAsText(file);
}

async function resetData() {
  if (!confirm("Reset all Daily Life Tracker data?")) return;
  state = structuredClone(defaultState);
  await clearAttachments();
  saveState();
  render();
}

loadAttachments().then(render);

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  });
}
