'use strict';
/* ============================================================
   Personal AI Work Assistant — app.js
   Plain JavaScript, no libraries, no paid APIs.
   Data lives in IndexedDB (database "workAssistantDB").
   All dashboard numbers and voice reports read from that
   database only — nothing is invented.

   Pure helper functions are at the top so they can be tested
   in Node (see the module.exports block at the bottom).
   All browser-only code is inside the `if (typeof window ...)`
   block, so requiring this file in Node is safe.
   ============================================================ */

// ---------- Pure helpers (no browser APIs) ----------

function pad(n) { return String(n).padStart(2, '0'); }

// Local date as "YYYY-MM-DD" (uses the device timezone, not UTC).
function localDateStr(d) {
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
}

function todayStr() { return localDateStr(new Date()); }

function tomorrowStr() {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return localDateStr(d);
}

function shiftDateStr(dateStr, days) {
  const d = new Date(dateStr + 'T00:00:00');
  d.setDate(d.getDate() + days);
  return localDateStr(d);
}

// Shift a "YYYY-MM-DDTHH:MM" deadline by a number of days.
function shiftDeadline(deadline, days) {
  if (!deadline) return '';
  const d = new Date(deadline);
  if (isNaN(d.getTime())) return deadline;
  d.setDate(d.getDate() + days);
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) +
    'T' + pad(d.getHours()) + ':' + pad(d.getMinutes());
}

function normalizePriority(p) {
  const s = String(p || '').trim().toLowerCase();
  if (s === 'high') return 'High';
  if (s === 'low') return 'Low';
  return 'Medium';
}

function normalizeStatus(s) {
  const v = String(s || '').trim().toLowerCase();
  if (v === 'completed' || v === 'complete' || v === 'done') return 'completed';
  if (v === 'in-progress' || v === 'in progress' || v === 'doing') return 'in-progress';
  return 'pending';
}

// True when the task is not completed and its deadline has passed.
function isOverdue(t, now) {
  if (!t || t.status === 'completed') return false;
  if (!t.deadline) return false;
  const d = new Date(t.deadline);
  return !isNaN(d.getTime()) && d < now;
}

function tasksForDate(tasks, dateStr) {
  return tasks.filter(function (t) { return t.date === dateStr; });
}
function pendingToday(tasks, dateStr) {
  return tasks.filter(function (t) { return t.date === dateStr && t.status !== 'completed'; });
}
function completedTodayList(tasks, dateStr) {
  return tasks.filter(function (t) { return t.date === dateStr && t.status === 'completed'; });
}

function priorityRank(p) {
  return p === 'High' ? 0 : (p === 'Medium' ? 1 : 2);
}

function statusLabel(s) {
  if (s === 'completed') return 'Completed';
  if (s === 'in-progress') return 'In progress';
  return 'Pending';
}

// ---------- Voice report texts (built from real tasks only) ----------

function buildMorningBriefing(tasks, dateStr) {
  const todays = tasksForDate(tasks, dateStr);
  const pending = todays.filter(function (t) { return t.status !== 'completed'; });
  if (todays.length === 0) {
    return 'Good morning! You have no tasks scheduled for today.';
  }
  // Highest priority pending task first, then earliest deadline.
  const sorted = pending.slice().sort(function (a, b) {
    const pr = priorityRank(a.priority) - priorityRank(b.priority);
    if (pr !== 0) return pr;
    const da = a.deadline ? new Date(a.deadline).getTime() : Infinity;
    const db = b.deadline ? new Date(b.deadline).getTime() : Infinity;
    return da - db;
  });
  const first = sorted[0];
  const followUps = pending.filter(function (t) {
    return /follow|client|customer/i.test((t.title || '') + ' ' + (t.description || ''));
  }).length;
  let text = 'Good morning! Today you have ' + pending.length +
    (pending.length === 1 ? ' task.' : ' tasks.');
  if (first) text += ' Your first priority is to ' + first.title + '.';
  if (followUps > 0) {
    text += ' You also have ' + followUps +
      (followUps === 1 ? ' important client follow-up.' : ' important client follow-ups.');
  }
  const overdueCount = tasks.filter(function (t) { return isOverdue(t, new Date()); }).length;
  if (overdueCount > 0) {
    text += ' You also have ' + overdueCount +
      (overdueCount === 1 ? ' overdue task.' : ' overdue tasks.');
  }
  return text;
}

function buildProgressReview(tasks, dateStr) {
  const done = completedTodayList(tasks, dateStr).length;
  const pend = pendingToday(tasks, dateStr).length;
  if (done === 0 && pend === 0) {
    return 'Good afternoon! You have no tasks scheduled for today.';
  }
  let text = 'Good afternoon! You have completed ' + done +
    (done === 1 ? ' task' : ' tasks') + ' today. ' + pend +
    (pend === 1 ? ' task is' : ' tasks are') + ' still pending.';
  if (pend > 0) text += ' Please focus on the remaining tasks.';
  else text += ' Well done, all tasks for today are complete.';
  return text;
}

function buildEndOfDaySummary(tasks, dateStr) {
  const done = completedTodayList(tasks, dateStr).length;
  const pend = pendingToday(tasks, dateStr).length;
  if (done === 0 && pend === 0) {
    return 'Your daily work summary is ready. You have no tasks scheduled for today.';
  }
  let text = 'Your daily work summary is ready. You completed ' + done +
    (done === 1 ? ' task' : ' tasks') + ' today. ' + pend +
    (pend === 1 ? ' task is' : ' tasks are') + ' still pending.';
  if (pend > 0) text += ' Would you like to move them to tomorrow?';
  else text += ' Great work, everything is done.';
  return text;
}

// ---------- Dashboard numbers (from real tasks only) ----------

function computeStats(tasks, dateStr, now) {
  const total = tasks.length;
  const completed = tasks.filter(function (t) { return t.status === 'completed'; }).length;
  const pending = total - completed;
  const overdue = tasks.filter(function (t) { return isOverdue(t, now); }).length;
  const todays = tasksForDate(tasks, dateStr);
  const todayDeadlines = tasks.filter(function (t) {
    if (t.date === dateStr) return true;
    if (!t.deadline) return false;
    return localDateStr(new Date(t.deadline)) === dateStr;
  }).length;
  const todayCompleted = todays.filter(function (t) { return t.status === 'completed'; }).length;
  const dailyPct = todays.length === 0 ? 0 : Math.round((todayCompleted / todays.length) * 100);
  return {
    total: total,
    completed: completed,
    pending: pending,
    overdue: overdue,
    todayDeadlines: todayDeadlines,
    todayTotal: todays.length,
    todayCompleted: todayCompleted,
    dailyPct: dailyPct
  };
}

// Last 7 days: how many tasks were completed on each day.
function weeklyCompleted(tasks) {
  const out = [];
  const now = new Date();
  for (let i = 6; i >= 0; i--) {
    const d = new Date(now);
    d.setDate(now.getDate() - i);
    const ds = localDateStr(d);
    const count = tasks.filter(function (t) {
      return t.status === 'completed' && t.completionDate &&
        localDateStr(new Date(t.completionDate)) === ds;
    }).length;
    out.push({
      label: d.toLocaleDateString('en-GB', { weekday: 'short' }),
      date: ds,
      count: count
    });
  }
  return out;
}

// ---------- CSV (handles quoted fields with commas inside) ----------

function parseCSVLine(line) {
  const out = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (inQuotes) {
      if (c === '"') {
        if (line[i + 1] === '"') { cur += '"'; i++; }
        else inQuotes = false;
      } else {
        cur += c;
      }
    } else {
      if (c === '"') inQuotes = true;
      else if (c === ',') { out.push(cur); cur = ''; }
      else cur += c;
    }
  }
  out.push(cur);
  return out.map(function (s) { return s.trim(); });
}

function parseCSV(text) {
  const lines = text.replace(/\r\n?/g, '\n').split('\n')
    .filter(function (l) { return l.trim() !== ''; });
  if (lines.length === 0) return [];
  const headers = parseCSVLine(lines[0]).map(function (h) { return h.trim().toLowerCase(); });
  const rows = [];
  for (let i = 1; i < lines.length; i++) {
    const vals = parseCSVLine(lines[i]);
    const obj = {};
    headers.forEach(function (h, idx) {
      obj[h] = vals[idx] !== undefined ? vals[idx] : '';
    });
    rows.push(obj);
  }
  return rows;
}

function csvEscape(v) {
  const s = String(v === undefined || v === null ? '' : v);
  if (/[",\n]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
  return s;
}

function tasksToCSV(tasks) {
  const header = 'title,description,date,deadline,priority,status';
  const lines = tasks.map(function (t) {
    return [t.title, t.description, t.date, t.deadline, t.priority, t.status]
      .map(csvEscape).join(',');
  });
  return header + '\n' + lines.join('\n');
}

// Export pure functions for the Node test (harmless in the browser).
if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    pad: pad,
    localDateStr: localDateStr,
    todayStr: todayStr,
    tomorrowStr: tomorrowStr,
    shiftDateStr: shiftDateStr,
    shiftDeadline: shiftDeadline,
    normalizePriority: normalizePriority,
    normalizeStatus: normalizeStatus,
    isOverdue: isOverdue,
    buildMorningBriefing: buildMorningBriefing,
    buildProgressReview: buildProgressReview,
    buildEndOfDaySummary: buildEndOfDaySummary,
    computeStats: computeStats,
    weeklyCompleted: weeklyCompleted,
    parseCSV: parseCSV,
    parseCSVLine: parseCSVLine,
    tasksToCSV: tasksToCSV
  };
}

// ============================================================
// Browser-only code below (IndexedDB, DOM, speech, scheduler)
// ============================================================
if (typeof window !== 'undefined') {

  // ---------- IndexedDB ----------
  const DB_NAME = 'workAssistantDB';
  const DB_VERSION = 1;
  let db = null;

  function openDB() {
    return new Promise(function (resolve, reject) {
      const req = window.indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = function () {
        const d = req.result;
        if (!d.objectStoreNames.contains('tasks')) {
          d.createObjectStore('tasks', { keyPath: 'id' });
        }
        if (!d.objectStoreNames.contains('settings')) {
          d.createObjectStore('settings', { keyPath: 'key' });
        }
        if (!d.objectStoreNames.contains('reportLog')) {
          d.createObjectStore('reportLog', { keyPath: 'id' });
        }
      };
      req.onsuccess = function () { db = req.result; resolve(); };
      req.onerror = function () { reject(req.error); };
    });
  }

  function dbAll(store) {
    return new Promise(function (resolve, reject) {
      const req = db.transaction(store, 'readonly').objectStore(store).getAll();
      req.onsuccess = function () { resolve(req.result || []); };
      req.onerror = function () { reject(req.error); };
    });
  }

  function dbPut(store, value) {
    return new Promise(function (resolve, reject) {
      const req = db.transaction(store, 'readwrite').objectStore(store).put(value);
      req.onsuccess = function () { resolve(); };
      req.onerror = function () { reject(req.error); };
    });
  }

  function dbDelete(store, key) {
    return new Promise(function (resolve, reject) {
      const req = db.transaction(store, 'readwrite').objectStore(store).delete(key);
      req.onsuccess = function () { resolve(); };
      req.onerror = function () { reject(req.error); };
    });
  }

  function dbClear(store) {
    return new Promise(function (resolve, reject) {
      const req = db.transaction(store, 'readwrite').objectStore(store).clear();
      req.onsuccess = function () { resolve(); };
      req.onerror = function () { reject(req.error); };
    });
  }

  // ---------- Settings ----------
  const DEFAULT_SETTINGS = {
    morningTime: '10:00',
    afternoonTime: '16:00',
    eveningTime: '18:00',
    morningEnabled: true,
    afternoonEnabled: true,
    eveningEnabled: true,
    language: 'en-US',
    volume: 80,
    prayerVoiceEnabled: true,
    prayerCity: 'Islamabad',
    prayerManual: null
  };
  let settings = Object.assign({}, DEFAULT_SETTINGS);

  function loadSettings() {
    return dbAll('settings').then(function (rows) {
      rows.forEach(function (r) { settings[r.key] = r.value; });
    });
  }

  function saveSettings() {
    const keys = Object.keys(settings);
    return Promise.all(keys.map(function (k) {
      return dbPut('settings', { key: k, value: settings[k] });
    }));
  }

  // ---------- State ----------
  let allTasks = [];
  let currentFilter = 'all';
  let searchQuery = '';
  const notifiedDeadlines = new Set(); // task ids already reminded about
  const spokenDueSoon = new Set(); // task ids already announced by voice as due soon
  const spokenOverdue = new Set(); // task ids already announced by voice as overdue

  function uid() {
    return 't' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }

  function $(id) { return document.getElementById(id); }

  function esc(s) {
    return String(s === undefined || s === null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function fmtDeadline(dl) {
    if (!dl) return 'No deadline';
    const d = new Date(dl);
    if (isNaN(d.getTime())) return esc(dl);
    return d.toLocaleString('en-GB', {
      day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit'
    });
  }

  function fmtDate(ds) {
    if (!ds) return '';
    const d = new Date(ds + 'T00:00:00');
    if (isNaN(d.getTime())) return ds;
    return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  }

  // ---------- Speech ----------
  function speak(text) {
    if (!('speechSynthesis' in window)) {
      showAssistant(text + ' (Speech is not supported in this browser, so I can only show the text.)');
      return;
    }
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = settings.language || 'en-US';
    u.volume = Math.max(0, Math.min(100, settings.volume || 80)) / 100;
    u.rate = 1;
    const voices = window.speechSynthesis.getVoices();
    const langPrefix = u.lang.slice(0, 2).toLowerCase();
    const match = voices.find(function (v) {
      return v.lang && v.lang.toLowerCase().indexOf(langPrefix) === 0;
    });
    if (match) u.voice = match;
    window.speechSynthesis.speak(u);
  }

  function showAssistant(text) {
    $('assistantReply').textContent = text;
  }

  // ---------- Reports ----------
  function reportText(name, dateStr) {
    if (name === 'morning') return buildMorningBriefing(allTasks, dateStr);
    if (name === 'afternoon') return buildProgressReview(allTasks, dateStr);
    return buildEndOfDaySummary(allTasks, dateStr);
  }

  function reportTitle(name) {
    if (name === 'morning') return 'Morning Briefing';
    if (name === 'afternoon') return 'Progress Review';
    return 'End-of-Day Summary';
  }

  // Speak a report and log it, but only once per day per report.
  function deliverReport(name) {
    const date = todayStr();
    return dbAll('reportLog').then(function (log) {
      const already = log.some(function (r) { return r.date === date && r.report === name; });
      if (already) return false;
      const text = reportText(name, date);
      const pend = pendingToday(allTasks, date).length;
      speak(text);
      return dbPut('reportLog', {
        id: 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
        date: date,
        report: name,
        time: new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }),
        text: text,
        pending: pend
      }).then(function () {
        renderReportHistory();
        return true;
      });
    });
  }

  // "Test now": speak immediately without logging, so the real
  // scheduled report can still fire later today.
  function testReport(name) {
    const text = reportText(name, todayStr());
    speak(text);
    showAssistant(reportTitle(name) + ' (test): ' + text);
  }

  // Scheduler: runs every 20 seconds while the app is open.
  // A report speaks only inside a 10-minute window after its set
  // time, so opening the app hours later does not speak old reports.
  function scheduleCheck() {
    const now = new Date();
    const defs = [
      { name: 'morning', time: settings.morningTime, enabled: settings.morningEnabled },
      { name: 'afternoon', time: settings.afternoonTime, enabled: settings.afternoonEnabled },
      { name: 'evening', time: settings.eveningTime, enabled: settings.eveningEnabled }
    ];
    defs.forEach(function (d) {
      if (!d.enabled || !d.time) return;
      const parts = d.time.split(':');
      const t = new Date(now);
      t.setHours(parseInt(parts[0], 10), parseInt(parts[1], 10), 0, 0);
      const diffMin = (now - t) / 60000;
      if (diffMin >= 0 && diffMin < 10) deliverReport(d.name);
    });
  }

  // ---------- Deadline reminders ----------
  function deadlineCheck() {
    const now = new Date();
    const dueSoon = allTasks.filter(function (t) {
      if (t.status === 'completed' || !t.deadline) return false;
      const diff = new Date(t.deadline) - now;
      return diff > 0 && diff <= 30 * 60000;
    });
    const overdue = allTasks.filter(function (t) { return isOverdue(t, now); });
    const banner = $('reminderBanner');
    const lines = [];
    dueSoon.forEach(function (t) {
      if (!notifiedDeadlines.has(t.id)) {
        notifiedDeadlines.add(t.id);
        if ('Notification' in window && Notification.permission === 'granted') {
          try {
            new Notification('Deadline soon: ' + t.title, {
              body: 'Due at ' + fmtDeadline(t.deadline)
            });
          } catch (e) { /* notifications blocked, banner still shows */ }
        }
      }
      lines.push('Deadline in 30 minutes: <strong>' + esc(t.title) + '</strong> — due ' + esc(fmtDeadline(t.deadline)));
    });
    overdue.forEach(function (t) {
      lines.push('Overdue: <strong>' + esc(t.title) + '</strong> — was due ' + esc(fmtDeadline(t.deadline)));
    });
    // Voice reminders: announce each task once when it enters the
    // 30-minute window, and once when it becomes overdue. Combined
    // into a single utterance because speak() cancels prior speech.
    const newDueSoon = dueSoon.filter(function (t) { return !spokenDueSoon.has(t.id); });
    const newOverdue = overdue.filter(function (t) { return !spokenOverdue.has(t.id); });
    newDueSoon.forEach(function (t) { spokenDueSoon.add(t.id); });
    newOverdue.forEach(function (t) { spokenOverdue.add(t.id); });
    if (newDueSoon.length + newOverdue.length > 0) {
      let msg;
      if (newDueSoon.length + newOverdue.length > 4) {
        const bits = [];
        if (newDueSoon.length > 0) bits.push(newDueSoon.length + (newDueSoon.length === 1 ? ' task' : ' tasks') + ' due soon');
        if (newOverdue.length > 0) bits.push(newOverdue.length + (newOverdue.length === 1 ? ' task' : ' tasks') + ' overdue');
        msg = 'Reminder. You have ' + bits.join(' and ') + '.';
      } else {
        const parts = [];
        newDueSoon.forEach(function (t) {
          const mins = Math.max(1, Math.round((new Date(t.deadline) - now) / 60000));
          parts.push('Reminder. ' + t.title + ' is due in ' + mins + (mins === 1 ? ' minute.' : ' minutes.'));
        });
        newOverdue.forEach(function (t) {
          parts.push('Overdue. ' + t.title + ' was due ' + fmtDeadline(t.deadline) + '.');
        });
        msg = parts.join(' ');
      }
      speak(msg);
    }
    if (lines.length > 0) {
      banner.innerHTML = lines.join('<br>');
      banner.classList.remove('hidden');
    } else {
      banner.classList.add('hidden');
      banner.innerHTML = '';
    }
  }

  // ---------- Rendering ----------
  function taskItemHTML(t) {
    const overdue = isOverdue(t, new Date());
    const done = t.status === 'completed';
    const meta = [];
    meta.push('Date: ' + fmtDate(t.date));
    meta.push('Deadline: ' + fmtDeadline(t.deadline));
    if (done && t.completionDate) {
      meta.push('Completed: ' + new Date(t.completionDate).toLocaleString('en-GB', {
        day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit'
      }));
    }
    if (t.postponedFrom) {
      meta.push('Moved from ' + fmtDate(t.postponedFrom) +
        (t.postponedCount ? ' (' + t.postponedCount + (t.postponedCount === 1 ? ' time' : ' times') + ')' : ''));
    }
    let actions = '';
    if (!done) {
      actions += '<button class="btn" data-action="complete" data-id="' + t.id + '">Done</button>';
      actions += '<button class="btn" data-action="postpone" data-id="' + t.id + '">Move to tomorrow</button>';
    } else {
      actions += '<button class="btn" data-action="reopen" data-id="' + t.id + '">Reopen</button>';
    }
    actions += '<button class="btn" data-action="edit" data-id="' + t.id + '">Edit</button>';
    actions += '<button class="btn btn-danger" data-action="delete" data-id="' + t.id + '">Delete</button>';
    return '<li class="task-item priority-' + t.priority + (done ? ' completed' : '') + '">' +
      '<div><span class="task-title"><strong>' + esc(t.title) + '</strong></span>' +
      '<span class="chip chip-' + t.priority + '">' + t.priority + '</span>' +
      '<span class="badge">' + statusLabel(t.status) + '</span>' +
      (overdue ? '<span class="badge badge-overdue">Overdue</span>' : '') + '</div>' +
      (t.description ? '<p class="task-desc">' + esc(t.description) + '</p>' : '') +
      '<p class="task-meta">' + meta.join(' &middot; ') + '</p>' +
      '<div class="task-actions">' + actions + '</div></li>';
  }

  function renderStats() {
    const s = computeStats(allTasks, todayStr(), new Date());
    $('statTotal').textContent = s.total;
    $('statCompleted').textContent = s.completed;
    $('statPending').textContent = s.pending;
    $('statOverdue').textContent = s.overdue;
    $('statToday').textContent = s.todayDeadlines;
    $('statPct').textContent = s.dailyPct + '%';
  }

  function renderChart() {
    const week = weeklyCompleted(allTasks);
    const max = Math.max.apply(null, week.map(function (w) { return w.count; }).concat([1]));
    $('weekChart').innerHTML = week.map(function (w) {
      const h = w.count === 0 ? 4 : Math.round((w.count / max) * 100);
      return '<div class="chart-bar-wrap">' +
        '<span class="chart-count">' + w.count + '</span>' +
        '<div class="chart-bar" style="height:' + h + '%"></div>' +
        '<span class="chart-label">' + w.label + '</span></div>';
    }).join('');
    const total = week.reduce(function (a, w) { return a + w.count; }, 0);
    $('weekChartNote').textContent = 'Completed ' + total +
      (total === 1 ? ' task' : ' tasks') + ' in the last 7 days.';
  }

  function filteredTasks() {
    const now = new Date();
    const q = searchQuery.trim().toLowerCase();
    let list = allTasks.filter(function (t) {
      if (q && t.title.toLowerCase().indexOf(q) === -1) return false;
      if (currentFilter === 'today') return t.date === todayStr();
      if (currentFilter === 'pending') return t.status !== 'completed';
      if (currentFilter === 'completed') return t.status === 'completed';
      if (currentFilter === 'overdue') return isOverdue(t, now);
      if (currentFilter === 'high') return t.priority === 'High';
      return true;
    });
    // Soonest deadline first; tasks without a deadline go last.
    list.sort(function (a, b) {
      const da = a.deadline ? new Date(a.deadline).getTime() : Infinity;
      const db = b.deadline ? new Date(b.deadline).getTime() : Infinity;
      if (da !== db) return da - db;
      return priorityRank(a.priority) - priorityRank(b.priority);
    });
    return list;
  }

  function renderTaskList() {
    const list = filteredTasks();
    $('taskList').innerHTML = list.map(taskItemHTML).join('');
    $('emptyListNote').style.display = list.length === 0 ? 'block' : 'none';
  }

  function renderReportHistory() {
    return dbAll('reportLog').then(function (log) {
      const today = todayStr();
      const todays = log.filter(function (r) { return r.date === today; })
        .sort(function (a, b) { return (b.time || '').localeCompare(a.time || ''); });
      $('noReportsNote').style.display = todays.length === 0 ? 'block' : 'none';
      $('reportHistory').innerHTML = todays.map(function (r) {
        let btn = '';
        if (r.report === 'evening' && r.pending > 0) {
          btn = '<button class="btn btn-secondary" data-move-tomorrow="1">Move pending to tomorrow</button>';
        }
        return '<li><strong>' + esc(reportTitle(r.report)) + '</strong> &mdash; ' +
          esc(r.time) + ' &middot; ' + esc(r.date) + '<br>' + esc(r.text) + '<br>' + btn + '</li>';
      }).join('');
      // "Delivered today" marks on the report rows.
      ['morning', 'afternoon', 'evening'].forEach(function (name) {
        const el = $(name === 'morning' ? 'deliveredMorning' : name === 'afternoon' ? 'deliveredAfternoon' : 'deliveredEvening');
        const done = todays.some(function (r) { return r.report === name; });
        el.textContent = done ? '(delivered today)' : '';
      });
      $('morningTimeLabel').textContent = settings.morningTime;
      $('afternoonTimeLabel').textContent = settings.afternoonTime;
      $('eveningTimeLabel').textContent = settings.eveningTime;
    });
  }

  // ---------- Prayer times ----------
  // Times come from the free Aladhan API (no key needed), Karachi method
  // (University of Islamic Sciences), which is the standard method for Pakistan.
  // Times are cached on the device so the last saved times still show offline.
  const PRAYER_ORDER = ['Fajr', 'Sunrise', 'Dhuhr', 'Asr', 'Maghrib', 'Isha'];
  // Starting values for the edit form: Islamabad, 9 Dec 2026 (verified from the API).
  // The user can change them; they are only a starting point.
  const PRAYER_DEFAULTS = { Fajr: '05:32', Sunrise: '07:00', Dhuhr: '12:00', Asr: '14:41', Maghrib: '16:59', Isha: '18:28' };
  let prayerData = null; // { date, hijri, city, timings, cached, manual }

  function to12Hour(hhmm) {
    const parts = String(hhmm || '').split(':');
    let h = parseInt(parts[0], 10) || 0;
    const m = parts[1] || '00';
    const ap = h >= 12 ? 'PM' : 'AM';
    h = h % 12;
    if (h === 0) h = 12;
    return h + ':' + m + ' ' + ap;
  }

  function prayerTimeToDate(hhmm) {
    const parts = String(hhmm || '').split(':');
    const d = new Date();
    d.setHours(parseInt(parts[0], 10) || 0, parseInt(parts[1], 10) || 0, 0, 0);
    return d;
  }

  function renderPrayerTimes() {
    if (!prayerData) return;
    $('prayerDate').textContent = prayerData.date + (prayerData.hijri ? ' · ' + prayerData.hijri + ' Hijri' : '');
    $('prayerCityLabel').textContent = prayerData.city + ', Pakistan';
    const now = new Date();
    let nextName = null, nextDate = null;
    $('prayerList').innerHTML = PRAYER_ORDER.map(function (name) {
      const t = prayerData.timings[name];
      const d = prayerTimeToDate(t);
      let isNext = false;
      if (name !== 'Sunrise' && d > now && !nextName) { nextName = name; nextDate = d; isNext = true; }
      return '<li class="' + (isNext ? 'next' : '') + '"><span>' + esc(name) +
        (isNext ? ' (next)' : '') + '</span><span>' + esc(to12Hour(t)) + '</span></li>';
    }).join('');
    if (nextName) {
      const mins = Math.max(0, Math.round((nextDate - now) / 60000));
      const h = Math.floor(mins / 60), m = mins % 60;
      $('nextPrayer').textContent = 'Next: ' + nextName + ' in ' + (h > 0 ? h + 'h ' : '') + m + 'm';
    } else {
      $('nextPrayer').textContent = 'All of today\u2019s prayers have passed. Tomorrow\u2019s Fajr is first.';
    }
    $('prayerStatus').textContent = prayerData.cached ?
      'Showing saved times (offline). Times will refresh when you are back online.' : 'Times updated just now.';
    $('prayerManualNote').textContent = prayerData.manual ?
      'Times set by you. Tap "Edit times" to change them.' : '';
    $('prayerAutoBtn').classList.toggle('hidden', !prayerData.manual);
  }

  const announcedPrayers = new Set(); // "2026-12-11:Maghrib:before" / ":at"

  // Voice prayer reminders: speak 10 minutes before each prayer and
  // again at the prayer time. Checked every 20 seconds while the app
  // is open; each announcement fires once per day. Sunrise is not a
  // prayer, so it is not announced. Uses the same times shown in the
  // prayer card, including times set by the user.
  function prayerVoiceCheck() {
    if (settings.prayerVoiceEnabled === false) return;
    if (!prayerData || !prayerData.timings) return;
    const now = new Date();
    const date = todayStr();
    ['Fajr', 'Dhuhr', 'Asr', 'Maghrib', 'Isha'].forEach(function (name) {
      const t = prayerData.timings[name];
      if (!t) return;
      const d = prayerTimeToDate(t);
      const diffMin = (d - now) / 60000;
      const beforeKey = date + ':' + name + ':before';
      const atKey = date + ':' + name + ':at';
      if (diffMin <= 10 && diffMin > 0 && !announcedPrayers.has(beforeKey)) {
        announcedPrayers.add(beforeKey);
        const mins = Math.max(1, Math.round(diffMin));
        speak('Reminder. ' + name + ' prayer is in ' + mins + (mins === 1 ? ' minute.' : ' minutes.'));
      } else if (diffMin <= 0 && diffMin > -3 && !announcedPrayers.has(atKey)) {
        announcedPrayers.add(atKey);
        announcedPrayers.add(beforeKey); // no late "before" announcement
        speak('It is time for the ' + name + ' prayer.');
      }
    });
  }

  function loadPrayerTimes() {
    const city = settings.prayerCity || 'Islamabad';
    $('prayerCityLabel').textContent = city + ', Pakistan';
    $('prayerCityInput').value = city;
    // Manual times set by the user always win over the automatic API times.
    if (settings.prayerManual) {
      prayerData = {
        date: new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }),
        hijri: '',
        city: city,
        timings: settings.prayerManual,
        cached: false,
        manual: true
      };
      renderPrayerTimes();
      return Promise.resolve();
    }
    const url = 'https://api.aladhan.com/v1/timingsByCity?city=' +
      encodeURIComponent(city) + '&country=Pakistan&method=1';
    // 15-second limit: a hung request must never leave the card on "Loading" for ever.
    const timeout = new Promise(function (_, reject) {
      setTimeout(function () { reject(new Error('Prayer API timeout')); }, 15000);
    });
    return Promise.race([fetch(url, { cache: 'no-store' }), timeout]).then(function (res) {
      if (!res.ok) throw new Error('Prayer API error ' + res.status);
      return res.json();
    }).then(function (data) {
      if (!data || !data.data || !data.data.timings) throw new Error('Bad prayer data');
      prayerData = {
        date: data.data.date.readable,
        hijri: data.data.date.hijri.date,
        city: city,
        timings: data.data.timings,
        cached: false
      };
      return dbPut('settings', { key: 'prayerCache', value: prayerData }).then(function () {
        renderPrayerTimes();
      });
    }).catch(function () {
      // Offline or API failed: fall back to the saved times, if any.
      return dbAll('settings').then(function (rows) {
        const row = rows.find(function (r) { return r.key === 'prayerCache'; });
        if (row && row.value) {
          prayerData = row.value;
          prayerData.cached = true;
          renderPrayerTimes();
        } else {
          $('prayerDate').textContent = 'Prayer times could not be loaded. Check your internet and press Refresh times.';
        }
      });
    });
  }

  function bindPrayerUI() {
    $('prayerCityBtn').addEventListener('click', function () {
      const city = $('prayerCityInput').value.trim();
      if (!city) return;
      settings.prayerCity = city;
      saveSettings().then(function () { loadPrayerTimes(); });
    });
    $('prayerRefreshBtn').addEventListener('click', function () { loadPrayerTimes(); });
    $('prayerEditBtn').addEventListener('click', function () {
      const t = (prayerData && prayerData.timings) || PRAYER_DEFAULTS;
      $('prayerEditFajr').value = t.Fajr || '';
      $('prayerEditSunrise').value = t.Sunrise || '';
      $('prayerEditDhuhr').value = t.Dhuhr || '';
      $('prayerEditAsr').value = t.Asr || '';
      $('prayerEditMaghrib').value = t.Maghrib || '';
      $('prayerEditIsha').value = t.Isha || '';
      $('prayerEditForm').classList.remove('hidden');
    });
    $('prayerEditCancel').addEventListener('click', function () {
      $('prayerEditForm').classList.add('hidden');
    });
    $('prayerEditSave').addEventListener('click', function () {
      const manual = {
        Fajr: $('prayerEditFajr').value,
        Sunrise: $('prayerEditSunrise').value,
        Dhuhr: $('prayerEditDhuhr').value,
        Asr: $('prayerEditAsr').value,
        Maghrib: $('prayerEditMaghrib').value,
        Isha: $('prayerEditIsha').value
      };
      const missing = PRAYER_ORDER.filter(function (n) { return !manual[n]; });
      if (missing.length) {
        $('prayerStatus').textContent = 'Please set a time for: ' + missing.join(', ') + '.';
        return;
      }
      settings.prayerManual = manual;
      saveSettings().then(function () {
        $('prayerEditForm').classList.add('hidden');
        loadPrayerTimes();
      });
    });
    $('prayerAutoBtn').addEventListener('click', function () {
      settings.prayerManual = null;
      saveSettings().then(function () { loadPrayerTimes(); });
    });
  }

  function renderAll() {
    renderStats();
    renderPrayerTimes();
    renderChart();
    renderTaskList();
    renderReportHistory();
  }

  function refresh() {
    return dbAll('tasks').then(function (tasks) {
      allTasks = tasks;
      renderAll();
    });
  }

  // ---------- Task actions ----------
  function moveTaskToTomorrow(task) {
    const from = task.date;
    task.postponedFrom = from;
    task.postponedCount = (task.postponedCount || 0) + 1;
    task.date = shiftDateStr(from, 1);
    if (task.deadline) task.deadline = shiftDeadline(task.deadline, 1);
    return dbPut('tasks', task).then(refresh);
  }

  function movePendingToTomorrow() {
    const date = todayStr();
    const list = pendingToday(allTasks, date);
    if (list.length === 0) {
      const msg = 'No pending tasks to move.';
      speak(msg);
      showAssistant(msg);
      return Promise.resolve();
    }
    const jobs = list.map(function (t) {
      t.postponedFrom = date;
      t.postponedCount = (t.postponedCount || 0) + 1;
      t.date = tomorrowStr();
      if (t.deadline) t.deadline = shiftDeadline(t.deadline, 1);
      return dbPut('tasks', t);
    });
    return Promise.all(jobs).then(function () {
      return refresh().then(function () {
        const msg = 'Moved ' + list.length +
          (list.length === 1 ? ' pending task' : ' pending tasks') + ' to tomorrow.';
        speak(msg);
        showAssistant(msg);
      });
    });
  }

  function handleTaskAction(action, id) {
    const task = allTasks.find(function (t) { return t.id === id; });
    if (!task) return;
    if (action === 'complete') {
      task.status = 'completed';
      task.completionDate = new Date().toISOString();
      dbPut('tasks', task).then(refresh);
    } else if (action === 'reopen') {
      task.status = 'pending';
      task.completionDate = '';
      dbPut('tasks', task).then(refresh);
    } else if (action === 'postpone') {
      moveTaskToTomorrow(task).then(function () {
        showAssistant('Moved "' + task.title + '" to tomorrow.');
      });
    } else if (action === 'delete') {
      if (window.confirm('Delete this task: "' + task.title + '"?')) {
        dbDelete('tasks', id).then(refresh);
      }
    } else if (action === 'edit') {
      $('taskId').value = task.id;
      $('taskTitle').value = task.title;
      $('taskDesc').value = task.description || '';
      $('taskDate').value = task.date;
      $('taskDeadline').value = task.deadline || '';
      $('taskPriority').value = task.priority;
      $('taskStatus').value = task.status;
      $('formTitle').textContent = 'Edit task';
      $('taskTitle').focus();
      window.scrollTo({ top: $('taskForm').offsetTop - 10, behavior: 'smooth' });
    }
  }

  function resetForm() {
    $('taskForm').reset();
    $('taskId').value = '';
    $('taskDate').value = todayStr();
    $('taskPriority').value = 'Medium';
    $('taskStatus').value = 'pending';
    $('formTitle').textContent = 'Add a task';
  }

  // ---------- CSV import / export, backup / restore ----------
  function downloadFile(name, content, type) {
    const blob = new Blob([content], { type: type });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  function validDateStr(s) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s || '')) return false;
    return !isNaN(new Date(s + 'T00:00:00').getTime());
  }

  function importCSVFile(file) {
    file.text().then(function (text) {
      const rows = parseCSV(text);
      let imported = 0;
      let skipped = 0;
      const jobs = [];
      rows.forEach(function (r) {
        if (!r.title) { skipped++; return; }
        const status = normalizeStatus(r.status);
        const task = {
          id: uid(),
          title: r.title,
          description: r.description || '',
          date: validDateStr(r.date) ? r.date : todayStr(),
          deadline: r.deadline || '',
          priority: normalizePriority(r.priority),
          status: status,
          completionDate: status === 'completed' ? new Date().toISOString() : '',
          createdAt: new Date().toISOString(),
          postponedFrom: '',
          postponedCount: 0
        };
        jobs.push(dbPut('tasks', task));
        imported++;
      });
      return Promise.all(jobs).then(function () {
        $('dataMsg').textContent = 'Imported ' + imported + ' tasks, skipped ' + skipped + ' rows without a title.';
        return refresh();
      });
    }).catch(function (e) {
      $('dataMsg').textContent = 'Could not read the CSV file: ' + e.message;
    });
  }

  function restoreBackupFile(file) {
    file.text().then(function (text) {
      let data;
      try {
        data = JSON.parse(text);
      } catch (e) {
        $('dataMsg').textContent = 'That file is not a valid backup (bad JSON).';
        return;
      }
      if (!data || !Array.isArray(data.tasks)) {
        $('dataMsg').textContent = 'That file is not a valid backup (no tasks found).';
        return;
      }
      if (!window.confirm('Restore this backup? It will replace all current tasks and settings.')) return;
      dbClear('tasks').then(function () {
        return Promise.all(data.tasks.map(function (t) { return dbPut('tasks', t); }));
      }).then(function () {
        if (data.settings) {
          Object.keys(data.settings).forEach(function (k) { settings[k] = data.settings[k]; });
          return saveSettings();
        }
        return null;
      }).then(function () {
        bindSettingsUI();
        $('dataMsg').textContent = 'Backup restored: ' + data.tasks.length + ' tasks.';
        return refresh();
      });
    }).catch(function (e) {
      $('dataMsg').textContent = 'Could not read the backup file: ' + e.message;
    });
  }

  // ---------- Voice assistant ----------
  function handleVoiceCommand(rawText) {
    const text = (rawText || '').trim();
    if (!text) return;
    const low = text.toLowerCase();

    // "Add a new task: ..." — prefill the form, parse "tomorrow at 11 AM" if present.
    if ((low.indexOf('add') !== -1 && low.indexOf('task') !== -1) || low.indexOf('new task') === 0) {
      let title = text.replace(/^(add a new task|add new task|add task|add a task|new task)\s*:?\s*/i, '').trim();
      let dateVal = todayStr();
      let deadlineVal = '';
      const isTomorrow = /\btomorrow\b/.test(low);
      const timeMatch = low.match(/(\d{1,2})(?::(\d{2}))?\s*(am|pm)/);
      if (isTomorrow) dateVal = tomorrowStr();
      if (timeMatch) {
        let hh = parseInt(timeMatch[1], 10);
        const mm = timeMatch[2] ? parseInt(timeMatch[2], 10) : 0;
        if (timeMatch[3] === 'pm' && hh < 12) hh += 12;
        if (timeMatch[3] === 'am' && hh === 12) hh = 0;
        deadlineVal = dateVal + 'T' + pad(hh) + ':' + pad(mm);
        title = title.replace(/tomorrow\s+at\s+\d{1,2}(:\d{2})?\s*(am|pm).*/i, '')
                     .replace(/\bat\s+\d{1,2}(:\d{2})?\s*(am|pm).*/i, '')
                     .replace(/\btomorrow\b/i, '').trim();
      } else if (isTomorrow) {
        title = title.replace(/\btomorrow\b/i, '').trim();
      }
      resetForm();
      $('taskTitle').value = title;
      $('taskDate').value = dateVal;
      if (deadlineVal) $('taskDeadline').value = deadlineVal;
      $('taskTitle').focus();
      const reply = title
        ? 'I opened the form with "' + title + '". Please check the date and press Save task.'
        : 'I opened the form. Please type the task title and press Save task.';
      speak(reply);
      showAssistant(reply);
      return;
    }

    // "What are my pending tasks?"
    if (low.indexOf('pending') !== -1) {
      const list = allTasks.filter(function (t) { return t.status !== 'completed'; });
      let reply;
      if (list.length === 0) {
        reply = 'You have no pending tasks. Well done.';
      } else {
        reply = 'You have ' + list.length + (list.length === 1 ? ' pending task: ' : ' pending tasks: ') +
          list.slice(0, 8).map(function (t) { return t.title; }).join(', ') + '.';
        if (list.length > 8) reply += ' And ' + (list.length - 8) + ' more.';
      }
      speak(reply);
      showAssistant(reply);
      return;
    }

    // "Which tasks have I completed?"
    if (low.indexOf('completed') !== -1 || low.indexOf('complete') !== -1) {
      const list = allTasks.filter(function (t) { return t.status === 'completed'; });
      let reply;
      if (list.length === 0) {
        reply = 'You have not completed any tasks yet.';
      } else {
        reply = 'You have completed ' + list.length + (list.length === 1 ? ' task: ' : ' tasks: ') +
          list.slice(0, 8).map(function (t) { return t.title; }).join(', ') + '.';
        if (list.length > 8) reply += ' And ' + (list.length - 8) + ' more.';
      }
      speak(reply);
      showAssistant(reply);
      return;
    }

    // "Give me today's work report"
    if (low.indexOf('report') !== -1 || low.indexOf('today') !== -1) {
      const reply = buildMorningBriefing(allTasks, todayStr());
      speak(reply);
      showAssistant(reply);
      return;
    }

    // "Move this task to tomorrow" / "Move <title> to tomorrow"
    if (low.indexOf('move') !== -1 && low.indexOf('tomorrow') !== -1) {
      let q = low.replace(/move/g, '').replace(/to tomorrow/g, '')
                 .replace(/this task/g, '').replace(/the task/g, '').trim();
      let candidates = pendingToday(allTasks, todayStr());
      if (q) {
        const words = q.split(/\s+/).filter(function (w) { return w.length > 2; });
        candidates = candidates.filter(function (t) {
          const lt = t.title.toLowerCase();
          return words.length > 0 && words.every(function (w) { return lt.indexOf(w) !== -1; });
        });
      }
      if (candidates.length === 1) {
        moveTaskToTomorrow(candidates[0]).then(function () {
          const reply = 'Moved "' + candidates[0].title + '" to tomorrow.';
          speak(reply);
          showAssistant(reply);
        });
      } else if (candidates.length > 1) {
        const reply = 'I found more than one matching task. Please choose one in the list.';
        speak(reply);
        showAssistant(reply);
      } else {
        const reply = 'I could not find a pending task with that name for today.';
        speak(reply);
        showAssistant(reply);
      }
      return;
    }

    const reply = 'Sorry, I did not understand. Try: "What are my pending tasks?" or "Give me today\'s work report".';
    speak(reply);
    showAssistant(reply);
  }

  // ---------- Settings UI ----------
  function bindSettingsUI() {
    $('setMorning').value = settings.morningTime;
    $('setAfternoon').value = settings.afternoonTime;
    $('setEvening').value = settings.eveningTime;
    $('toggleMorning').checked = !!settings.morningEnabled;
    $('toggleAfternoon').checked = !!settings.afternoonEnabled;
    $('toggleEvening').checked = !!settings.eveningEnabled;
    $('togglePrayerVoice').checked = settings.prayerVoiceEnabled !== false;
    $('setLang').value = settings.language;
    $('setVolume').value = settings.volume;
    $('volumeValue').textContent = settings.volume + '%';
  }

  function saveSettingsFromUI() {
    settings.morningTime = $('setMorning').value || '10:00';
    settings.afternoonTime = $('setAfternoon').value || '16:00';
    settings.eveningTime = $('setEvening').value || '18:00';
    settings.morningEnabled = $('toggleMorning').checked;
    settings.afternoonEnabled = $('toggleAfternoon').checked;
    settings.eveningEnabled = $('toggleEvening').checked;
    settings.prayerVoiceEnabled = $('togglePrayerVoice').checked;
    settings.language = $('setLang').value;
    settings.volume = parseInt($('setVolume').value, 10) || 0;
    $('volumeValue').textContent = settings.volume + '%';
    saveSettings().then(function () {
      $('settingsSaved').textContent = 'Settings saved.';
      renderReportHistory();
    });
  }

  // ---------- Theme (dark / light) ----------
  function initTheme() {
    const btn = $('themeBtn');
    function apply() {
      const dark = document.documentElement.getAttribute('data-theme') === 'dark';
      btn.setAttribute('aria-pressed', dark ? 'true' : 'false');
      btn.querySelector('.icon-sun').classList.toggle('hidden', !dark);
      btn.querySelector('.icon-moon').classList.toggle('hidden', dark);
    }
    btn.addEventListener('click', function () {
      const dark = document.documentElement.getAttribute('data-theme') !== 'dark';
      document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
      try { localStorage.setItem('wa-theme', dark ? 'dark' : 'light'); } catch (e) { /* theme just won't be remembered */ }
      apply();
    });
    apply();
  }

  // ---------- Collapsible cards (prayer, schedule, data) ----------
  function initCollapsible() {
    const cards = document.querySelectorAll('[data-collapsible]');
    cards.forEach(function (card) {
      const btn = card.querySelector('.collapse-btn');
      if (!btn) return;
      const key = 'wa-collapsed-' + card.id;
      let saved = null;
      try { saved = localStorage.getItem(key); } catch (e) {}
      if (saved !== null) card.classList.toggle('collapsed', saved === '1');
      btn.setAttribute('aria-expanded', card.classList.contains('collapsed') ? 'false' : 'true');
      btn.addEventListener('click', function () {
        const collapsed = card.classList.toggle('collapsed');
        btn.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
        try { localStorage.setItem(key, collapsed ? '1' : '0'); } catch (e) {}
      });
    });
  }

  // ---------- Events ----------
  function bindEvents() {
    $('taskForm').addEventListener('submit', function (e) {
      e.preventDefault();
      const id = $('taskId').value;
      const status = $('taskStatus').value;
      const existing = id ? allTasks.find(function (t) { return t.id === id; }) : null;
      const task = {
        id: id || uid(),
        title: $('taskTitle').value.trim(),
        description: $('taskDesc').value.trim(),
        date: $('taskDate').value || todayStr(),
        deadline: $('taskDeadline').value || '',
        priority: $('taskPriority').value,
        status: status,
        completionDate: status === 'completed'
          ? (existing && existing.completionDate ? existing.completionDate : new Date().toISOString())
          : '',
        createdAt: existing ? existing.createdAt : new Date().toISOString(),
        postponedFrom: existing ? existing.postponedFrom || '' : '',
        postponedCount: existing ? existing.postponedCount || 0 : 0
      };
      dbPut('tasks', task).then(function () {
        resetForm();
        return refresh();
      });
    });

    $('cancelEditBtn').addEventListener('click', resetForm);

    // One delegated listener handles every task-list button.
    document.querySelectorAll('.task-list').forEach(function (list) {
      list.addEventListener('click', function (e) {
        const btn = e.target.closest('button[data-action]');
        if (!btn) return;
        handleTaskAction(btn.getAttribute('data-action'), btn.getAttribute('data-id'));
      });
    });

    $('filters').addEventListener('click', function (e) {
      const btn = e.target.closest('button[data-filter]');
      if (!btn) return;
      currentFilter = btn.getAttribute('data-filter');
      document.querySelectorAll('#filters .filter-btn').forEach(function (b) {
        b.classList.toggle('active', b === btn);
      });
      renderTaskList();
    });

    $('searchInput').addEventListener('input', function () {
      searchQuery = $('searchInput').value;
      renderTaskList();
    });

    // Voice assistant: microphone + typed commands.
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    let recog = null;
    if (SR) {
      recog = new SR();
      recog.interimResults = false;
      recog.maxAlternatives = 1;
    } else {
      $('voiceStatus').textContent = 'Speech recognition is not supported in this browser. You can still type commands below.';
    }
    $('micBtn').addEventListener('click', function () {
      if (!recog) {
        $('voiceStatus').textContent = 'Speech recognition is not supported in this browser. Please type your command instead.';
        return;
      }
      recog.lang = settings.language || 'en-US';
      $('voiceStatus').textContent = 'Listening... speak now.';
      try { recog.start(); } catch (e) { /* already listening */ }
    });
    if (recog) {
      recog.onresult = function (event) {
        const text = event.results[0][0].transcript;
        $('voiceStatus').textContent = 'Heard: "' + text + '"';
        handleVoiceCommand(text);
      };
      recog.onerror = function (event) {
        $('voiceStatus').textContent = 'Could not hear you (' + event.error + '). Please try again or type the command.';
      };
      recog.onend = function () {
        if ($('voiceStatus').textContent.indexOf('Listening') === 0) {
          $('voiceStatus').textContent = '';
        }
      };
    }
    $('voiceSendBtn').addEventListener('click', function () {
      const text = $('voiceInput').value;
      if (!text.trim()) return;
      handleVoiceCommand(text);
      $('voiceInput').value = '';
    });
    $('voiceInput').addEventListener('keydown', function (e) {
      if (e.key === 'Enter') {
        e.preventDefault();
        $('voiceSendBtn').click();
      }
    });

    // Report test buttons.
    $('testMorning').addEventListener('click', function () { testReport('morning'); });
    $('testAfternoon').addEventListener('click', function () { testReport('afternoon'); });
    $('testEvening').addEventListener('click', function () { testReport('evening'); });

    // "Move pending to tomorrow" inside the report history.
    $('reportHistory').addEventListener('click', function (e) {
      if (e.target.closest('button[data-move-tomorrow]')) movePendingToTomorrow();
    });

    // Settings: save automatically on any change.
    ['setMorning', 'setAfternoon', 'setEvening', 'toggleMorning', 'toggleAfternoon',
     'toggleEvening', 'setLang', 'setVolume'].forEach(function (id) {
      $(id).addEventListener('change', saveSettingsFromUI);
    });
    $('setVolume').addEventListener('input', function () {
      $('volumeValue').textContent = $('setVolume').value + '%';
    });

    // Notifications.
    $('notifyBtn').addEventListener('click', function () {
      if (!('Notification' in window)) {
        $('notifyBtn').textContent = 'Notifications not supported';
        return;
      }
      Notification.requestPermission().then(function (perm) {
        if (perm === 'granted') {
          $('notifyBtn').textContent = 'Notifications enabled';
          try {
            new Notification('Personal AI Work Assistant', {
              body: 'Deadline reminders are on. You will be notified 30 minutes before a deadline.'
            });
          } catch (e) { /* ignore */ }
        } else {
          $('notifyBtn').textContent = 'Notifications blocked';
        }
      });
    });

    // Data tools.
    $('csvFile').addEventListener('change', function () {
      if (this.files && this.files[0]) importCSVFile(this.files[0]);
      this.value = '';
    });
    $('exportCsvBtn').addEventListener('click', function () {
      downloadFile('my-tasks.csv', tasksToCSV(allTasks), 'text/csv');
      $('dataMsg').textContent = 'Exported ' + allTasks.length + ' tasks as CSV.';
    });
    $('backupBtn').addEventListener('click', function () {
      dbAll('reportLog').then(function (log) {
        const data = {
          app: 'personal-ai-work-assistant',
          exportedAt: new Date().toISOString(),
          tasks: allTasks,
          settings: settings,
          reportLog: log
        };
        downloadFile('work-assistant-backup.json', JSON.stringify(data, null, 2), 'application/json');
        $('dataMsg').textContent = 'Backup downloaded (' + allTasks.length + ' tasks).';
      });
    });
    $('restoreFile').addEventListener('change', function () {
      if (this.files && this.files[0]) restoreBackupFile(this.files[0]);
      this.value = '';
    });
  }

  // ---------- Start ----------
  function init() {
    openDB().then(function () {
      return loadSettings();
    }).then(function () {
      bindSettingsUI();
      bindEvents();
      initTheme();
      initCollapsible();
      $('taskDate').value = todayStr();
      if ('Notification' in window && Notification.permission === 'granted') {
        $('notifyBtn').textContent = 'Notifications enabled';
      }
      return refresh();
    }).then(function () {
      scheduleCheck();
      deadlineCheck();
      loadPrayerTimes();
      bindPrayerUI();
      setInterval(scheduleCheck, 20000); // every 20 seconds
      setInterval(prayerVoiceCheck, 20000); // prayer voice reminders
      setInterval(deadlineCheck, 60000); // every minute
      setInterval(renderPrayerTimes, 60000); // refresh the next-prayer countdown
      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.register('sw.js').catch(function () { /* offline still works */ });
      }
      if ('speechSynthesis' in window) {
        // Load voices early so the right language voice is available.
        window.speechSynthesis.getVoices();
        window.speechSynthesis.onvoiceschanged = function () {
          window.speechSynthesis.getVoices();
        };
      }
    }).catch(function (e) {
      document.body.insertAdjacentHTML('afterbegin',
        '<p style="background:#fdecea;color:#b3261e;padding:12px">Could not open the database: ' +
        esc(e.message || e) + '</p>');
    });
  }

  init();
}
