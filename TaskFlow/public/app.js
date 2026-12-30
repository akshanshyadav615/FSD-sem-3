(() => {
  'use strict';

  const TOKEN_KEY = 'taskflow_token';
  const THEME_KEY = 'taskflow_theme';
  const DENSITY_KEY = 'taskflow_density';
  const DEF_PRIO_KEY = 'taskflow_default_priority';
  const DEF_CAT_KEY = 'taskflow_default_category';
  const GOAL_KEY = 'taskflow_daily_goal';
  const HERO_RING_C = 2 * Math.PI * 36;

  const $ = (s) => document.querySelector(s);
  const $$ = (s) => Array.from(document.querySelectorAll(s));

  const state = {
    authMode: 'login',
    user: null,
    tasks: [],
    activeView: 'dashboard',
    smartFilter: 'all', // all | today | upcoming | overdue | done
    layout: 'list', // list | board
    filterStatus: '',
    filterCategory: '',
    filterPriority: '',
    search: '',
    sort: 'newest',
    editingId: null,
    drawerTaskId: null,
    confirmClear: false,
    confirmClearTimer: null,
    calMonth: new Date(new Date().getFullYear(), new Date().getMonth(), 1),
    selectedDate: todayIso(),
    prefs: {
      theme: localStorage.getItem(THEME_KEY) || 'system',
      density: localStorage.getItem(DENSITY_KEY) || 'comfortable',
      defaultPriority: localStorage.getItem(DEF_PRIO_KEY) || 'medium',
      defaultCategory: localStorage.getItem(DEF_CAT_KEY) || 'personal',
      dailyGoal: Number(localStorage.getItem(GOAL_KEY)) || 5,
    },
  };

  // ---- Date Helpers ----
  function todayIso() {
    const n = new Date();
    return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`;
  }

  function addDaysIso(iso, delta) {
    const d = parseIso(iso);
    d.setDate(d.getDate() + delta);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function parseIso(iso) {
    const [y, m, d] = iso.split('-').map(Number);
    return new Date(y, m - 1, d);
  }

  function diffDays(a, b) {
    return Math.round((parseIso(a) - parseIso(b)) / 86400000);
  }

  function formatDue(dueDate, isDone) {
    if (!dueDate) return null;
    const today = todayIso();
    const diff = diffDays(dueDate, today);
    if (isDone) {
      return {
        label: parseIso(dueDate).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
        state: 'done',
      };
    }
    if (diff < 0) {
      const days = Math.abs(diff);
      return { label: days === 1 ? 'Overdue · 1d' : `Overdue · ${days}d`, state: 'overdue' };
    }
    if (diff === 0) return { label: 'Due today', state: 'today' };
    if (diff === 1) return { label: 'Tomorrow', state: 'upcoming' };
    return {
      label: parseIso(dueDate).toLocaleDateString(undefined, {
        month: 'short',
        day: 'numeric',
        year: dueDate.slice(0, 4) !== today.slice(0, 4) ? 'numeric' : undefined,
      }),
      state: 'upcoming',
    };
  }

  function formatTimestamp(ts) {
    if (!ts) return '—';
    const d = new Date(ts);
    if (Number.isNaN(d.getTime())) return '—';
    return d.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  }

  function relativeTime(ts) {
    if (!ts) return '';
    const secs = Math.max(0, Math.floor((Date.now() - new Date(ts).getTime()) / 1000));
    if (secs < 60) return 'Just now';
    if (secs < 3600) return `${Math.floor(secs / 60)}m ago`;
    if (secs < 86400) return `${Math.floor(secs / 3600)}h ago`;
    return `${Math.floor(secs / 86400)}d ago`;
  }

  function greetingText(name) {
    const h = new Date().getHours();
    const p = h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
    return name ? `${p}, ${name}` : p;
  }

  function svgIcon(inner) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    svg.innerHTML = inner;
    return svg;
  }

  function cap(str) {
    return str ? str.charAt(0).toUpperCase() + str.slice(1) : '';
  }

  // ---- Theme & Density ----
  function resolveTheme(pref) {
    if (pref === 'system') {
      return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    }
    return pref;
  }

  function applyThemePref(pref) {
    state.prefs.theme = pref;
    localStorage.setItem(THEME_KEY, pref);
    const resolved = resolveTheme(pref);
    document.documentElement.setAttribute('data-theme', resolved);
    const label = resolved === 'dark' ? 'Switch to light mode' : 'Switch to dark mode';
    $$('[data-theme-toggle]').forEach((b) => {
      b.setAttribute('aria-label', label);
      b.setAttribute('title', label);
    });
    $$('[data-set-theme]').forEach((b) => b.classList.toggle('is-active', b.dataset.setTheme === pref));
  }

  function toggleThemeQuick() {
    const resolved = document.documentElement.getAttribute('data-theme') || 'light';
    applyThemePref(resolved === 'dark' ? 'light' : 'dark');
  }

  function applyDensity(density) {
    state.prefs.density = density;
    localStorage.setItem(DENSITY_KEY, density);
    document.documentElement.setAttribute('data-density', density);
    if ($('#set-density')) $('#set-density').value = density;
  }

  function applyComposerDefaults() {
    $('#task-priority').value = state.prefs.defaultPriority;
    $('#task-category').value = state.prefs.defaultCategory;
    $('#dash-prio').value = state.prefs.defaultPriority;
    $('#dash-cat').value = state.prefs.defaultCategory;
    $('#set-def-prio').value = state.prefs.defaultPriority;
    $('#set-def-cat').value = state.prefs.defaultCategory;
    $('#set-daily-goal').value = String(state.prefs.dailyGoal);
  }

  // ---- Toasts ----
  function showToast(message, opts = {}) {
    const region = $('#toast-region');
    if (!opts.actionLabel) {
      Array.from(region.children).forEach((el) => {
        if (!el.querySelector('.toast-action') && el.querySelector('.toast-msg')?.textContent === message) {
          el.remove();
        }
      });
    }
    const toast = document.createElement('div');
    toast.className = 'toast' + (opts.error ? ' is-error' : '');
    const msg = document.createElement('span');
    msg.className = 'toast-msg';
    msg.textContent = message;
    toast.append(msg);

    let timer = null;
    const dismiss = () => {
      if (timer) clearTimeout(timer);
      toast.remove();
    };
    if (opts.actionLabel && typeof opts.onAction === 'function') {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'toast-action';
      btn.textContent = opts.actionLabel;
      btn.onclick = () => { dismiss(); opts.onAction(); };
      toast.append(btn);
    }
    region.append(toast);
    timer = setTimeout(dismiss, opts.duration || (opts.actionLabel ? 5200 : 2800));
  }

  // ---- API ----
  async function api(url, method = 'GET', body) {
    const token = localStorage.getItem(TOKEN_KEY);
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    try {
      const res = await fetch(url, {
        method,
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 401 && !url.startsWith('/auth/')) {
        signOutLocal(true);
        return { ok: false, status: 401, error: data.error || 'Please sign in again.' };
      }
      if (!res.ok) return { ok: false, status: res.status, error: data.error || 'Request failed.' };
      return { ok: true, status: res.status, data };
    } catch {
      return { ok: false, status: 0, error: 'Network error. Please check your connection.' };
    }
  }

  // ---- Navigation ----
  function closeMobileSidebar() {
    $('#sidebar').classList.remove('is-open');
    $('#sidebar-backdrop').hidden = true;
    $('#mobile-menu-btn').setAttribute('aria-expanded', 'false');
  }

  function switchView(view, opts = {}) {
    state.activeView = view;
    if (!opts.keepSmart && view !== 'tasks') {
      state.smartFilter = 'all';
    }
    $$('.view-pane').forEach((p) => (p.hidden = p.id !== `view-${view}`));
    $$('[data-nav-view]').forEach((b) => b.classList.toggle('is-active', b.dataset.navView === view));
    updateSidebarActive();
    closeMobileSidebar();
    $('#notif-popover').hidden = true;
    $('#notif-btn').setAttribute('aria-expanded', 'false');
    renderCurrentView();
    if (opts.scrollTop !== false) window.scrollTo({ top: 0, behavior: 'instant' });
  }

  function openSmartTasks(smart, category = '') {
    state.smartFilter = smart;
    state.filterCategory = category;
    state.filterPriority = '';
    if (smart === 'done') state.filterStatus = 'done';
    else if (smart === 'today' || smart === 'upcoming' || smart === 'overdue' || smart === 'pending') state.filterStatus = 'pending';
    else state.filterStatus = '';
    switchView('tasks', { keepSmart: true });
  }

  function updateSidebarActive() {
    $$('[data-side-nav]').forEach((b) => b.classList.toggle('is-active', b.dataset.sideNav === state.activeView));
    $$('[data-smart]').forEach((b) =>
      b.classList.toggle('is-active', state.activeView === 'tasks' && !state.filterCategory && b.dataset.smart === state.smartFilter)
    );
    $$('[data-side-cat]').forEach((b) =>
      b.classList.toggle('is-active', state.activeView === 'tasks' && b.dataset.sideCat === state.filterCategory)
    );
  }

  // ---- Auth ----
  function setAuthMode(mode) {
    state.authMode = mode;
    const isReg = mode === 'register';
    $$('[data-auth-mode]').forEach((t) => {
      const active = t.dataset.authMode === mode;
      t.classList.toggle('is-active', active);
      t.setAttribute('aria-selected', String(active));
    });
    $('#auth-title').textContent = isReg ? 'Create your account' : 'Welcome back';
    $('#auth-subtitle').textContent = isReg
      ? 'Start organizing your day in seconds.'
      : 'Sign in to access your tasks, calendar, and analytics.';
    $('#auth-submit .btn-label').textContent = isReg ? 'Create account' : 'Sign in';
    $('#auth-pass').setAttribute('autocomplete', isReg ? 'new-password' : 'current-password');
    $('#auth-pass').setAttribute('placeholder', isReg ? 'Create a password (6+ characters)' : 'Enter your password');
    $('#auth-user-hint').hidden = !isReg;
    $('#auth-pass-hint').hidden = !isReg;
    $('#auth-error').hidden = true;
    $('#auth-switch-note').innerHTML = isReg
      ? 'Already have an account? <button type="button" class="text-link" id="auth-switch-btn">Sign in</button>'
      : 'New here? <button type="button" class="text-link" id="auth-switch-btn">Create a free account</button>';
    $('#auth-switch-btn').onclick = () => setAuthMode(isReg ? 'login' : 'register');
  }

  function showAuthView(msg = '') {
    $('#auth-view').hidden = false;
    $('#app-view').hidden = true;
    $('#auth-error').textContent = msg;
    $('#auth-error').hidden = !msg;
  }

  function showAppView(user) {
    state.user = user;
    $('#auth-view').hidden = true;
    $('#app-view').hidden = false;
    const name = user?.username || 'there';
    $('#user-name').textContent = name;
    $('#user-avatar').textContent = name.charAt(0).toUpperCase();
    $('#set-avatar').textContent = name.charAt(0).toUpperCase();
    $('#set-username').textContent = name;
    $('#set-joined').textContent = user?.createdAt
      ? `Joined ${new Date(user.createdAt).toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' })}`
      : 'TaskFlow member';
    $('#greeting').textContent = greetingText(name);
    $('#today-label').textContent = new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
    applyComposerDefaults();
  }

  function signOutLocal(expired = false) {
    localStorage.removeItem(TOKEN_KEY);
    state.user = null;
    state.tasks = [];
    state.editingId = null;
    closeDrawer();
    setAuthMode('login');
    showAuthView(expired ? 'Your session expired. Please sign in again.' : '');
  }

  // ---- Data ----
  async function refreshTasks() {
    const res = await api('/tasks');
    if (!res.ok) {
      if (res.status !== 401) {
        $('#inline-error').textContent = res.error;
        $('#inline-error').hidden = false;
      }
      return;
    }
    $('#inline-error').hidden = true;
    state.tasks = Array.isArray(res.data) ? res.data : [];
    renderAllChrome();
    renderCurrentView();
    if (state.drawerTaskId) {
      const found = state.tasks.find((t) => t.id === state.drawerTaskId);
      if (!found) closeDrawer();
    }
  }

  function spawnConfetti(originEl) {
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const rect = originEl?.getBoundingClientRect?.();
    const ox = rect ? rect.left + rect.width / 2 : window.innerWidth / 2;
    const oy = rect ? rect.top + rect.height / 2 : window.innerHeight * 0.35;
    const layer = document.createElement('div');
    layer.className = 'confetti-layer';
    const colors = ['#27c993', '#fbbf24', '#38b596', '#6ee7b7', '#f59e0b', '#fb7185', '#818cf8'];
    for (let i = 0; i < 24; i++) {
      const piece = document.createElement('span');
      piece.className = 'confetti-piece';
      const angle = (Math.PI * 2 * i) / 24 + (Math.random() - 0.5) * 0.35;
      const dist = 60 + Math.random() * 110;
      piece.style.left = `${ox}px`;
      piece.style.top = `${oy}px`;
      piece.style.background = colors[i % colors.length];
      piece.style.setProperty('--dx', `${Math.cos(angle) * dist}px`);
      piece.style.setProperty('--dy', `${Math.sin(angle) * dist - 40}px`);
      piece.style.setProperty('--rot', `${Math.floor((Math.random() - 0.5) * 720)}deg`);
      layer.append(piece);
    }
    document.body.append(layer);
    setTimeout(() => layer.remove(), 1000);
  }

  function computeStreaks(doneTasks, today) {
    const countsByDay = {};
    doneTasks.forEach((t) => {
      if (!t.completedAt) return;
      const d = new Date(t.completedAt);
      if (Number.isNaN(d.getTime())) return;
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      countsByDay[key] = (countsByDay[key] || 0) + 1;
    });

    const activeDates = Object.keys(countsByDay).sort();
    // Current streak: consecutive days ending today (or yesterday if none completed yet today)
    let current = 0;
    const yesterday = addDaysIso(today, -1);
    let cursor = countsByDay[today] ? today : countsByDay[yesterday] ? yesterday : null;
    while (cursor && countsByDay[cursor]) {
      current += 1;
      cursor = addDaysIso(cursor, -1);
    }

    // Best streak across all dates
    let best = 0;
    let run = 0;
    let prev = null;
    activeDates.forEach((iso) => {
      if (prev && diffDays(iso, prev) === 1) run += 1;
      else run = 1;
      if (run > best) best = run;
      prev = iso;
    });

    const last7 = Array.from({ length: 7 }, (_, i) => {
      const iso = addDaysIso(today, i - 6);
      const d = parseIso(iso);
      return {
        iso,
        letter: d.toLocaleDateString(undefined, { weekday: 'narrow' }),
        count: countsByDay[iso] || 0,
        isToday: iso === today,
      };
    });

    const last14 = Array.from({ length: 14 }, (_, i) => {
      const iso = addDaysIso(today, i - 13);
      const d = parseIso(iso);
      return {
        iso,
        day: d.getDate(),
        weekday: d.toLocaleDateString(undefined, { weekday: 'short' }),
        count: countsByDay[iso] || 0,
        isToday: iso === today,
      };
    });

    return {
      current,
      best,
      activeDays: activeDates.length,
      countsByDay,
      last7,
      last14,
      completedTodayCount: countsByDay[today] || 0,
    };
  }

  async function toggleTaskStatus(task, sourceEl) {
    const before = computeMetrics();
    const next = task.status === 'done' ? 'pending' : 'done';
    const prev = task.status;
    task.status = next;
    task.completedAt = next === 'done' ? new Date().toISOString() : null;
    renderAllChrome();
    renderCurrentView();
    const res = await api(`/tasks/${task.id}`, 'PATCH', { status: next });
    if (!res.ok) {
      task.status = prev;
      renderAllChrome();
      renderCurrentView();
      showToast(res.error, { error: true });
      return;
    }
    Object.assign(task, res.data);
    renderAllChrome();
    renderCurrentView();

    if (next === 'done') {
      const after = computeMetrics();
      const goal = state.prefs.dailyGoal || 5;
      const extendedStreak = after.streak.current > before.streak.current;
      const hitGoal = before.streak.completedTodayCount < goal && after.streak.completedTodayCount >= goal;
      if (hitGoal) {
        spawnConfetti(sourceEl || $('#nav-streak-pill'));
        showToast(`🎉 Daily goal reached! ${after.streak.current}-day streak active.`);
      } else if (extendedStreak) {
        spawnConfetti(sourceEl || $('#nav-streak-pill'));
        const pill = $('#nav-streak-pill');
        pill.classList.remove('is-bumped');
        void pill.offsetWidth;
        pill.classList.add('is-bumped');
        showToast(`🔥 ${after.streak.current}-day streak! Keep it going!`);
      }
    }
  }

  async function deleteTaskWithUndo(task) {
    const snap = { ...task };
    const res = await api(`/tasks/${task.id}`, 'DELETE');
    if (!res.ok) {
      showToast(res.error, { error: true });
      return;
    }
    if (state.drawerTaskId === task.id) closeDrawer();
    await refreshTasks();
    showToast('Task deleted', {
      actionLabel: 'Undo',
      onAction: async () => {
        const created = await api('/tasks', 'POST', {
          title: snap.title,
          notes: snap.notes || '',
          priority: snap.priority,
          category: snap.category,
          dueDate: snap.dueDate || null,
        });
        if (created.ok && snap.status === 'done') {
          await api(`/tasks/${created.data.id}`, 'PATCH', { status: 'done' });
        }
        refreshTasks();
      },
    });
  }

  async function duplicateTask(task) {
    const res = await api('/tasks', 'POST', {
      title: `${task.title} (copy)`.slice(0, 200),
      notes: task.notes || '',
      priority: task.priority,
      category: task.category,
      dueDate: task.dueDate || null,
    });
    if (!res.ok) return showToast(res.error, { error: true });
    showToast('Task duplicated');
    refreshTasks();
  }

  function computeMetrics() {
    const all = state.tasks;
    const today = todayIso();
    const weekEnd = addDaysIso(today, 7);
    const done = all.filter((t) => t.status === 'done');
    const pending = all.filter((t) => t.status === 'pending');
    const overdue = pending.filter((t) => t.dueDate && t.dueDate < today);
    const dueToday = pending.filter((t) => t.dueDate === today);
    const upcoming = pending.filter((t) => t.dueDate && t.dueDate >= today && t.dueDate <= weekEnd);
    const highPending = pending.filter((t) => t.priority === 'high');
    const completedToday = done.filter((t) => {
      if (!t.completedAt) return false;
      const d = new Date(t.completedAt);
      const local = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      return local === today;
    });
    const streak = computeStreaks(done, today);
    const rate = all.length ? Math.round((done.length / all.length) * 100) : 0;
    return { all, done, pending, overdue, dueToday, upcoming, highPending, completedToday, streak, rate, today };
  }

  // ---- Chrome (Navbar counts, Sidebar counts, Goal, Notifications) ----
  function renderAllChrome() {
    const m = computeMetrics();
    $('#nav-tasks-count').textContent = String(m.pending.length);
    $('#side-today').textContent = String(m.dueToday.length);
    $('#side-upcoming').textContent = String(m.upcoming.length);
    $('#side-overdue').textContent = String(m.overdue.length);
    $('#side-overdue').style.display = m.overdue.length ? '' : 'none';
    $('#side-all').textContent = String(m.all.length);
    $('#side-done').textContent = String(m.done.length);

    ['study', 'personal', 'work'].forEach((c) => {
      $(`#side-cat-${c}`).textContent = String(m.pending.filter((t) => t.category === c).length);
    });

    // Streak indicators (Top Navbar + Sidebar)
    const sk = m.streak;
    $('#nav-streak-count').textContent = String(sk.current);
    $('#nav-streak-pill').classList.toggle('is-lit', sk.current > 0);
    $('#nav-streak-flame').classList.toggle('is-active', sk.current > 0);
    $('#side-streak-val').textContent = `${sk.current}d streak`;
    $('#side-streak-best').textContent = `Best: ${sk.best}d`;
    $('#side-streak-flame').classList.toggle('is-active', sk.current > 0);

    // Daily goal
    const goal = state.prefs.dailyGoal || 5;
    const doneToday = m.completedToday.length;
    const pct = Math.min(100, Math.round((doneToday / goal) * 100));
    $('#side-goal-ratio').textContent = `${doneToday}/${goal}`;
    $('#side-goal-fill').style.width = `${pct}%`;
    $('#side-goal-caption').textContent =
      doneToday >= goal
        ? `Goal reached! ${doneToday} completed today.`
        : `Complete ${goal - doneToday} more task${goal - doneToday === 1 ? '' : 's'} today.`;

    // Notifications (overdue + due today)
    const alerts = [...m.overdue, ...m.dueToday];
    $('#notif-dot').hidden = alerts.length === 0;
    $('#notif-count-badge').textContent = `${alerts.length} active`;
    const notifList = $('#notif-list');
    if (alerts.length === 0) {
      notifList.innerHTML = '<div class="notif-empty">You’re all caught up! No overdue or due-today reminders.</div>';
    } else {
      notifList.replaceChildren(
        ...alerts.slice(0, 8).map((t) => {
          const isOver = t.dueDate < m.today;
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'notif-item';
          const dot = document.createElement('span');
          dot.className = 'activity-dot';
          dot.style.background = isOver ? 'var(--high-fg)' : 'var(--accent)';
          dot.style.marginTop = '5px';
          const wrap = document.createElement('div');
          const strong = document.createElement('strong');
          strong.textContent = t.title;
          const span = document.createElement('span');
          span.textContent = `${isOver ? 'Overdue' : 'Due today'} · ${cap(t.category)} · ${cap(t.priority)}`;
          wrap.append(strong, span);
          btn.append(dot, wrap);
          btn.onclick = () => {
            $('#notif-popover').hidden = true;
            openDrawer(t.id);
          };
          return btn;
        })
      );
    }

    updateSidebarActive();
  }

  function renderCurrentView() {
    switch (state.activeView) {
      case 'dashboard': renderDashboard(); break;
      case 'tasks': renderTasksView(); break;
      case 'calendar': renderCalendar(); break;
      case 'analytics': renderAnalytics(); break;
      case 'settings': renderSettings(); break;
    }
  }

  // ---- Shared mini task row ----
  function buildDashRow(t) {
    const isDone = t.status === 'done';
    const due = formatDue(t.dueDate, isDone);
    const row = document.createElement('div');
    row.className = 'dash-row' + (isDone ? ' is-done' : '');

    const check = document.createElement('button');
    check.type = 'button';
    check.className = 'task-check' + (isDone ? ' is-checked' : '');
    check.setAttribute('aria-label', `${isDone ? 'Mark pending' : 'Mark complete'}: ${t.title}`);
    check.append(svgIcon('<path d="M5 12.5l4.2 4.2L19 7"/>'));
    check.onclick = (e) => {
      e.stopPropagation();
      if (t.status !== 'done') check.classList.add('just-done');
      toggleTaskStatus(t, check);
    };

    const body = document.createElement('div');
    body.className = 'dash-row-body';
    body.onclick = () => openDrawer(t.id);

    const title = document.createElement('div');
    title.className = 'dash-row-title';
    title.textContent = t.title;

    const sub = document.createElement('div');
    sub.className = 'dash-row-sub';
    const catSpan = document.createElement('span');
    catSpan.textContent = cap(t.category);
    sub.append(catSpan);
    if (due) {
      const dueSpan = document.createElement('span');
      dueSpan.textContent = `· ${due.label}`;
      if (due.state === 'overdue') dueSpan.className = 'is-overdue';
      sub.append(dueSpan);
    }
    body.append(title, sub);

    const prio = document.createElement('span');
    prio.className = `badge badge-prio-${t.priority}`;
    prio.textContent = cap(t.priority);

    row.append(check, body, prio);
    return row;
  }

  function renderCategoryBars(containerId) {
    const el = $(containerId);
    const colors = { study: 'var(--cat-study)', personal: 'var(--cat-personal)', work: 'var(--cat-work)' };
    el.replaceChildren(
      ...['work', 'study', 'personal'].map((cat) => {
        const items = state.tasks.filter((t) => t.category === cat);
        const done = items.filter((t) => t.status === 'done').length;
        const pct = items.length ? Math.round((done / items.length) * 100) : 0;

        const wrap = document.createElement('div');
        wrap.innerHTML = `
          <div class="bar-item-top">
            <strong><span class="cat-dot cat-${cat}"></span>${cap(cat)}</strong>
            <span>${done}/${items.length} (${pct}%)</span>
          </div>
          <div class="bar-track"><div class="bar-fill" style="width:${pct}%;background:${colors[cat]}"></div></div>`;
        return wrap;
      })
    );
  }

  // ---- VIEW 1: DASHBOARD ----
  function renderDashboard() {
    const m = computeMetrics();
    $('#greeting').textContent = greetingText(state.user?.username);

    if (m.all.length === 0) {
      $('#greeting-sub').textContent = 'Your slate is clear — add your first task to kick off the day.';
    } else if (m.pending.length === 0) {
      $('#greeting-sub').textContent = 'All tasks completed! Take a breather or plan ahead.';
    } else {
      const parts = [`${m.pending.length} pending`];
      if (m.dueToday.length) parts.push(`${m.dueToday.length} due today`);
      if (m.overdue.length) parts.push(`${m.overdue.length} overdue`);
      $('#greeting-sub').textContent = `You have ${parts.join(' · ')}.`;
    }

    // Hero ring
    $('#progress-pct').textContent = `${m.rate}%`;
    $('#progress-ring-fill').style.strokeDashoffset = String(HERO_RING_C - (m.rate / 100) * HERO_RING_C);
    $('#hero-done-count').textContent = `${m.done.length} / ${m.all.length}`;
    $('#hero-today-count').textContent = String(m.dueToday.length);
    $('#hero-high-count').textContent = String(m.highPending.length);

    // Hero 7-day streak strip
    const sk = m.streak;
    const stripEl = $('#hero-streak-strip');
    const flameSvg = '<svg viewBox="0 0 24 24"><path d="M12 2c.5 4.2-2.2 6.3-2.2 9.4 0 1.7 1.1 3.1 2.7 3.1 1.7 0 2.9-1.4 2.9-3.4 0-1-.3-2-.8-2.9 2.4 1.6 4.4 4.5 4.4 7.7 0 3.6-2.9 6.6-6.9 6.6-4.2 0-7.1-3-7.1-7.1C5 10.6 8.2 7.2 12 2z"/></svg>';
    stripEl.innerHTML = `
      <span class="hero-streak-badge">${flameSvg}${sk.current > 0 ? `${sk.current}-day streak` : 'Start streak'}</span>
      <div class="hero-streak-days">
        ${sk.last7.map((d) => `<span class="hero-day-pill ${d.count > 0 ? 'is-done' : ''} ${d.isToday ? 'is-today' : ''}" title="${d.iso}: ${d.count} completed">${d.letter}</span>`).join('')}
      </div>`;

    // KPIs
    $('#stat-total').textContent = String(m.all.length);
    const activeCats = new Set(m.all.map((t) => t.category)).size;
    $('#stat-total-sub').textContent = activeCats ? `Across ${activeCats} categor${activeCats === 1 ? 'y' : 'ies'}` : 'Ready for tasks';
    $('#stat-pending').textContent = String(m.pending.length);
    $('#stat-pending-sub').textContent = `${m.highPending.length} high priority`;
    $('#stat-done').textContent = String(m.done.length);
    $('#stat-done-sub').textContent = `${m.rate}% completion rate`;
    $('#stat-overdue').textContent = String(m.overdue.length);
    $('#stat-overdue-sub').textContent = m.overdue.length ? 'Needs attention' : 'All caught up';
    $('.stat-card[data-stat="overdue"]').classList.toggle('has-overdue', m.overdue.length > 0);

    // Priority focus list
    const focus = [
      ...m.overdue,
      ...m.dueToday.filter((t) => !m.overdue.includes(t)),
      ...m.highPending.filter((t) => t.dueDate !== m.today && !(t.dueDate && t.dueDate < m.today)),
    ];
    const focusList = focus.length ? focus.slice(0, 5) : m.pending.slice(0, 4);
    const focusEl = $('#dash-focus-list');
    if (focusList.length === 0) {
      focusEl.innerHTML = '<div class="muted-empty">No urgent or pending tasks right now.</div>';
    } else {
      focusEl.replaceChildren(...focusList.map(buildDashRow));
    }

    // Recent wins
    const wins = m.done
      .slice()
      .sort((a, b) => (b.completedAt || b.updatedAt || '').localeCompare(a.completedAt || a.updatedAt || ''))
      .slice(0, 3);
    const doneEl = $('#dash-done-list');
    if (wins.length === 0) {
      doneEl.innerHTML = '<div class="muted-empty">Check off a task to see your recent wins here.</div>';
    } else {
      doneEl.replaceChildren(...wins.map(buildDashRow));
    }

    // Category bars
    renderCategoryBars('#dash-cat-bars');

    // Priority distribution
    const hi = m.pending.filter((t) => t.priority === 'high').length;
    const med = m.pending.filter((t) => t.priority === 'medium').length;
    const low = m.pending.filter((t) => t.priority === 'low').length;
    const pTotal = hi + med + low || 1;
    $('#dash-prio-strip').innerHTML = `
      <div class="stacked-seg" style="width:${(hi / pTotal) * 100}%;background:var(--high-fg)"></div>
      <div class="stacked-seg" style="width:${(med / pTotal) * 100}%;background:var(--med-fg)"></div>
      <div class="stacked-seg" style="width:${(low / pTotal) * 100}%;background:var(--low-fg)"></div>`;
    $('#dash-prio-legend').innerHTML = `
      <div class="legend-tile"><strong style="color:var(--high-fg)">${hi}</strong><span>High</span></div>
      <div class="legend-tile"><strong style="color:var(--med-fg)">${med}</strong><span>Medium</span></div>
      <div class="legend-tile"><strong style="color:var(--low-fg)">${low}</strong><span>Low</span></div>`;

    // Upcoming timeline
    const dated = m.pending
      .filter((t) => t.dueDate)
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate))
      .slice(0, 5);
    const upEl = $('#dash-upcoming-list');
    if (dated.length === 0) {
      upEl.innerHTML = '<div class="muted-empty">No upcoming deadlines scheduled.</div>';
    } else {
      upEl.replaceChildren(
        ...dated.map((t) => {
          const d = parseIso(t.dueDate);
          const over = t.dueDate < m.today;
          const item = document.createElement('div');
          item.className = 'timeline-item';
          item.onclick = () => openDrawer(t.id);
          item.innerHTML = `
            <div class="timeline-date ${over ? 'is-overdue' : ''}">
              <strong>${d.getDate()}</strong>
              <span>${d.toLocaleDateString(undefined, { month: 'short' })}</span>
            </div>
            <div class="timeline-body">
              <strong></strong>
              <span>${cap(t.category)} · ${over ? 'Overdue' : formatDue(t.dueDate, false).label}</span>
            </div>`;
          item.querySelector('.timeline-body strong').textContent = t.title;
          return item;
        })
      );
    }
  }

  // ---- VIEW 2: TASKS (LIST + BOARD) ----
  function filterAndSortTasks() {
    const today = todayIso();
    const weekEnd = addDaysIso(today, 7);
    const q = state.search.trim().toLowerCase();

    const filtered = state.tasks.filter((t) => {
      if (state.smartFilter === 'today' && !(t.status === 'pending' && t.dueDate === today)) return false;
      if (state.smartFilter === 'upcoming' && !(t.status === 'pending' && t.dueDate && t.dueDate >= today && t.dueDate <= weekEnd)) return false;
      if (state.smartFilter === 'overdue' && !(t.status === 'pending' && t.dueDate && t.dueDate < today)) return false;

      if (state.filterStatus && t.status !== state.filterStatus) return false;
      if (state.filterCategory && t.category !== state.filterCategory) return false;
      if (state.filterPriority && t.priority !== state.filterPriority) return false;
      if (q && !`${t.title} ${t.notes || ''}`.toLowerCase().includes(q)) return false;
      return true;
    });

    const rank = { high: 3, medium: 2, low: 1 };
    const byCreatedDesc = (a, b) => {
      const diff = new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime();
      if (diff !== 0) return diff;
      return String(b.id).localeCompare(String(a.id), undefined, { numeric: true });
    };
    return filtered.sort((a, b) => {
      switch (state.sort) {
        case 'due':
          if (a.dueDate && b.dueDate) return a.dueDate.localeCompare(b.dueDate) || byCreatedDesc(a, b);
          return a.dueDate ? -1 : b.dueDate ? 1 : byCreatedDesc(a, b);
        case 'priority':
          return (rank[b.priority] || 0) - (rank[a.priority] || 0) || byCreatedDesc(a, b);
        case 'title':
          return a.title.localeCompare(b.title);
        case 'oldest':
          return -byCreatedDesc(a, b);
        default:
          if (a.status !== b.status) return a.status === 'pending' ? -1 : 1;
          return byCreatedDesc(a, b);
      }
    });
  }

  function buildTaskEditor(t) {
    const li = document.createElement('li');
    li.className = 'task-item is-editing';
    const form = document.createElement('form');
    form.className = 'edit-form';

    const title = document.createElement('input');
    title.className = 'edit-input';
    title.value = t.title;
    title.maxLength = 200;
    title.required = true;

    const notes = document.createElement('textarea');
    notes.className = 'edit-textarea';
    notes.value = t.notes || '';
    notes.maxLength = 500;
    notes.placeholder = 'Optional notes…';

    const makeSel = (opts, val, lbl) => {
      const pill = document.createElement('span');
      pill.className = 'control-pill';
      const sel = document.createElement('select');
      sel.setAttribute('aria-label', lbl);
      opts.forEach(([v, txt]) => sel.add(new Option(txt, v)));
      sel.value = val;
      pill.append(sel);
      return { pill, sel };
    };
    const prio = makeSel([['low', 'Low'], ['medium', 'Medium'], ['high', 'High']], t.priority, 'Edit priority');
    const cat = makeSel([['personal', 'Personal'], ['study', 'Study'], ['work', 'Work']], t.category, 'Edit category');
    const duePill = document.createElement('span');
    duePill.className = 'control-pill';
    const due = document.createElement('input');
    due.type = 'date';
    due.value = t.dueDate || '';
    duePill.append(due);

    const row = document.createElement('div');
    row.className = 'edit-row';
    const cg = document.createElement('div');
    cg.className = 'control-group';
    cg.append(prio.pill, cat.pill, duePill);

    const btns = document.createElement('div');
    btns.className = 'edit-btns';
    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.className = 'btn btn-subtle btn-sm';
    cancel.textContent = 'Cancel';
    cancel.onclick = () => { state.editingId = null; renderTasksView(); };
    const save = document.createElement('button');
    save.type = 'submit';
    save.className = 'btn btn-primary btn-sm';
    save.textContent = 'Save changes';
    btns.append(cancel, save);

    row.append(cg, btns);
    form.append(title, notes, row);
    li.append(form);

    form.onkeydown = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); state.editingId = null; renderTasksView(); }
    };
    form.onsubmit = async (e) => {
      e.preventDefault();
      if (!title.value.trim()) return;
      save.disabled = true;
      const res = await api(`/tasks/${t.id}`, 'PATCH', {
        title: title.value.trim(),
        notes: notes.value.trim(),
        priority: prio.sel.value,
        category: cat.sel.value,
        dueDate: due.value || null,
      });
      save.disabled = false;
      if (!res.ok) return showToast(res.error, { error: true });
      state.editingId = null;
      showToast('Task updated');
      refreshTasks();
    };
    requestAnimationFrame(() => title.focus());
    return li;
  }

  function buildTaskRow(t) {
    if (state.editingId === t.id) return buildTaskEditor(t);
    const isDone = t.status === 'done';
    const due = formatDue(t.dueDate, isDone);
    const li = document.createElement('li');
    li.className = `task-item prio-${t.priority}` + (isDone ? ' is-done' : '') + (due?.state === 'overdue' ? ' is-overdue' : '');

    const check = document.createElement('button');
    check.type = 'button';
    check.className = 'task-check' + (isDone ? ' is-checked' : '');
    check.setAttribute('role', 'checkbox');
    check.setAttribute('aria-checked', String(isDone));
    check.setAttribute('aria-label', `${isDone ? 'Mark pending' : 'Mark complete'}: ${t.title}`);
    check.append(svgIcon('<path d="M5 12.5l4.2 4.2L19 7"/>'));
    check.onclick = () => {
      if (t.status !== 'done') check.classList.add('just-done');
      toggleTaskStatus(t, check);
    };

    const body = document.createElement('div');
    body.className = 'task-body';
    body.onclick = () => openDrawer(t.id);

    const title = document.createElement('p');
    title.className = 'task-title';
    title.textContent = t.title;
    body.append(title);

    if (t.notes) {
      const notes = document.createElement('p');
      notes.className = 'task-notes';
      notes.textContent = t.notes;
      body.append(notes);
    }

    const meta = document.createElement('div');
    meta.className = 'task-meta';
    const catB = document.createElement('span');
    catB.className = `badge badge-cat-${t.category}`;
    const dot = document.createElement('span');
    dot.className = `cat-dot cat-${t.category}`;
    catB.append(dot, cap(t.category));
    meta.append(catB);

    const prioB = document.createElement('span');
    prioB.className = `badge badge-prio-${t.priority}`;
    prioB.textContent = cap(t.priority);
    meta.append(prioB);

    if (due) {
      const dueB = document.createElement('span');
      dueB.className = 'badge badge-due' + (due.state === 'overdue' ? ' is-overdue' : due.state === 'today' ? ' is-today' : '');
      dueB.append(svgIcon('<rect x="3" y="4" width="18" height="18" rx="2"/><line x1="3" y1="10" x2="21" y2="10"/>'), due.label);
      meta.append(dueB);
    }

    const timeB = document.createElement('span');
    timeB.className = 'badge-time';
    timeB.textContent = isDone && t.completedAt ? `Done ${relativeTime(t.completedAt)}` : `Added ${relativeTime(t.createdAt)}`;
    meta.append(timeB);

    body.append(meta);

    const actions = document.createElement('div');
    actions.className = 'task-actions';
    const dupBtn = document.createElement('button');
    dupBtn.type = 'button';
    dupBtn.className = 'task-action-btn';
    dupBtn.title = 'Duplicate';
    dupBtn.setAttribute('aria-label', `Duplicate ${t.title}`);
    dupBtn.append(svgIcon('<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>'));
    dupBtn.onclick = () => duplicateTask(t);

    const editBtn = document.createElement('button');
    editBtn.type = 'button';
    editBtn.className = 'task-action-btn';
    editBtn.title = 'Inline edit';
    editBtn.setAttribute('aria-label', `Edit ${t.title}`);
    editBtn.append(svgIcon('<path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>'));
    editBtn.onclick = () => { state.editingId = t.id; renderTasksView(); };

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'task-action-btn delete-btn';
    delBtn.title = 'Delete';
    delBtn.setAttribute('aria-label', `Delete ${t.title}`);
    delBtn.append(svgIcon('<polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/>'));
    delBtn.onclick = () => deleteTaskWithUndo(t);

    actions.append(dupBtn, editBtn, delBtn);
    li.append(check, body, actions);
    return li;
  }

  function renderBoard(items) {
    const today = todayIso();
    const cols = [
      { title: 'Overdue', color: 'var(--high-fg)', items: items.filter((t) => t.status === 'pending' && t.dueDate && t.dueDate < today) },
      { title: 'Pending', color: 'var(--accent)', items: items.filter((t) => t.status === 'pending' && (!t.dueDate || t.dueDate >= today)) },
      { title: 'Completed', color: 'var(--low-fg)', items: items.filter((t) => t.status === 'done') },
    ];
    $('#task-board').replaceChildren(
      ...cols.map((c) => {
        const col = document.createElement('div');
        col.className = 'board-col';
        col.innerHTML = `<div class="board-col-head"><strong><span class="board-dot" style="background:${c.color}"></span>${c.title}</strong><span class="side-count">${c.items.length}</span></div>`;
        if (!c.items.length) {
          const emp = document.createElement('div');
          emp.className = 'muted-empty';
          emp.textContent = 'No tasks';
          col.append(emp);
        } else {
          c.items.forEach((t) => {
            const card = document.createElement('div');
            card.className = 'board-card' + (t.status === 'done' ? ' is-done' : '');
            card.onclick = () => openDrawer(t.id);

            const top = document.createElement('div');
            top.className = 'board-card-top';
            const check = document.createElement('button');
            check.type = 'button';
            check.className = 'task-check' + (t.status === 'done' ? ' is-checked' : '');
            check.append(svgIcon('<path d="M5 12.5l4.2 4.2L19 7"/>'));
            check.onclick = (e) => {
      e.stopPropagation();
      if (t.status !== 'done') check.classList.add('just-done');
      toggleTaskStatus(t, check);
    };
            const title = document.createElement('span');
            title.className = 'board-card-title';
            title.textContent = t.title;
            top.append(check, title);
            card.append(top);

            if (t.notes) {
              const n = document.createElement('p');
              n.className = 'board-card-notes';
              n.textContent = t.notes;
              card.append(n);
            }
            const foot = document.createElement('div');
            foot.className = 'board-card-foot';
            const catB = document.createElement('span');
            catB.className = `badge badge-cat-${t.category}`;
            catB.textContent = cap(t.category);
            const prioB = document.createElement('span');
            prioB.className = `badge badge-prio-${t.priority}`;
            prioB.textContent = cap(t.priority);
            foot.append(catB, prioB);
            const due = formatDue(t.dueDate, t.status === 'done');
            if (due) {
              const db = document.createElement('span');
              db.className = 'badge badge-due' + (due.state === 'overdue' ? ' is-overdue' : due.state === 'today' ? ' is-today' : '');
              db.textContent = due.label;
              foot.append(db);
            }
            card.append(foot);
            col.append(card);
          });
        }
        return col;
      })
    );
  }

  function renderTasksView() {
    const titles = {
      all: ['All Tasks', 'Organize, filter, and track every item in one place.'],
      today: ['Today', 'Tasks scheduled specifically for today.'],
      upcoming: ['Upcoming', 'Deadlines coming up over the next 7 days.'],
      overdue: ['Overdue', 'Pending tasks whose due date has passed.'],
      done: ['Completed', 'Everything you’ve checked off so far.'],
    };
    const [h, sub] = state.filterCategory
      ? [`${cap(state.filterCategory)} Tasks`, `Viewing tasks tagged under ${state.filterCategory}.`]
      : titles[state.smartFilter] || titles.all;
    $('#tasks-view-title').textContent = h;
    $('#tasks-view-subtitle').textContent = sub;

    const allCount = state.tasks.length;
    const doneCount = state.tasks.filter((t) => t.status === 'done').length;
    $('#count-all').textContent = String(allCount);
    $('#count-pending').textContent = String(allCount - doneCount);
    $('#count-done').textContent = String(doneCount);

    $$('[data-status]').forEach((b) => b.classList.toggle('is-active', b.dataset.status === state.filterStatus));
    $$('[data-category]').forEach((b) => b.classList.toggle('is-active', b.dataset.category === state.filterCategory));
    $$('[data-layout]').forEach((b) => b.classList.toggle('is-active', b.dataset.layout === state.layout));
    $('#filter-priority').value = state.filterPriority;
    $('#search-clear').hidden = !state.search;
    $('#search-kbd').hidden = Boolean(state.search);

    const clearBtn = $('#clear-done-btn');
    clearBtn.disabled = doneCount === 0;
    if (!state.confirmClear) {
      clearBtn.querySelector('span').textContent = doneCount ? `Clear done (${doneCount})` : 'Clear done';
      clearBtn.classList.remove('btn-danger');
      clearBtn.classList.add('btn-danger-ghost');
    }

    const items = filterAndSortTasks();
    const isBoard = state.layout === 'board';
    $('#task-list').hidden = isBoard || items.length === 0;
    $('#task-board').hidden = !isBoard || items.length === 0;

    if (items.length === 0) {
      $('#empty-state').hidden = false;
      const filtered = state.smartFilter !== 'all' || state.filterStatus || state.filterCategory || state.filterPriority || state.search.trim();
      $('#empty-title').textContent = filtered ? 'No matching tasks' : 'Your slate is clean';
      $('#empty-desc').textContent = filtered
        ? 'Try clearing your active filters or adding a task.'
        : 'Add your first task above to get started.';
      $('#reset-filters-btn').hidden = !filtered;
    } else {
      $('#empty-state').hidden = true;
      if (isBoard) renderBoard(items);
      else $('#task-list').replaceChildren(...items.map(buildTaskRow));
    }
    updateSidebarActive();
  }

  // ---- VIEW 3: CALENDAR ----
  function renderCalendar() {
    const year = state.calMonth.getFullYear();
    const month = state.calMonth.getMonth();
    const today = todayIso();
    $('#cal-month-label').textContent = state.calMonth.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });

    const firstDay = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const prevMonthDays = new Date(year, month, 0).getDate();
    const cells = [];

    for (let i = firstDay - 1; i >= 0; i--) {
      const d = new Date(year, month - 1, prevMonthDays - i);
      cells.push({ date: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`, num: d.getDate(), outside: true });
    }
    for (let day = 1; day <= daysInMonth; day++) {
      cells.push({ date: `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`, num: day, outside: false });
    }
    const rem = (7 - (cells.length % 7)) % 7;
    for (let day = 1; day <= rem; day++) {
      const d = new Date(year, month + 1, day);
      cells.push({ date: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`, num: d.getDate(), outside: true });
    }

    const byDate = {};
    state.tasks.forEach((t) => {
      if (t.dueDate) (byDate[t.dueDate] ||= []).push(t);
    });

    $('#cal-grid').replaceChildren(
      ...cells.map((c) => {
        const list = byDate[c.date] || [];
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'cal-cell' + (c.outside ? ' is-outside' : '') + (c.date === today ? ' is-today' : '') + (c.date === state.selectedDate ? ' is-selected' : '');
        const num = document.createElement('span');
        num.className = 'cal-day-num';
        num.textContent = String(c.num);
        btn.append(num);

        list.slice(0, 2).forEach((t) => {
          const pill = document.createElement('span');
          pill.className = 'cal-event-pill' + (t.status === 'done' ? ' is-done' : '');
          const dot = document.createElement('span');
          dot.className = `cat-dot cat-${t.category}`;
          const txt = document.createElement('span');
          txt.textContent = t.title;
          pill.append(dot, txt);
          btn.append(pill);
        });
        if (list.length > 2) {
          const more = document.createElement('span');
          more.className = 'cal-more';
          more.textContent = `+${list.length - 2} more`;
          btn.append(more);
        }
        btn.onclick = () => { state.selectedDate = c.date; renderCalendar(); };
        return btn;
      })
    );

    // Selected day agenda
    const dayTasks = byDate[state.selectedDate] || [];
    $('#agenda-date-title').textContent = parseIso(state.selectedDate).toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' });
    $('#agenda-date-sub').textContent = `${dayTasks.length} task${dayTasks.length === 1 ? '' : 's'} scheduled`;
    const listEl = $('#agenda-list');
    if (dayTasks.length === 0) {
      listEl.innerHTML = '<div class="muted-empty">Nothing scheduled for this day yet.</div>';
    } else {
      listEl.replaceChildren(...dayTasks.map(buildDashRow));
    }
  }

  // ---- VIEW 4: ANALYTICS ----
  function renderAnalytics() {
    const m = computeMetrics();
    const dated = m.all.filter((t) => t.dueDate).length;
    const datedPct = m.all.length ? Math.round((dated / m.all.length) * 100) : 0;

    $('#an-rate').textContent = `${m.rate}%`;
    $('#an-rate-sub').textContent = `${m.done.length} of ${m.all.length} tasks`;
    $('#an-overdue').textContent = String(m.overdue.length);
    $('#an-dated').textContent = `${datedPct}%`;
    $('#an-dated-sub').textContent = `${dated} with due dates`;
    $('#an-high').textContent = String(m.highPending.length);

    // Streak & 14-day heatmap
    const sk = m.streak;
    $('#an-streak-current').textContent = `${sk.current}d`;
    $('#an-streak-best').textContent = `${sk.best}d`;
    $('#an-streak-days').textContent = String(sk.activeDays);
    $('#an-streak-status').textContent =
      sk.current === 0
        ? 'Complete a task today to ignite your streak!'
        : sk.current === 1
        ? 'Day 1 complete — come back tomorrow to keep it burning!'
        : sk.current < 7
        ? `${sk.current} days in a row — steady momentum!`
        : `${sk.current}-day streak! Incredible consistency.`;
    $('#an-heatmap').innerHTML = sk.last14
      .map((d) => {
        const lvl = d.count >= 4 ? 'lvl-3' : d.count >= 2 ? 'lvl-2' : d.count === 1 ? 'lvl-1' : '';
        return `<div class="heat-cell ${lvl} ${d.isToday ? 'is-today' : ''}" title="${d.iso}: ${d.count} task${d.count === 1 ? '' : 's'} completed"><span>${d.weekday}</span><strong>${d.count > 0 ? d.count : '·'}</strong><span>${d.day}</span></div>`;
      })
      .join('');

    // Donut SVG
    const onTime = m.pending.length - m.overdue.length;
    const segs = [
      { label: 'Completed', value: m.done.length, color: 'var(--low-fg)' },
      { label: 'On track', value: onTime, color: 'var(--accent)' },
      { label: 'Overdue', value: m.overdue.length, color: 'var(--high-fg)' },
    ];
    const r = 58;
    const circ = 2 * Math.PI * r;
    const total = m.all.length || 1;
    let offset = 0;
    const svgParts = [`<circle cx="80" cy="80" r="${r}" fill="none" stroke="var(--surface-hover)" stroke-width="20"/>`];
    if (m.all.length) {
      segs.forEach((s) => {
        if (!s.value) return;
        const len = (s.value / total) * circ;
        svgParts.push(`<circle cx="80" cy="80" r="${r}" fill="none" stroke="${s.color}" stroke-width="20" stroke-dasharray="${len} ${circ - len}" stroke-dashoffset="${-offset}" transform="rotate(-90 80 80)"/>`);
        offset += len;
      });
    }
    svgParts.push(`<text x="80" y="78" text-anchor="middle" fill="var(--text)" font-family="Plus Jakarta Sans" font-size="24" font-weight="800">${m.rate}%</text>`);
    svgParts.push(`<text x="80" y="96" text-anchor="middle" fill="var(--text-muted)" font-size="11" font-weight="600">completed</text>`);
    $('#an-donut-svg').innerHTML = svgParts.join('');
    $('#an-donut-legend').innerHTML = segs
      .map((s) => `<div class="donut-legend-row"><span class="donut-legend-label"><span class="donut-swatch" style="background:${s.color}"></span>${s.label}</span><strong>${s.value}</strong></div>`)
      .join('');

    // Next 7 days bar chart
    const days = Array.from({ length: 7 }, (_, i) => {
      const iso = addDaysIso(m.today, i);
      const count = m.pending.filter((t) => t.dueDate === iso).length;
      const label = i === 0 ? 'Today' : parseIso(iso).toLocaleDateString(undefined, { weekday: 'short' });
      return { iso, count, label, isToday: i === 0 };
    });
    const max = Math.max(1, ...days.map((d) => d.count));
    $('#an-week-bars').innerHTML = days
      .map((d) => `
        <div class="week-col ${d.isToday ? 'is-today' : ''}">
          <span class="week-count">${d.count}</span>
          <div class="week-bar-track"><div class="week-bar-fill" style="height:${(d.count / max) * 100}%"></div></div>
          <span class="week-day">${d.label}</span>
        </div>`)
      .join('');

    renderCategoryBars('#an-cat-bars');

    const prioColors = { high: 'var(--high-fg)', medium: 'var(--med-fg)', low: 'var(--low-fg)' };
    $('#an-prio-bars').innerHTML = ['high', 'medium', 'low']
      .map((p) => {
        const items = m.all.filter((t) => t.priority === p);
        const done = items.filter((t) => t.status === 'done').length;
        const pct = items.length ? Math.round((done / items.length) * 100) : 0;
        return `<div><div class="bar-item-top"><strong>${cap(p)} Priority</strong><span>${done}/${items.length} (${pct}%)</span></div><div class="bar-track"><div class="bar-fill" style="width:${pct}%;background:${prioColors[p]}"></div></div></div>`;
      })
      .join('');

    // Recent Activity Feed
    const events = [];
    m.all.forEach((t) => {
      if (t.completedAt) events.push({ kind: 'Completed', title: t.title, ts: t.completedAt, color: 'var(--low-fg)' });
      else if (t.updatedAt && t.updatedAt !== t.createdAt) events.push({ kind: 'Updated', title: t.title, ts: t.updatedAt, color: 'var(--accent)' });
      events.push({ kind: 'Created', title: t.title, ts: t.createdAt, color: 'var(--cat-work)' });
    });
    events.sort((a, b) => (b.ts || '').localeCompare(a.ts || ''));
    const actEl = $('#an-activity');
    if (!events.length) {
      actEl.innerHTML = '<div class="muted-empty">No activity yet. Create your first task to start tracking progress.</div>';
    } else {
      actEl.replaceChildren(
        ...events.slice(0, 8).map((ev) => {
          const row = document.createElement('div');
          row.className = 'activity-row';
          row.innerHTML = `<div class="activity-left"><span class="activity-dot" style="background:${ev.color}"></span><span>${ev.kind}: <strong></strong></span></div><span class="activity-time">${relativeTime(ev.ts)}</span>`;
          row.querySelector('strong').textContent = ev.title;
          return row;
        })
      );
    }
  }

  // ---- VIEW 5: SETTINGS ----
  function renderSettings() {
    applyThemePref(state.prefs.theme);
    applyComposerDefaults();
    $('#set-density').value = state.prefs.density;
  }

  // ---- EXPORT HELPERS ----
  function downloadFile(name, content, type) {
    const blob = new Blob([content], { type });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    URL.revokeObjectURL(url);
  }

  function exportJson() {
    downloadFile(`taskflow-tasks-${todayIso()}.json`, JSON.stringify(state.tasks, null, 2), 'application/json');
    showToast('Exported JSON backup');
  }

  function exportCsv() {
    const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = [
      ['ID', 'Title', 'Notes', 'Status', 'Priority', 'Category', 'Due Date', 'Created At', 'Completed At'].join(','),
      ...state.tasks.map((t) => [t.id, t.title, t.notes, t.status, t.priority, t.category, t.dueDate || '', t.createdAt, t.completedAt || ''].map(esc).join(',')),
    ];
    downloadFile(`taskflow-tasks-${todayIso()}.csv`, rows.join('\n'), 'text/csv;charset=utf-8');
    showToast('Exported CSV spreadsheet');
  }

  // ---- TASK DETAIL DRAWER ----
  function openDrawer(id) {
    const t = state.tasks.find((x) => x.id === id);
    if (!t) return;
    state.drawerTaskId = id;
    $('#drawer-title').value = t.title;
    $('#drawer-notes').value = t.notes || '';
    $('#drawer-priority').value = t.priority;
    $('#drawer-category').value = t.category;
    $('#drawer-due').value = t.dueDate || '';

    const isDone = t.status === 'done';
    $('#drawer-toggle-status').textContent = isDone ? 'Mark pending' : 'Mark complete';
    const badge = $('#drawer-status-badge');
    badge.textContent = isDone ? 'Completed' : 'Pending';
    badge.className = `badge ${isDone ? 'badge-prio-low' : 'badge-due'}`;

    $('#drawer-meta').innerHTML = `
      <div>Created: <strong>${formatTimestamp(t.createdAt)}</strong></div>
      <div>Updated: <strong>${formatTimestamp(t.updatedAt)}</strong></div>
      ${t.completedAt ? `<div>Completed: <strong>${formatTimestamp(t.completedAt)}</strong></div>` : ''}`;

    $('#drawer-backdrop').hidden = false;
    $('#task-drawer').hidden = false;
  }

  function closeDrawer() {
    state.drawerTaskId = null;
    $('#drawer-backdrop').hidden = true;
    $('#task-drawer').hidden = true;
  }

  // ---- Wire Events ----
  $$('[data-theme-toggle]').forEach((b) => (b.onclick = toggleThemeQuick));
  $$('[data-auth-mode]').forEach((t) => (t.onclick = () => setAuthMode(t.dataset.authMode)));
  $('#auth-switch-btn').onclick = () => setAuthMode(state.authMode === 'login' ? 'register' : 'login');

  const focusAuthMode = (mode) => {
    setAuthMode(mode);
    const card = $('#auth-card-anchor');
    if (card) card.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setTimeout(() => $('#auth-user')?.focus(), 250);
  };
  if ($('#landing-signin-btn')) $('#landing-signin-btn').onclick = () => focusAuthMode('login');
  if ($('#landing-signup-btn')) $('#landing-signup-btn').onclick = () => focusAuthMode('register');
  if ($('#landing-footer-cta')) $('#landing-footer-cta').onclick = () => focusAuthMode('register');
  $$('.landing-nav-links a').forEach((link) => {
    link.addEventListener('click', () => {
      $$('.landing-nav-links a').forEach((a) => a.classList.remove('is-current'));
      link.classList.add('is-current');
    });
  });

  $('#toggle-pass').onclick = () => {
    const i = $('#auth-pass');
    const b = $('#toggle-pass');
    const show = i.type === 'password';
    i.type = show ? 'text' : 'password';
    b.classList.toggle('is-shown', show);
  };

  $('#auth-form').onsubmit = async (e) => {
    e.preventDefault();
    const err = $('#auth-error');
    const btn = $('#auth-submit');
    const sp = btn.querySelector('.spinner');
    const lbl = btn.querySelector('.btn-label');
    const username = $('#auth-user').value.trim();
    const password = $('#auth-pass').value;
    err.hidden = true;
    if (!username || !password) { err.textContent = 'Enter username and password.'; err.hidden = false; return; }

    btn.disabled = true; sp.hidden = false; lbl.textContent = state.authMode === 'register' ? 'Creating…' : 'Signing in…';
    const res = await api(state.authMode === 'register' ? '/auth/register' : '/auth/login', 'POST', { username, password });
    btn.disabled = false; sp.hidden = true; lbl.textContent = state.authMode === 'register' ? 'Create account' : 'Sign in';
    if (!res.ok) { err.textContent = res.error; err.hidden = false; return; }

    localStorage.setItem(TOKEN_KEY, res.data.token);
    $('#auth-pass').value = '';
    showAppView(res.data.user);
    switchView('dashboard');
    await refreshTasks();
    showToast(`Welcome, ${res.data.user.username}`);
  };

  // Topnav + Sidebar nav
  $('#brand-home').onclick = (e) => { e.preventDefault(); switchView('dashboard'); };
  $('#nav-streak-pill').onclick = () => switchView('analytics');
  $('#user-chip-btn').onclick = () => switchView('settings');
  $$('[data-nav-view]').forEach((b) => (b.onclick = () => switchView(b.dataset.navView)));
  $$('[data-side-nav]').forEach((b) => (b.onclick = () => switchView(b.dataset.sideNav)));
  $$('[data-goto-view]').forEach((b) => (b.onclick = () => switchView(b.dataset.gotoView)));
  $$('[data-smart]').forEach((b) => (b.onclick = () => openSmartTasks(b.dataset.smart)));
  $$('[data-side-cat]').forEach((b) => (b.onclick = () => openSmartTasks('all', b.dataset.sideCat)));
  $$('[data-stat-jump]').forEach((b) => (b.onclick = () => openSmartTasks(b.dataset.statJump)));

  const jumpToComposer = () => {
    if (state.activeView !== 'tasks') switchView('tasks');
    requestAnimationFrame(() => $('#task-title').focus());
  };
  $('#quick-add-cta').onclick = jumpToComposer;
  $('#hero-add-btn').onclick = jumpToComposer;

  // Mobile sidebar
  $('#mobile-menu-btn').onclick = () => {
    const open = !$('#sidebar').classList.contains('is-open');
    $('#sidebar').classList.toggle('is-open', open);
    $('#sidebar-backdrop').hidden = !open;
    $('#mobile-menu-btn').setAttribute('aria-expanded', String(open));
  };
  $('#sidebar-backdrop').onclick = closeMobileSidebar;

  // Notifications popover
  $('#notif-btn').onclick = (e) => {
    e.stopPropagation();
    const pop = $('#notif-popover');
    const open = pop.hidden;
    pop.hidden = !open;
    $('#notif-btn').setAttribute('aria-expanded', String(open));
  };
  document.addEventListener('click', (e) => {
    if (!e.target.closest('.popover-anchor')) {
      $('#notif-popover').hidden = true;
      $('#notif-btn').setAttribute('aria-expanded', 'false');
    }
  });

  // Logout
  const handleLogout = async () => {
    await api('/auth/logout', 'POST');
    signOutLocal(false);
    showToast('Signed out');
  };
  $('#logout-btn').onclick = handleLogout;
  $('#set-logout-btn').onclick = handleLogout;

  // Dashboard quick-add
  $('#dash-add-form').onsubmit = async (e) => {
    e.preventDefault();
    const title = $('#dash-title').value.trim();
    if (!title) return;
    const res = await api('/tasks', 'POST', {
      title,
      priority: $('#dash-prio').value,
      category: $('#dash-cat').value,
    });
    if (!res.ok) return showToast(res.error, { error: true });
    $('#dash-title').value = '';
    $('#dash-prio').value = state.prefs.defaultPriority;
    showToast('Task added');
    refreshTasks();
  };

  // Full composer
  $('#toggle-note-btn').onclick = () => {
    const open = $('#composer-note-wrap').hidden;
    $('#composer-note-wrap').hidden = !open;
    $('#toggle-note-btn').setAttribute('aria-expanded', String(open));
    if (open) $('#task-notes').focus();
  };
  $$('[data-date-preset]').forEach((b) => {
    b.onclick = () => {
      const today = todayIso();
      $('#task-due').value = b.dataset.datePreset === 'today' ? today : b.dataset.datePreset === 'tomorrow' ? addDaysIso(today, 1) : addDaysIso(today, 7);
    };
  });
  $('#add-form').onsubmit = async (e) => {
    e.preventDefault();
    const title = $('#task-title').value.trim();
    if (!title) return;
    const btn = $('#add-btn');
    btn.disabled = true;
    const res = await api('/tasks', 'POST', {
      title,
      notes: $('#task-notes').value.trim(),
      priority: $('#task-priority').value,
      category: $('#task-category').value,
      dueDate: $('#task-due').value || null,
    });
    btn.disabled = false;
    if (!res.ok) return showToast(res.error, { error: true });
    $('#task-title').value = '';
    $('#task-notes').value = '';
    $('#task-due').value = '';
    $('#task-priority').value = state.prefs.defaultPriority;
    $('#composer-note-wrap').hidden = true;
    $('#toggle-note-btn').setAttribute('aria-expanded', 'false');
    showToast('Task added');
    refreshTasks();
  };

  // Tasks filters / layout
  $$('[data-layout]').forEach((b) => (b.onclick = () => { state.layout = b.dataset.layout; renderTasksView(); }));
  $$('[data-status]').forEach((b) => (b.onclick = () => { state.smartFilter = b.dataset.status === 'done' ? 'done' : 'all'; state.filterStatus = b.dataset.status; renderTasksView(); }));
  $$('[data-category]').forEach((b) => (b.onclick = () => { state.filterCategory = b.dataset.category; renderTasksView(); }));
  $('#filter-priority').onchange = (e) => { state.filterPriority = e.target.value; renderTasksView(); };
  $('#sort-select').onchange = (e) => { state.sort = e.target.value; renderTasksView(); };
  $('#search-input').oninput = (e) => { state.search = e.target.value; renderTasksView(); };
  $('#search-clear').onclick = () => { state.search = ''; $('#search-input').value = ''; renderTasksView(); };
  $('#reset-filters-btn').onclick = () => {
    state.smartFilter = 'all'; state.filterStatus = ''; state.filterCategory = ''; state.filterPriority = ''; state.search = '';
    $('#search-input').value = ''; $('#filter-priority').value = '';
    renderTasksView();
  };

  $('#clear-done-btn').onclick = async () => {
    const btn = $('#clear-done-btn');
    if (!state.confirmClear) {
      state.confirmClear = true;
      btn.querySelector('span').textContent = 'Confirm clear?';
      btn.classList.remove('btn-danger-ghost');
      btn.classList.add('btn-danger');
      state.confirmClearTimer = setTimeout(() => { state.confirmClear = false; renderTasksView(); }, 3500);
      return;
    }
    clearTimeout(state.confirmClearTimer);
    state.confirmClear = false;
    const res = await api('/tasks/completed', 'DELETE');
    if (!res.ok) return showToast(res.error, { error: true });
    showToast(res.data.message);
    refreshTasks();
  };

  // Calendar events
  $('#cal-prev').onclick = () => { state.calMonth = new Date(state.calMonth.getFullYear(), state.calMonth.getMonth() - 1, 1); renderCalendar(); };
  $('#cal-next').onclick = () => { state.calMonth = new Date(state.calMonth.getFullYear(), state.calMonth.getMonth() + 1, 1); renderCalendar(); };
  $('#cal-today').onclick = () => {
    const n = new Date();
    state.calMonth = new Date(n.getFullYear(), n.getMonth(), 1);
    state.selectedDate = todayIso();
    renderCalendar();
  };
  $('#agenda-add-form').onsubmit = async (e) => {
    e.preventDefault();
    const title = $('#agenda-title').value.trim();
    if (!title) return;
    const res = await api('/tasks', 'POST', {
      title,
      priority: state.prefs.defaultPriority,
      category: state.prefs.defaultCategory,
      dueDate: state.selectedDate,
    });
    if (!res.ok) return showToast(res.error, { error: true });
    $('#agenda-title').value = '';
    showToast('Task scheduled');
    refreshTasks();
  };

  // Drawer events
  $('#drawer-close').onclick = closeDrawer;
  $('#drawer-backdrop').onclick = closeDrawer;
  $('#drawer-toggle-status').onclick = () => {
    const t = state.tasks.find((x) => x.id === state.drawerTaskId);
    if (t) toggleTaskStatus(t).then(() => openDrawer(t.id));
  };
  $('#drawer-dup-btn').onclick = () => {
    const t = state.tasks.find((x) => x.id === state.drawerTaskId);
    if (t) duplicateTask(t);
  };
  $('#drawer-del-btn').onclick = () => {
    const t = state.tasks.find((x) => x.id === state.drawerTaskId);
    if (t) deleteTaskWithUndo(t);
  };
  $('#drawer-form').onsubmit = async (e) => {
    e.preventDefault();
    const id = state.drawerTaskId;
    if (!id) return;
    const res = await api(`/tasks/${id}`, 'PATCH', {
      title: $('#drawer-title').value.trim(),
      notes: $('#drawer-notes').value.trim(),
      priority: $('#drawer-priority').value,
      category: $('#drawer-category').value,
      dueDate: $('#drawer-due').value || null,
    });
    if (!res.ok) return showToast(res.error, { error: true });
    showToast('Changes saved');
    closeDrawer();
    refreshTasks();
  };

  // Settings events
  $$('[data-set-theme]').forEach((b) => (b.onclick = () => applyThemePref(b.dataset.setTheme)));
  $('#set-density').onchange = (e) => applyDensity(e.target.value);
  $('#set-def-prio').onchange = (e) => { state.prefs.defaultPriority = e.target.value; localStorage.setItem(DEF_PRIO_KEY, e.target.value); applyComposerDefaults(); };
  $('#set-def-cat').onchange = (e) => { state.prefs.defaultCategory = e.target.value; localStorage.setItem(DEF_CAT_KEY, e.target.value); applyComposerDefaults(); };
  $('#set-daily-goal').onchange = (e) => { state.prefs.dailyGoal = Number(e.target.value); localStorage.setItem(GOAL_KEY, e.target.value); renderAllChrome(); };
  $('#export-json-btn').onclick = exportJson;
  $('#export-csv-btn').onclick = exportCsv;
  $('#analytics-export-btn').onclick = exportCsv;

  // Shortcuts modal
  $('#shortcuts-btn').onclick = () => { $('#shortcuts-modal').hidden = false; closeMobileSidebar(); };
  $('#shortcuts-close').onclick = () => { $('#shortcuts-modal').hidden = true; };
  $('#shortcuts-modal').onclick = (e) => { if (e.target === $('#shortcuts-modal')) $('#shortcuts-modal').hidden = true; };

  // Global keyboard shortcuts
  document.addEventListener('keydown', (e) => {
    if ($('#app-view').hidden) return;
    if (e.key === 'Escape') {
      if (!$('#shortcuts-modal').hidden) $('#shortcuts-modal').hidden = true;
      else if (state.drawerTaskId) closeDrawer();
      else if (state.search) { state.search = ''; $('#search-input').value = ''; renderTasksView(); }
      return;
    }
    const tag = (e.target.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select' || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === '/') { e.preventDefault(); switchView('tasks'); requestAnimationFrame(() => $('#search-input').focus()); }
    else if (e.key.toLowerCase() === 'n') { e.preventDefault(); jumpToComposer(); }
    else if (e.key === '?') { e.preventDefault(); $('#shortcuts-modal').hidden = false; }
    else if (e.key === '1') switchView('dashboard');
    else if (e.key === '2') switchView('tasks');
    else if (e.key === '3') switchView('calendar');
    else if (e.key === '4') switchView('analytics');
  });

  // Boot
  async function init() {
    applyThemePref(state.prefs.theme);
    applyDensity(state.prefs.density);
    setAuthMode('login');
    const token = localStorage.getItem(TOKEN_KEY);
    if (!token) return showAuthView();
    const me = await api('/auth/me');
    if (!me.ok) return signOutLocal(false);
    showAppView(me.data.user);
    await refreshTasks();
  }

  init();
})();
