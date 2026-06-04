# Daily Life Tracker

A responsive browser app for MacBook and phone that tracks daily planning, study, gym, nutrition, work, habits, sleep, and weekly review.

## Run Locally

From this folder:

```bash
python3 -m http.server 4173
```

Then open:

```text
http://127.0.0.1:4173
```

For phone access, keep the Mac and phone on the same Wi-Fi and open the Mac's local network address with the same port.

## Sections

- Dashboard: today at a glance
- Calendar: month navigation, day selection, and timetable blocks
- Study: sessions, subjects, notes, progress, deadlines, flashcards
- Gym: split, exercises, sets, reps, weight, duration, calories
- Food: meals, calories, macros, water
- Work: Kanban board with priority and due dates
- Files: upload images, PDFs, spreadsheets, documents, screenshots, and notes by day/category
- Habits: daily ritual tracking and streaks
- Sleep: sleep, mood, energy
- Review: seven-day summary charts
- Settings: goals, export, import, reset

Tracker data is saved locally in the browser using `localStorage`. Uploaded files are saved locally using IndexedDB.
