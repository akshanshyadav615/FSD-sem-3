const express = require('express');
const path = require('path');
const createStore = require('./store');
const { hashPassword, verifyPassword, createTokenManager } = require('./auth');

const STATUSES = ['pending', 'done'];
const PRIORITIES = ['low', 'medium', 'high'];
const CATEGORIES = ['study', 'personal', 'work'];
const PRIORITY_RANK = { high: 3, medium: 2, low: 1 };
const USERNAME_RE = /^[a-zA-Z0-9._-]{3,32}$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function isValidTitle(title) {
  return typeof title === 'string' && title.trim().length >= 1 && title.trim().length <= 200;
}

function isValidNotes(notes) {
  return typeof notes === 'string' && notes.length <= 500;
}

function isValidDateString(value) {
  if (value === null || value === '') return true;
  if (typeof value !== 'string' || !DATE_RE.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

function todayIsoDate() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function serializeTask(task) {
  return {
    id: task.id,
    title: task.title,
    notes: task.notes || '',
    status: task.status,
    priority: task.priority,
    category: task.category,
    dueDate: task.dueDate,
    createdAt: task.createdAt,
    updatedAt: task.updatedAt,
    completedAt: task.completedAt,
  };
}

function serializeUser(user) {
  return {
    id: user.id,
    username: user.username,
    createdAt: user.createdAt,
  };
}

function createRateLimiter({ windowMs, max }) {
  const buckets = new Map();
  return (req, res, next) => {
    const key = req.ip || req.socket.remoteAddress || 'unknown';
    const now = Date.now();
    const entry = buckets.get(key);
    if (!entry || now > entry.resetAt) {
      buckets.set(key, { count: 1, resetAt: now + windowMs });
      return next();
    }
    entry.count += 1;
    if (entry.count > max) {
      return res.status(429).json({ error: 'Too many requests. Please wait a moment and try again.' });
    }
    next();
  };
}

function compareCreatedDesc(a, b) {
  const diff = new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime();
  if (diff !== 0) return diff;
  return String(b.id).localeCompare(String(a.id), undefined, { numeric: true });
}

function sortTasks(list, sort) {
  const copy = list.slice();
  switch (sort) {
    case 'due':
      return copy.sort((a, b) => {
        if (a.dueDate && b.dueDate) return a.dueDate.localeCompare(b.dueDate) || compareCreatedDesc(a, b);
        if (a.dueDate) return -1;
        if (b.dueDate) return 1;
        return compareCreatedDesc(a, b);
      });
    case 'priority':
      return copy.sort(
        (a, b) => (PRIORITY_RANK[b.priority] || 0) - (PRIORITY_RANK[a.priority] || 0) || compareCreatedDesc(a, b)
      );
    case 'title':
      return copy.sort((a, b) => a.title.localeCompare(b.title));
    case 'oldest':
      return copy.sort((a, b) => -compareCreatedDesc(a, b));
    case 'newest':
    default:
      return copy.sort((a, b) => {
        if (a.status !== b.status) return a.status === 'pending' ? -1 : 1;
        return compareCreatedDesc(a, b);
      });
  }
}

const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

module.exports = function createApp(dataDir, options = {}) {
  const app = express();
  const store = options.store || createStore(dataDir);
  const tokens = createTokenManager(store.getAuthSecret());
  const rateLimitEnabled = options.rateLimit !== false;

  app.disable('x-powered-by');
  app.set('trust proxy', 1); // Accurate client IP behind Render's reverse proxy
  app.use(express.json({ limit: '64kb' }));

  // Basic security headers & CORS for API usability
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    if (req.method === 'OPTIONS') {
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PATCH,DELETE,OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization');
      return res.sendStatus(204);
    }
    next();
  });

  app.use(express.static(path.join(__dirname, 'public')));

  const authLimiter = rateLimitEnabled
    ? createRateLimiter({ windowMs: 60 * 1000, max: 30 })
    : (req, res, next) => next();

  // Authentication middleware for protected routes
  const requireAuth = asyncHandler(async (req, res, next) => {
    const header = req.headers.authorization || '';
    const match = /^Bearer\s+(.+)$/i.exec(header);
    if (!match) {
      return res.status(401).json({ error: 'Please sign in to continue.' });
    }
    const payload = tokens.verify(match[1].trim());
    if (!payload) {
      return res.status(401).json({ error: 'Your session expired. Please sign in again.' });
    }
    const user = await store.findUserById(payload.id);
    if (!user) {
      return res.status(401).json({ error: 'Account not found. Please sign in again.' });
    }
    req.user = user;
    next();
  });

  const loadTask = asyncHandler(async (req, res, next) => {
    const id = req.params.id;
    const isValid = store.isValidTaskId ? store.isValidTaskId(id) : /^\d+$/.test(id);
    if (!isValid) {
      return res.status(400).json({ error: 'Invalid task ID.' });
    }
    const task = await store.findTask(req.user.id, id);
    if (!task) {
      return res.status(404).json({ error: 'Task not found.' });
    }
    req.task = task;
    next();
  });

  // Health check endpoint (useful for Render uptime probes)
  app.get('/health', (req, res) => {
    res.json({
      status: 'ok',
      database: store.mode || 'memory',
      timestamp: new Date().toISOString(),
    });
  });

  // ---- Auth routes ----
  app.post(
    '/auth/register',
    authLimiter,
    asyncHandler(async (req, res) => {
      const rawUsername = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
      const password = typeof req.body?.password === 'string' ? req.body.password : '';

      if (!USERNAME_RE.test(rawUsername)) {
        return res.status(400).json({
          error: 'Username must be 3–32 characters using letters, numbers, dots, underscores, or hyphens.',
        });
      }
      if (password.length < 6 || password.length > 128) {
        return res.status(400).json({
          error: 'Password must be between 6 and 128 characters.',
        });
      }
      if (await store.findUserByUsername(rawUsername)) {
        return res.status(409).json({
          error: 'That username is already taken. Try another one or sign in.',
        });
      }

      const user = await store.createUser({
        username: rawUsername,
        passwordHash: hashPassword(password),
      });
      const token = tokens.issue(user);
      res.status(201).json({ token, user: serializeUser(user) });
    })
  );

  app.post(
    '/auth/login',
    authLimiter,
    asyncHandler(async (req, res) => {
      const rawUsername = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
      const password = typeof req.body?.password === 'string' ? req.body.password : '';

      if (!rawUsername || !password) {
        return res.status(400).json({ error: 'Enter both your username and password.' });
      }
      const user = await store.findUserByUsername(rawUsername);
      if (!user || !verifyPassword(password, user.passwordHash)) {
        return res.status(401).json({ error: 'Invalid username or password.' });
      }

      const token = tokens.issue(user);
      res.json({ token, user: serializeUser(user) });
    })
  );

  app.get('/auth/me', requireAuth, (req, res) => {
    res.json({ user: serializeUser(req.user) });
  });

  app.post('/auth/logout', (req, res) => {
    res.json({ message: 'Signed out.' });
  });

  // ---- Task routes ----
  app.get(
    '/tasks/stats',
    requireAuth,
    asyncHandler(async (req, res) => {
      const all = await store.listTasks(req.user.id);
      const today = todayIsoDate();
      const done = all.filter((t) => t.status === 'done').length;
      const pending = all.length - done;
      const overdue = all.filter((t) => t.status === 'pending' && t.dueDate && t.dueDate < today).length;
      const dueToday = all.filter((t) => t.status === 'pending' && t.dueDate === today).length;
      const byCategory = Object.fromEntries(
        CATEGORIES.map((c) => [c, all.filter((t) => t.category === c).length])
      );
      const byPriority = Object.fromEntries(
        PRIORITIES.map((p) => [p, all.filter((t) => t.priority === p && t.status === 'pending').length])
      );

      res.json({
        total: all.length,
        pending,
        done,
        overdue,
        dueToday,
        completionRate: all.length ? Math.round((done / all.length) * 100) : 0,
        byCategory,
        byPriority,
      });
    })
  );

  app.get(
    '/tasks',
    requireAuth,
    asyncHandler(async (req, res) => {
      const { status, category, priority, search, sort } = req.query;

      if (status !== undefined && status !== '' && !STATUSES.includes(status)) {
        return res.status(400).json({ error: 'Status must be pending or done.' });
      }
      if (category !== undefined && category !== '' && !CATEGORIES.includes(category)) {
        return res.status(400).json({ error: 'Category must be study, personal, or work.' });
      }
      if (priority !== undefined && priority !== '' && !PRIORITIES.includes(priority)) {
        return res.status(400).json({ error: 'Priority must be low, medium, or high.' });
      }

      let result = await store.listTasks(req.user.id);
      if (status) result = result.filter((t) => t.status === status);
      if (category) result = result.filter((t) => t.category === category);
      if (priority) result = result.filter((t) => t.priority === priority);
      if (search) {
        const q = String(search).trim().toLowerCase();
        if (q) {
          result = result.filter(
            (t) => t.title.toLowerCase().includes(q) || (t.notes && t.notes.toLowerCase().includes(q))
          );
        }
      }

      result = sortTasks(result, sort);
      res.json(result.map(serializeTask));
    })
  );

  app.get('/tasks/:id', requireAuth, loadTask, (req, res) => {
    res.json(serializeTask(req.task));
  });

  app.post(
    '/tasks',
    requireAuth,
    asyncHandler(async (req, res) => {
      const { title, notes = '', priority = 'medium', category = 'personal', dueDate = null } = req.body || {};

      if (!isValidTitle(title)) {
        return res.status(400).json({ error: 'Task title is required (1–200 characters).' });
      }
      if (!isValidNotes(notes)) {
        return res.status(400).json({ error: 'Notes must be 500 characters or fewer.' });
      }
      if (!PRIORITIES.includes(priority)) {
        return res.status(400).json({ error: 'Priority must be low, medium, or high.' });
      }
      if (!CATEGORIES.includes(category)) {
        return res.status(400).json({ error: 'Category must be study, personal, or work.' });
      }
      if (!isValidDateString(dueDate)) {
        return res.status(400).json({ error: 'Due date must be a valid YYYY-MM-DD date.' });
      }

      const created = await store.addTask(req.user.id, {
        title: title.trim(),
        notes: notes.trim(),
        priority,
        category,
        dueDate: dueDate || null,
      });
      res.status(201).json(serializeTask(created));
    })
  );

  // Must come before DELETE /tasks/:id
  app.delete(
    '/tasks/completed',
    requireAuth,
    asyncHandler(async (req, res) => {
      const deletedCount = await store.removeCompleted(req.user.id);
      res.json({
        message: `Cleared ${deletedCount} completed task${deletedCount === 1 ? '' : 's'}.`,
        deletedCount,
      });
    })
  );

  app.patch(
    '/tasks/:id',
    requireAuth,
    loadTask,
    asyncHandler(async (req, res) => {
      const { title, notes, status, priority, category, dueDate } = req.body || {};
      const changes = {};

      if (title !== undefined) {
        if (!isValidTitle(title)) {
          return res.status(400).json({ error: 'Task title must be 1–200 characters.' });
        }
        changes.title = title.trim();
      }
      if (notes !== undefined) {
        if (!isValidNotes(notes)) {
          return res.status(400).json({ error: 'Notes must be 500 characters or fewer.' });
        }
        changes.notes = notes.trim();
      }
      if (status !== undefined) {
        if (!STATUSES.includes(status)) {
          return res.status(400).json({ error: 'Status must be pending or done.' });
        }
        changes.status = status;
      }
      if (priority !== undefined) {
        if (!PRIORITIES.includes(priority)) {
          return res.status(400).json({ error: 'Priority must be low, medium, or high.' });
        }
        changes.priority = priority;
      }
      if (category !== undefined) {
        if (!CATEGORIES.includes(category)) {
          return res.status(400).json({ error: 'Category must be study, personal, or work.' });
        }
        changes.category = category;
      }
      if (dueDate !== undefined) {
        if (!isValidDateString(dueDate)) {
          return res.status(400).json({ error: 'Due date must be a valid YYYY-MM-DD date.' });
        }
        changes.dueDate = dueDate || null;
      }

      if (!Object.keys(changes).length) {
        return res.status(400).json({ error: 'Provide at least one field to update.' });
      }

      const updated = await store.updateTask(req.task, changes);
      res.json(serializeTask(updated));
    })
  );

  app.delete(
    '/tasks/:id',
    requireAuth,
    loadTask,
    asyncHandler(async (req, res) => {
      const deleted = serializeTask(req.task);
      await store.removeTask(req.task);
      res.json({ message: 'Task deleted.', task: deleted });
    })
  );

  app.use((req, res) => res.status(404).json({ error: 'Route not found.' }));
  app.use((err, req, res, next) => {
    if (err && err.code === 11000) {
      return res.status(409).json({ error: 'That username is already taken. Try another one or sign in.' });
    }
    const status = err.status || 500;
    if (status === 413) {
      return res.status(413).json({ error: 'Request payload is too large.' });
    }
    if (err.type === 'entity.parse.failed' || status === 400) {
      return res.status(400).json({ error: 'Invalid JSON request body.' });
    }
    console.error(err);
    res.status(500).json({ error: 'Internal server error.' });
  });

  return app;
};
