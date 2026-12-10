# Personal AI Work Assistant

A free, professional daily task manager with **spoken scheduled reports** — built for field engineers at Skyaray / Telco, but useful for anyone who wants their work day read out loud.

No account. No server. No cost. All data stays on your own device.

## Features

### Task management
- Add, edit, delete tasks with title, description, date, deadline, priority (High / Medium / Low) and status
- Mark tasks complete / reopen them; completion date is recorded automatically
- Filter by All / Today / Pending / Completed / Overdue / High priority, plus search by title
- Sort by deadline (soonest first)
- Import tasks from CSV, export tasks to CSV
- Move a task to tomorrow (postpone) — the app remembers it was carried forward

### Three automatic daily voice reports
| Report | Default time | What it says |
|---|---|---|
| Morning Briefing | 10:00 AM | Today's tasks, first priority, client follow-ups, overdue tasks |
| Progress Review | 4:00 PM | How many tasks you completed today vs how many are still pending |
| End-of-Day Summary | 6:00 PM | Completed and pending tasks, and asks if you want to move pending tasks to tomorrow |

Every report is generated from your **real tasks in the database** — nothing is invented. Each report is spoken once per day and logged in the Report History on the page. Every report has a **Test now** button so you can hear it immediately.

### Smart deadline reminders
- Browser notification + on-page banner when a pending task's deadline is within 30 minutes
- Overdue tasks are listed separately and highlighted
- Completed tasks are never announced as pending

### Voice assistant
Tap **Talk to assistant** (or type the same commands):

- "Add a new task: call the client tomorrow at 11 AM"
- "What are my pending tasks?"
- "Which tasks have I completed?"
- "Give me today's work report"
- "Move the expense report to tomorrow"

Answers are spoken out loud and shown in the Assistant panel. Uses the free Web Speech API (browser speech recognition + speech synthesis). Works in English (en-US) and Urdu (ur-PK) — pick the language in Schedule Settings.

### Dashboard
Total / Completed / Pending / Overdue / Today's deadlines / Done-today %, and a weekly performance chart (tasks completed per day, last 7 days). All tasks live in one list below with search and filters (All / Today / Pending / Completed / Overdue / High priority) — there is no separate Today's-tasks or Overdue section.

### Professional look, dark / light theme, collapsible sections
The app has a modern navy-and-teal design with coloured dashboard stats and a gradient header. Tap the moon/sun button in the header to switch between dark and light themes — your choice is remembered on the device. Sections you don't need on the home screen can be folded away with the arrow button on their heading: Prayer times starts hidden, and Schedule settings and Data (import/export/backup) can be folded too. Folded sections stay folded when you reopen the app.

### Prayer times
Today's prayer schedule for your city (default Islamabad, Pakistan): Fajr, Sunrise, Dhuhr, Asr, Maghrib and Isha, with the next prayer highlighted and a countdown ("Next: Asr in 1h 20m"). Times come from the free Aladhan API using the University of Islamic Sciences, Karachi method. Change the city any time from the Prayer times card. **You can also set the times yourself:** tap **Edit times**, change any time, and Save — your times are stored on your device and always win over the automatic times. Tap **Use automatic times** any time to go back to the API times. Times are saved on your device, so the last saved times still show when you are offline.

### Backup and restore
- **Backup (JSON)** downloads all tasks, settings and report history
- **Restore backup** replaces the current data (asks for confirmation first)

## How scheduled reports work — and their honest limitation

The app checks the clock every 20 seconds **while it is open** (in a browser tab or as the installed PWA). When a report time is reached and that report has not already been delivered today, it speaks the report and logs the delivery.

**GitHub Pages cannot run a permanent background scheduler.** Voice reports speak only while the app is open. If the browser or device is closed at 10:00 AM, no report will speak. To get your reports:

1. Keep the app open (or install it as a PWA — see below) at report times, or
2. Press **Test now** on any report to hear it on demand.

This app never claims background voice execution. There is no hidden background mechanism.

## Install as an app (PWA)

The app is a Progressive Web App with an offline service worker:

- **Android (Chrome):** open the site → menu → "Add to Home screen" / "Install app"
- **Desktop (Chrome/Edge):** open the site → install icon in the address bar

After the first visit it works offline — all files are cached on your device.

## Deployment on GitHub Pages

This repository is plain static files (HTML + CSS + JavaScript). No build step.

1. Create a public repository named `my-assistant-` on GitHub
2. Upload all files in this folder to the repository (root level)
3. Go to **Settings → Pages** → Source: **Deploy from a branch** → Branch: `main`, Folder: `/ (root)` → Save
4. Your app will be live at `https://<your-username>.github.io/my-assistant-/`

## CSV format

Import file must have this header row (columns in this order):

```
title,description,date,deadline,priority,status
```

- `date`: `YYYY-MM-DD` (example: `2026-12-09`)
- `deadline`: `YYYY-MM-DDTHH:MM` (example: `2026-12-09T17:00`) — may be empty
- `priority`: `High`, `Medium` or `Low`
- `status`: `pending`, `in-progress` or `completed`
- Rows without a title are skipped. A `sample-tasks.csv` with 5 example tasks is included.

## Technology (zero cost)

- HTML, CSS, JavaScript — no libraries, no CDN dependencies
- IndexedDB for permanent local storage (`workAssistantDB`)
- Web Speech API for voice recognition and speech synthesis
- Service Worker + Web App Manifest for offline PWA support
- GitHub Pages for free hosting

## Privacy

Everything is stored in your browser's IndexedDB on your own device. No data is sent anywhere. No analytics, no tracking, no account.
